"""BI query engine: a validated BiQuery becomes one read-only SELECT (M9W30T4).

The rules are docs/planning/bi_api_contract.md Sections 3 to 5:

- every table and column is checked against the schema's entry in
  dw_meta.schema_registry, so names in the SQL only ever come from the registry;
- every filter value is a bind parameter, never part of the SQL text;
- the fact is LEFT JOINed to each dimension the query uses, so totals always
  equal the fact's total;
- the read runs through the Abstraction Layer in a read-only transaction with a
  statement timeout.
"""

from __future__ import annotations

import json
import re
import time
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Any, Dict, List, Optional, Tuple

from services.bi.models import (
    PERIOD_COLUMN,
    QUERY_INVALID,
    BiQuery,
    BiValidationError,
    Filter,
    QueryColumn,
    QueryResult,
)

DEFAULT_META_SCHEMA = "dw_meta"
DEFAULT_TIMEOUT_MS = 10_000

_IDENTIFIER = re.compile(r"^[a-z_][a-z0-9_]{0,62}$")

# Contract Section 3: which column roles a query may use, and how.
_FACT_MEASURE_ROLES = {"measure"}
_HIDDEN_ROLES = {"surrogate_key", "foreign_key", "dimension_ref", "scd_metadata"}
_NOT_GROUPABLE_TYPES = {"JSON", "BINARY"}
_NUMBER_TYPES = {"INTEGER", "BIGINT", "DECIMAL"}


# ---------- Catalog: what the registry says a schema holds ----------


@dataclass(frozen=True)
class CatalogColumn:
    table: str
    name: str
    role: str
    canonical_type: str
    table_role: str  # "fact" or "dimension"

    @property
    def qualified(self) -> str:
        return f"{self.table}.{self.name}"

    @property
    def hidden(self) -> bool:
        return self.role in _HIDDEN_ROLES

    @property
    def is_fact_measure(self) -> bool:
        return self.table_role == "fact" and self.role in _FACT_MEASURE_ROLES

    @property
    def is_fact_business_key(self) -> bool:
        return self.table_role == "fact" and self.role == "business_key"

    @property
    def groupable(self) -> bool:
        # Dimensions and filters: anything visible except the fact's measures.
        return (
            not self.hidden
            and not self.is_fact_measure
            and self.canonical_type not in _NOT_GROUPABLE_TYPES
        )

    @property
    def filterable(self) -> bool:
        return not self.hidden and self.canonical_type not in _NOT_GROUPABLE_TYPES


@dataclass
class Catalog:
    schema_id: str
    target_schema: str
    fact: str
    columns: Dict[str, CatalogColumn] = field(default_factory=dict)
    # dimension table -> (fact foreign-key column, dimension surrogate key)
    joins: Dict[str, Tuple[str, str]] = field(default_factory=dict)
    # derived date dimensions: (table, fact column the dates come from)
    date_dimensions: List[Tuple[str, str]] = field(default_factory=list)

    @classmethod
    def from_registry(
        cls, schema_id: str, target_schema: str, tables: List[Dict[str, Any]]
    ) -> "Catalog":
        _require_identifier(target_schema)
        fact = next(t for t in tables if t["role"] == "fact")
        catalog = cls(schema_id, target_schema, fact["name"])
        for table in tables:
            _require_identifier(table["name"])
            for col in table["columns"]:
                _require_identifier(col["name"])
                c = CatalogColumn(
                    table["name"],
                    col["name"],
                    col["role"],
                    col["canonical_type"],
                    table["role"],
                )
                catalog.columns[c.qualified] = c
            derived = table.get("derived_from")
            if derived and derived.get("kind") == "date":
                _require_identifier(derived["column"])
                catalog.date_dimensions.append((table["name"], derived["column"]))

        # The fact's foreign keys say how each dimension joins:
        # references = "<target_schema>.<dimension>.<surrogate key>".
        for col in fact["columns"]:
            ref = col.get("references")
            if col["role"] == "foreign_key" and ref:
                _, dim_table, dim_key = ref.split(".")
                catalog.joins[dim_table] = (col["name"], dim_key)
        return catalog

    def get(self, qualified: str) -> Optional[CatalogColumn]:
        return self.columns.get(qualified)


def _require_identifier(name: str) -> None:
    # Registry names are validated when a schema is generated (M8W28T2);
    # checked again here because they go into SQL text.
    if not _IDENTIFIER.match(name or ""):
        raise ValueError(f"registry holds an invalid identifier: {name!r}")


def _quote(name: str) -> str:
    return f'"{name}"'


# ---------- Name and value checks ----------


def _check_filter_type(value: Any, canonical: str) -> bool:
    if canonical in _NUMBER_TYPES:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            return False
        return canonical == "DECIMAL" or isinstance(value, int)
    if canonical in ("VARCHAR", "TEXT"):
        return isinstance(value, str)
    if canonical == "BOOLEAN":
        return isinstance(value, bool)
    if canonical == "DATE":
        if not isinstance(value, str) or len(value) != 10:
            return False
        try:
            date.fromisoformat(value)
            return True
        except ValueError:
            return False
    if canonical == "TIMESTAMP":
        if not isinstance(value, str):
            return False
        try:
            datetime.fromisoformat(value.replace("Z", "+00:00"))
            return True
        except ValueError:
            return False
    return False


