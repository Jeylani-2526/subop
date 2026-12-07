"""BI query and dashboard models: Pydantic shapes and validation (M9W30T3)."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Any, Dict, List, Literal, Optional, Tuple, Union

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StrictInt,
    StringConstraints,
    ValidationError,
)

QUERY_INVALID = "BI_QUERY_INVALID"
QUERY_TIMEOUT = "BI_QUERY_TIMEOUT"
QUERY_FAILED = "BI_QUERY_FAILED"
DASHBOARD_INVALID = "BI_DASHBOARD_INVALID"
DASHBOARD_NOT_FOUND = "BI_DASHBOARD_NOT_FOUND"

LIMIT_DEFAULT = 1000
LIMIT_CAP = 10000
IN_VALUES_CAP = 1000
GRID_COLUMNS = 12
PERIOD_COLUMN = "period"

SCHEMA_NAME = r"^[a-z_][a-z0-9_]{0,62}$"
QUALIFIED_NAME = r"^[a-z_][a-z0-9_]{0,62}\.[a-z_][a-z0-9_]{0,62}$"
WIDGET_ID = r"^[A-Za-z0-9_-]{1,40}$"

Aggregate = Literal["sum", "count", "avg", "min", "max"]
DateGrain = Literal["day", "month", "year"]
FilterOp = Literal["eq", "in", "between", "gte", "lte"]
ChartType = Literal["bar", "line", "pie", "kpi", "table"]
ColumnRole = Literal["dimension", "measure", "date"]
Masking = Literal["not_enforced", "enforced"]
CanonicalType = Literal[
    "INTEGER",
    "BIGINT",
    "DECIMAL",
    "VARCHAR",
    "TEXT",
    "BOOLEAN",
    "DATE",
    "TIMESTAMP",
    "JSON",
    "BINARY",
]

QualifiedName = Annotated[str, Field(pattern=QUALIFIED_NAME)]
Label = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)
]


class BiValidationError(Exception):
    def __init__(self, error_code: str, errors: List[str]):
        super().__init__("; ".join(errors))
        self.error_code = error_code
        self.errors = errors


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


# ---------- Query ----------


class Measure(_Strict):
    column: QualifiedName
    agg: Aggregate

    @property
    def output_name(self) -> str:
        return f"{self.agg}({self.column})"


class Filter(_Strict):
    column: QualifiedName
    op: FilterOp
    # Checked against op after the shape is valid, for clearer messages.
    value: Any


class SortKey(_Strict):
    column: str = Field(min_length=1)
    direction: Literal["asc", "desc"] = "asc"


class BiQuery(_Strict):
    schema_name: str = Field(alias="schema", pattern=SCHEMA_NAME)
    measures: List[Measure] = Field(min_length=1, max_length=10)
    dimensions: List[QualifiedName] = Field(default_factory=list, max_length=5)
    date_grain: Optional[DateGrain] = None
    filters: List[Filter] = Field(default_factory=list, max_length=20)
    sort: List[SortKey] = Field(default_factory=list, max_length=16)
    limit: StrictInt = Field(default=LIMIT_DEFAULT, ge=1, le=LIMIT_CAP)

    def output_columns(self) -> List[str]:
        # Response column order: period, then dimensions, then measures.
        period = [PERIOD_COLUMN] if self.date_grain else []
        return period + list(self.dimensions) + [m.output_name for m in self.measures]


class QueryColumn(_Strict):
    name: str
    canonical_type: CanonicalType
    role: ColumnRole


class QueryResult(_Strict):
    columns: List[QueryColumn]
    rows: List[Dict[str, Any]]
    row_count: int
    truncated: bool
    elapsed_ms: float
    masking: Masking = "not_enforced"


# ---------- Dashboards ----------


class Layout(_Strict):
    # Units of a 12-column grid: x and w in columns, y and h in rows.
    x: StrictInt = Field(ge=0, le=GRID_COLUMNS - 1)
    y: StrictInt = Field(ge=0)
    w: StrictInt = Field(ge=1, le=GRID_COLUMNS)
    h: StrictInt = Field(ge=1)


class Widget(_Strict):
    id: str = Field(pattern=WIDGET_ID)
    title: Label
    chart_type: ChartType
    query: BiQuery
    layout: Layout


class DashboardIn(_Strict):
    name: Label
    schema_name: str = Field(alias="schema", pattern=SCHEMA_NAME)
    description: Optional[str] = Field(default=None, max_length=500)
    widgets: List[Widget] = Field(default_factory=list, max_length=20)


class Dashboard(DashboardIn):
    id: str
    created_at: datetime
    updated_at: datetime


class DashboardSummary(_Strict):
    id: str
    name: str
    schema_name: str = Field(alias="schema")
    widget_count: int
    updated_at: datetime


# ---------- Validation ----------


def _path(loc: Tuple[Union[str, int], ...]) -> str:
    out = ""
    for part in loc:
        if isinstance(part, int):
            out += f"[{part}]"
        else:
            out += f".{part}" if out else str(part)
    return out or "(root)"


def _shape_errors(exc: ValidationError) -> List[str]:
    return [f"{_path(e['loc'])}: {e['msg']}" for e in exc.errors()]


def _is_scalar(value: Any) -> bool:
    return isinstance(value, (str, int, float, bool))


def _check_filter_value(flt: Filter, path: str) -> List[str]:
    value = flt.value
    if flt.op in ("eq", "gte", "lte"):
        if not _is_scalar(value):
            return [f"{path}: '{flt.op}' needs one value (text, number or true/false)"]
    elif flt.op == "in":
        if not isinstance(value, list) or not value:
            return [f"{path}: 'in' needs a list of at least one value"]
        if len(value) > IN_VALUES_CAP:
            return [f"{path}: 'in' takes at most {IN_VALUES_CAP} values"]
        if not all(_is_scalar(v) for v in value):
            return [f"{path}: every value must be text, a number or true/false"]
    elif flt.op == "between":
        if (
            not isinstance(value, list)
            or len(value) != 2
            or not all(_is_scalar(v) for v in value)
        ):
            return [f"{path}: 'between' needs exactly two values, [low, high]"]
    return []


def _check_duplicates(items: List[str], path: str, errors: List[str]) -> None:
    seen: Dict[str, int] = {}
    for i, item in enumerate(items):
        if item in seen:
            errors.append(f"{path}[{i}]: same as {path.split('.')[-1]}[{seen[item]}]")
        else:
            seen[item] = i


def _check_query(query: BiQuery, prefix: str = "") -> List[str]:
    errors: List[str] = []
    _check_duplicates(
        [m.output_name for m in query.measures], f"{prefix}measures", errors
    )
    _check_duplicates(list(query.dimensions), f"{prefix}dimensions", errors)
    for i, flt in enumerate(query.filters):
        errors += _check_filter_value(flt, f"{prefix}filters[{i}].value")

    outputs = query.output_columns()
    seen: Dict[str, int] = {}
    for i, key in enumerate(query.sort):
        path = f"{prefix}sort[{i}].column"
        if key.column not in outputs:
            errors.append(f"{path}: '{key.column}' is not a column of the result")
        elif key.column in seen:
            errors.append(f"{path}: already sorted by sort[{seen[key.column]}]")
        else:
            seen[key.column] = i
    return errors


def _check_chart_type(widget: Widget, path: str) -> List[str]:
    query = widget.query
    groupings = len(query.dimensions) + (1 if query.date_grain else 0)
    measures = len(query.measures)
    if widget.chart_type == "kpi" and (measures != 1 or groupings != 0):
        return [
            f"{path}.chart_type: a kpi widget needs exactly one measure "
            "and no dimension or date grain"
        ]
    if widget.chart_type in ("bar", "line", "pie") and (
        measures != 1 or groupings != 1
    ):
        return [
            f"{path}.chart_type: a {widget.chart_type} widget needs exactly one "
            "measure and exactly one dimension or date grain"
        ]
    return []


def _check_dashboard(dashboard: DashboardIn) -> List[str]:
    errors: List[str] = []
    seen: Dict[str, int] = {}
    for i, widget in enumerate(dashboard.widgets):
        path = f"widgets[{i}]"
        if widget.id in seen:
            errors.append(
                f"{path}.id: '{widget.id}' is already used by widgets[{seen[widget.id]}]"
            )
        else:
            seen[widget.id] = i
        if widget.query.schema_name != dashboard.schema_name:
            errors.append(
                f"{path}.query.schema: must be the dashboard's schema "
                f"'{dashboard.schema_name}'"
            )
        if widget.layout.x + widget.layout.w > GRID_COLUMNS:
            errors.append(f"{path}.layout: x + w must be at most {GRID_COLUMNS}")
        errors += _check_chart_type(widget, path)
        errors += _check_query(widget.query, f"{path}.query.")
    return errors


def parse_query(payload: Any) -> BiQuery:
    """Shape problems are reported first; cross-field checks run once the
    shape is valid. Names are checked against the registry in query.py."""
    try:
        query = BiQuery.model_validate(payload)
    except ValidationError as exc:
        raise BiValidationError(QUERY_INVALID, _shape_errors(exc)) from None
    errors = _check_query(query)
    if errors:
        raise BiValidationError(QUERY_INVALID, errors)
    return query


def parse_dashboard(payload: Any) -> DashboardIn:
    try:
        dashboard = DashboardIn.model_validate(payload)
    except ValidationError as exc:
        raise BiValidationError(DASHBOARD_INVALID, _shape_errors(exc)) from None
    errors = _check_dashboard(dashboard)
    if errors:
        raise BiValidationError(DASHBOARD_INVALID, errors)
    return dashboard