_TYPE_HINTS = {
    "INTEGER": "a whole number",
    "BIGINT": "a whole number",
    "DECIMAL": "a number",
    "VARCHAR": "text",
    "TEXT": "text",
    "BOOLEAN": "true or false",
    "DATE": "a date as 'YYYY-MM-DD'",
    "TIMESTAMP": "an ISO 8601 date and time",
}


def _filter_values(flt: Filter) -> List[Any]:
    return list(flt.value) if isinstance(flt.value, list) else [flt.value]


def check_names(query: BiQuery, catalog: Catalog) -> List[str]:
    """Contract Sections 3 and 4: every name against the registry. Returns
    every problem as 'path: reason', so one 422 lists them all."""
    errors: List[str] = []
    schema = catalog.schema_id

    def unknown(path: str, name: str) -> str:
        return f"{path}: '{name}' is not a column of {schema}"

    for i, m in enumerate(query.measures):
        path = f"measures[{i}].column"
        col = catalog.get(m.column)
        if col is None:
            errors.append(unknown(path, m.column))
        elif col.is_fact_measure:
            continue
        elif col.is_fact_business_key:
            if m.agg != "count":
                errors.append(
                    f"measures[{i}].agg: '{m.column}' can only be counted ('count')"
                )
        else:
            errors.append(f"{path}: '{m.column}' can't be used as a measure")

    for i, name in enumerate(query.dimensions):
        path = f"dimensions[{i}]"
        col = catalog.get(name)
        if col is None:
            errors.append(unknown(path, name))
        elif not col.groupable:
            errors.append(f"{path}: '{name}' can't be used as a dimension")

    for i, flt in enumerate(query.filters):
        col = catalog.get(flt.column)
        if col is None:
            errors.append(unknown(f"filters[{i}].column", flt.column))
        elif not col.filterable:
            errors.append(f"filters[{i}].column: '{flt.column}' can't be filtered on")
        elif not all(
            _check_filter_type(v, col.canonical_type) for v in _filter_values(flt)
        ):
            errors.append(
                f"filters[{i}].value: '{flt.column}' needs "
                f"{_TYPE_HINTS.get(col.canonical_type, 'a matching value')}"
            )

    if query.date_grain and len(catalog.date_dimensions) != 1:
        errors.append(
            f"date_grain: {schema} needs exactly one derived date dimension, "
            f"it has {len(catalog.date_dimensions)}"
        )
    return errors


# ---------- SQL ----------


@dataclass
class Plan:
    sql: str
    params: List[Any]
    columns: List[QueryColumn]
    aliases: List[str]  # SQL alias of each result column, same order


def _measure_type(agg: str, column_type: str) -> str:
    if agg == "count":
        return "BIGINT"
    if agg in ("sum", "avg"):
        return "DECIMAL"
    return column_type


def build_sql(query: BiQuery, catalog: Catalog) -> Plan:
    """One SELECT for an already checked query. Table and column names come
    from the registry only; every value is a bind parameter (%s)."""
    fact = catalog.fact
    ts = _quote(catalog.target_schema)
    select: List[str] = []
    columns: List[QueryColumn] = []
    group: List[str] = []
    params: List[Any] = []
    used_tables = set()

    def expr(qualified: str) -> str:
        col = catalog.columns[qualified]
        used_tables.add(col.table)
        return f"{_quote(col.table)}.{_quote(col.name)}"

    def add(expression: str, column: QueryColumn) -> str:
        alias = f"c{len(select)}"
        select.append(f"{expression} AS {alias}")
        columns.append(column)
        return alias

    if query.date_grain:
        _, source = catalog.date_dimensions[0]
        src = catalog.columns.get(f"{fact}.{source}")
        raw = f"{_quote(fact)}.{_quote(source)}"
        # In UTC, as the M8 loader takes dates (contract Section 4).
        day = (
            f"{raw}::timestamp"
            if src is not None and src.canonical_type == "DATE"
            else f"({raw} AT TIME ZONE 'UTC')"
        )
        params.append(query.date_grain)
        alias = add(
            f"date_trunc(%s, {day})::date",
            QueryColumn(name=PERIOD_COLUMN, canonical_type="DATE", role="date"),
        )
        group.append(alias)

    for name in query.dimensions:
        col = catalog.columns[name]
        alias = add(
            expr(name),
            QueryColumn(name=name, canonical_type=col.canonical_type, role="dimension"),
        )
        group.append(alias)

    for m in query.measures:
        col = catalog.columns[m.column]
        add(
            f"{m.agg.upper()}({expr(m.column)})",
            QueryColumn(
                name=m.output_name,
                canonical_type=_measure_type(m.agg, col.canonical_type),
                role="measure",
            ),
        )

    where: List[str] = []
    for flt in query.filters:
        e = expr(flt.column)
        if flt.op == "eq":
            where.append(f"{e} = %s")
            params.append(flt.value)
        elif flt.op == "gte":
            where.append(f"{e} >= %s")
            params.append(flt.value)
        elif flt.op == "lte":
            where.append(f"{e} <= %s")
            params.append(flt.value)
        elif flt.op == "in":
            where.append(f"{e} IN %s")
            params.append(tuple(flt.value))
        elif flt.op == "between":
            where.append(f"{e} BETWEEN %s AND %s")
            params.extend(flt.value)

    joins: List[str] = []
    for table in sorted(used_tables - {fact}):
        fk, key = catalog.joins[table]
        joins.append(
            f"LEFT JOIN {ts}.{_quote(table)} AS {_quote(table)} "
            f"ON {_quote(fact)}.{_quote(fk)} = {_quote(table)}.{_quote(key)}"
        )

    names = [c.name for c in columns]
    aliases = [f"c{i}" for i in range(len(columns))]
    order: List[str] = []
    sorted_aliases = set()
    for key in query.sort:
        alias = aliases[names.index(key.column)]
        order.append(f"{alias} {key.direction.upper()} NULLS LAST")
        sorted_aliases.add(alias)
    # Default and tie-break: period, then dimensions, in request order.
    for alias in group:
        if alias not in sorted_aliases:
            order.append(f"{alias} ASC NULLS LAST")

    sql = f"SELECT {', '.join(select)} FROM {ts}.{_quote(fact)} AS {_quote(fact)}"
    if joins:
        sql += " " + " ".join(joins)
    if where:
        sql += " WHERE " + " AND ".join(where)
    if group:
        sql += " GROUP BY " + ", ".join(group)
    if order:
        sql += " ORDER BY " + ", ".join(order)
    # One extra row tells whether the result was cut.
    sql += " LIMIT %s"
    params.append(query.limit + 1)
    return Plan(sql, params, columns, aliases)


# ---------- Values and masking ----------


def _json_value(value: Any) -> Any:
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, datetime):
        if value.tzinfo is not None:
            value = value.astimezone(timezone.utc)
        return value.isoformat()
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, (bytes, bytearray, memoryview)):
        return bytes(value).hex()
    return value


def apply_masking(
    columns: List[QueryColumn], rows: List[Dict[str, Any]]
) -> Tuple[List[Dict[str, Any]], str]:
    """The single point where M11's column masking plugs in (Architecture
    Section 8). Until then rows pass through unchanged."""
    return rows, "not_enforced"


# ---------- Engine ----------


class QueryEngine:
    def __init__(
        self,
        layer: Any,
        meta_schema: str = DEFAULT_META_SCHEMA,
        timeout_ms: int = DEFAULT_TIMEOUT_MS,
    ) -> None:
        _require_identifier(meta_schema)
        self._layer = layer
        self._meta_schema = meta_schema
        self._timeout_ms = timeout_ms

    def _read(self, sql: str, params: Optional[List[Any]] = None) -> List[Dict]:
        return self._layer.execute_read_only(
            sql, tuple(params or ()), timeout_ms=self._timeout_ms
        )

    def catalog(self, schema_id: str) -> Catalog:
        registry = f"{self._meta_schema}.schema_registry"
        exists = self._read("SELECT to_regclass(%s) IS NOT NULL AS ok", [registry])
        rows = []
        if exists and exists[0]["ok"]:
            rows = self._read(
                f"SELECT target_schema, tables FROM {registry} WHERE schema_id = %s",
                [schema_id],
            )
        if not rows:
            raise BiValidationError(
                QUERY_INVALID,
                [f"schema: '{schema_id}' is not a schema in the warehouse registry"],
            )
        tables = rows[0]["tables"]
        if isinstance(tables, str):
            tables = json.loads(tables)
        return Catalog.from_registry(schema_id, rows[0]["target_schema"], tables)

    def run(self, query: BiQuery) -> QueryResult:
        catalog = self.catalog(query.schema_name)
        errors = check_names(query, catalog)
        if errors:
            raise BiValidationError(QUERY_INVALID, errors)

        plan = build_sql(query, catalog)
        started = time.perf_counter()
        raw = self._read(plan.sql, plan.params)
        elapsed_ms = (time.perf_counter() - started) * 1000

        truncated = len(raw) > query.limit
        raw = raw[: query.limit]
        rows = [
            {
                col.name: _json_value(row[alias])
                for col, alias in zip(plan.columns, plan.aliases)
            }
            for row in raw
        ]
        rows, masking = apply_masking(plan.columns, rows)
        return QueryResult(
            columns=plan.columns,
            rows=rows,
            row_count=len(rows),
            truncated=truncated,
            elapsed_ms=elapsed_ms,
            masking=masking,
        )
