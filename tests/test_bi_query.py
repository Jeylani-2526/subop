"""tests/test_bi_query.py — M9W30T4.

The BI query engine and POST /api/bi/query. Success paths run against a real
PostgreSQL: each test generates and loads demo_orders_star into throwaway
schemas. Failure paths that need a broken database use small fakes.
"""

from __future__ import annotations

import json
import sys
import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "services" / "etl_engine"))
sys.path.insert(0, str(ROOT / "services" / "etl_engine" / "api"))

from app import app  # noqa: E402
from services.abstraction.abstraction_layer import AbstractionLayer  # noqa: E402
from services.bi.api import get_session  # noqa: E402
from services.bi.models import BiValidationError, parse_query  # noqa: E402
from services.bi.query import QueryEngine, build_sql  # noqa: E402
from services.connectors.errors import (  # noqa: E402
    ConnectionError as ConnectorConnectionError,
    QueryError,
)
from services.warehouse.metadata import validate_definition  # noqa: E402
from services.warehouse.schema_generator import SchemaGenerator  # noqa: E402
from services.warehouse.scd_loader import WarehouseLoader  # noqa: E402

DEMO = ROOT / "services" / "warehouse" / "definitions" / "demo_orders_star.json"
QUERY = "/api/bi/query"

AMOUNT_BY_CITY = {
    "schema": "demo_orders_star",
    "measures": [{"column": "fact_orders.amount", "agg": "sum"}],
    "dimensions": ["dim_customer.city"],
}
ORDERS_BY_MONTH = {
    "schema": "demo_orders_star",
    "measures": [{"column": "fact_orders.id", "agg": "count"}],
    "date_grain": "month",
}


def query(**changes):
    q = json.loads(json.dumps(AMOUNT_BY_CITY))
    q.update(changes)
    return q


# -- a loaded demo warehouse -------------------------------------------------


@pytest.fixture
def layer(test_db_connection):
    return AbstractionLayer(connector=test_db_connection, database="postgresql")


@pytest.fixture
def warehouse(layer):
    suffix = uuid.uuid4().hex[:8]
    names = {k: f"test_bi_{k}_{suffix}" for k in ("src", "dw", "meta")}
    s = names["src"]
    layer.execute_write(f"CREATE SCHEMA {s}")
    layer.execute_write(
        f"CREATE TABLE {s}.customers (id BIGINT PRIMARY KEY, "
        f"name VARCHAR(64) NOT NULL, city VARCHAR(64) NOT NULL)"
    )
    layer.execute_write(
        f"CREATE TABLE {s}.orders (id BIGINT PRIMARY KEY, customer_id BIGINT NOT NULL, "
        f"status VARCHAR(32) NOT NULL, amount NUMERIC(12,2) NOT NULL, "
        f"created_at TIMESTAMPTZ NOT NULL)"
    )
    layer.execute_write(
        f"INSERT INTO {s}.customers VALUES (1001, 'Ayse Yilmaz', 'Istanbul'), "
        f"(1002, 'Mehmet Kaya', 'Ankara'), (1003, 'Zeynep Demir', 'Izmir')"
    )
    # Order 3 is 30 Nov in Istanbul but 1 Dec in UTC; order 5 has no customer.
    layer.execute_write(
        f"INSERT INTO {s}.orders VALUES "
        f"(1, 1001, 'pending', 149.90, '2026-11-20 10:00+00'), "
        f"(2, 1002, 'paid', 82.50, '2026-11-21 09:30+00'), "
        f"(3, 1003, 'shipped', 310.00, '2026-11-30 23:30-03'), "
        f"(4, 1003, 'paid', 40.00, '2026-10-05 12:00+00'), "
        f"(5, 9999, 'paid', 25.00, '2026-11-25 08:00+00')"
    )
    data = json.loads(DEMO.read_text(encoding="utf-8"))
    data["fact"]["source_table"] = f"{s}.orders"
    data["dimensions"][0]["source_table"] = f"{s}.customers"
    defn = validate_definition(data)
    SchemaGenerator(layer, schema=names["dw"], meta_schema=names["meta"]).generate(defn)
    WarehouseLoader(
        defn, layer, layer, schema=names["dw"], meta_schema=names["meta"]
    ).load()
    yield names
    for name in names.values():
        layer.execute_write(f"DROP SCHEMA IF EXISTS {name} CASCADE")


@pytest.fixture
def engine(layer, warehouse):
    return QueryEngine(layer, meta_schema=warehouse["meta"], timeout_ms=5000)


def run(engine, payload):
    return engine.run(parse_query(payload)).model_dump(mode="json")


def errors_of(engine, payload):
    with pytest.raises(BiValidationError) as exc:
        engine.run(parse_query(payload))
    return exc.value.errors


class _Session:
    def __init__(self, engine=None, error=None):
        self._engine, self._error = engine, error

    def engine(self):
        if self._error:
            raise self._error
        return self._engine


@pytest.fixture
def client():
    yield TestClient(app)
    app.dependency_overrides.pop(get_session, None)


def use(session):
    app.dependency_overrides[get_session] = lambda: session


@pytest.fixture
def live(client, engine):
    use(_Session(engine))
    return client


# -- the plan's required cases -------------------------------------------------


def test_sum_of_amount_by_city(engine):
    result = run(engine, AMOUNT_BY_CITY)
    assert result["columns"] == [
        {"name": "dim_customer.city", "canonical_type": "VARCHAR", "role": "dimension"},
        {
            "name": "sum(fact_orders.amount)",
            "canonical_type": "DECIMAL",
            "role": "measure",
        },
    ]
    # The order with no customer stays in, under null ("Unknown" in the UI).
    assert result["rows"] == [
        {"dim_customer.city": "Ankara", "sum(fact_orders.amount)": 82.5},
        {"dim_customer.city": "Istanbul", "sum(fact_orders.amount)": 149.9},
        {"dim_customer.city": "Izmir", "sum(fact_orders.amount)": 350.0},
        {"dim_customer.city": None, "sum(fact_orders.amount)": 25.0},
    ]
    assert result["row_count"] == 4
    assert result["truncated"] is False
    assert result["masking"] == "not_enforced"
    assert result["elapsed_ms"] >= 0


def test_totals_equal_the_fact_total(engine, layer, warehouse):
    by_city = run(engine, AMOUNT_BY_CITY)["rows"]
    total = layer.execute_query(
        f"SELECT SUM(amount) AS t FROM {warehouse['dw']}.fact_orders"
    )[0]["t"]
    assert sum(r["sum(fact_orders.amount)"] for r in by_city) == float(total)


def test_order_count_by_month_in_utc(engine):
    result = run(engine, ORDERS_BY_MONTH)
    assert result["columns"][0] == {
        "name": "period",
        "canonical_type": "DATE",
        "role": "date",
    }
    assert result["columns"][1]["canonical_type"] == "BIGINT"
    # Order 3 (30 Nov 23:30 in Istanbul) is December in UTC.
    assert result["rows"] == [
        {"period": "2026-10-01", "count(fact_orders.id)": 1},
        {"period": "2026-11-01", "count(fact_orders.id)": 3},
        {"period": "2026-12-01", "count(fact_orders.id)": 1},
    ]


def test_in_filter(engine):
    payload = query(
        filters=[
            {"column": "fact_orders.status", "op": "in", "value": ["paid", "shipped"]}
        ]
    )
    rows = run(engine, payload)["rows"]
    assert rows == [
        {"dim_customer.city": "Ankara", "sum(fact_orders.amount)": 82.5},
        {"dim_customer.city": "Izmir", "sum(fact_orders.amount)": 350.0},
        {"dim_customer.city": None, "sum(fact_orders.amount)": 25.0},
    ]


def test_unknown_column_is_422_with_its_path(live):
    payload = query(dimensions=["dim_customer.country"])
    res = live.post(QUERY, json=payload)
    assert res.status_code == 422
    assert res.json() == {
        "error_code": "BI_QUERY_INVALID",
        "message": "dimensions[0]: 'dim_customer.country' is not a column of "
        "demo_orders_star",
        "connector_type": None,
        "retryable": False,
    }


@pytest.mark.parametrize(
    "value",
    [
        "Ankara' OR '1'='1",
        "x'; DROP TABLE fact_orders; --",
        'Ankara"); SELECT pg_sleep(5); --',
    ],
)
def test_sql_injection_is_matched_as_plain_text(engine, layer, warehouse, value):
    payload = query(
        filters=[{"column": "dim_customer.city", "op": "eq", "value": value}]
    )
    assert run(engine, payload)["rows"] == []
    count = layer.execute_query(
        f"SELECT count(*) AS n FROM {warehouse['dw']}.fact_orders"
    )[0]["n"]
    assert count == 5


def test_values_never_enter_the_sql_text(engine, warehouse):
    payload = query(
        filters=[
            {"column": "dim_customer.city", "op": "eq", "value": "Izmir' --"},
            {"column": "fact_orders.amount", "op": "between", "value": [10, 999]},
        ]
    )
    q = parse_query(payload)
    plan = build_sql(q, engine.catalog(q.schema_name))
    assert "Izmir" not in plan.sql and "999" not in plan.sql
    assert plan.params == ["Izmir' --", 10, 999, 1001]


# -- more query shapes ---------------------------------------------------------


def test_kpi_has_one_row_and_no_grouping(engine):
    payload = {
        "schema": "demo_orders_star",
        "measures": [
            {"column": "fact_orders.amount", "agg": "sum"},
            {"column": "fact_orders.amount", "agg": "max"},
            {"column": "fact_orders.id", "agg": "count"},
        ],
    }
    result = run(engine, payload)
    assert result["rows"] == [
        {
            "sum(fact_orders.amount)": 607.4,
            "max(fact_orders.amount)": 310.0,
            "count(fact_orders.id)": 5,
        }
    ]
    assert [c["canonical_type"] for c in result["columns"]] == [
        "DECIMAL",
        "DECIMAL",
        "BIGINT",
    ]


def test_column_order_is_period_dimensions_measures(engine):
    payload = query(date_grain="year", dimensions=["fact_orders.status"])
    names = [c["name"] for c in run(engine, payload)["columns"]]
    assert names == ["period", "fact_orders.status", "sum(fact_orders.amount)"]


def test_sort_by_measure_descending(engine):
    payload = query(sort=[{"column": "sum(fact_orders.amount)", "direction": "desc"}])
    cities = [r["dim_customer.city"] for r in run(engine, payload)["rows"]]
    assert cities == ["Izmir", "Istanbul", "Ankara", None]


def test_limit_sets_truncated(engine):
    result = run(engine, query(limit=2))
    assert result["row_count"] == 2
    assert result["truncated"] is True
    assert run(engine, query(limit=4))["truncated"] is False


def test_date_filter_on_the_date_dimension(engine):
    payload = query(
        filters=[
            {
                "column": "dim_date.full_date",
                "op": "between",
                "value": ["2026-11-01", "2026-11-30"],
            }
        ]
    )
    rows = run(engine, payload)["rows"]
    assert {r["dim_customer.city"] for r in rows} == {"Ankara", "Istanbul", None}


def test_number_filter_and_gte(engine):
    payload = query(
        filters=[{"column": "fact_orders.amount", "op": "gte", "value": 100}]
    )
    rows = run(engine, payload)["rows"]
    assert rows == [
        {"dim_customer.city": "Istanbul", "sum(fact_orders.amount)": 149.9},
        {"dim_customer.city": "Izmir", "sum(fact_orders.amount)": 310.0},
    ]


def test_empty_result_still_lists_columns(engine):
    payload = query(
        filters=[{"column": "dim_customer.city", "op": "eq", "value": "Trabzon"}]
    )
    result = run(engine, payload)
    assert result["rows"] == [] and result["row_count"] == 0
    assert len(result["columns"]) == 2


def test_count_of_the_fact_business_key_by_status(engine):
    payload = {
        "schema": "demo_orders_star",
        "measures": [{"column": "fact_orders.id", "agg": "count"}],
        "dimensions": ["fact_orders.status"],
    }
    rows = run(engine, payload)["rows"]
    assert rows == [
        {"fact_orders.status": "paid", "count(fact_orders.id)": 3},
        {"fact_orders.status": "pending", "count(fact_orders.id)": 1},
        {"fact_orders.status": "shipped", "count(fact_orders.id)": 1},
    ]


# -- registry rules (contract Section 3) ----------------------------------------


@pytest.mark.parametrize(
    "payload, expected",
    [
        (
            query(measures=[{"column": "fact_orders.id", "agg": "sum"}]),
            "measures[0].agg: 'fact_orders.id' can only be counted ('count')",
        ),
        (
            query(measures=[{"column": "dim_customer.city", "agg": "count"}]),
            "measures[0].column: 'dim_customer.city' can't be used as a measure",
        ),
        (
            query(dimensions=["fact_orders.amount"]),
            "dimensions[0]: 'fact_orders.amount' can't be used as a dimension",
        ),
        (
            query(dimensions=["fact_orders.customer_key"]),
            "dimensions[0]: 'fact_orders.customer_key' can't be used as a dimension",
        ),
        (
            query(dimensions=["dim_customer.valid_from"]),
            "dimensions[0]: 'dim_customer.valid_from' can't be used as a dimension",
        ),
        (
            query(
                filters=[
                    {"column": "fact_orders.customer_id", "op": "eq", "value": 1001}
                ]
            ),
            "filters[0].column: 'fact_orders.customer_id' can't be filtered on",
        ),
        (
            query(
                filters=[{"column": "fact_orders.amount", "op": "eq", "value": "10"}]
            ),
            "filters[0].value: 'fact_orders.amount' needs a number",
        ),
        (
            query(
                filters=[
                    {"column": "dim_date.full_date", "op": "gte", "value": "1/11/2026"}
                ]
            ),
            "filters[0].value: 'dim_date.full_date' needs a date as 'YYYY-MM-DD'",
        ),
        (
            query(filters=[{"column": "dim_date.year", "op": "eq", "value": 2026.5}]),
            "filters[0].value: 'dim_date.year' needs a whole number",
        ),
    ],
)
def test_registry_rules(engine, payload, expected):
    assert errors_of(engine, payload) == [expected]


def test_every_problem_is_reported_at_once(engine):
    payload = query(
        measures=[{"column": "fact_orders.nope", "agg": "sum"}],
        dimensions=["dim_nope.city"],
    )
    assert errors_of(engine, payload) == [
        "measures[0].column: 'fact_orders.nope' is not a column of demo_orders_star",
        "dimensions[0]: 'dim_nope.city' is not a column of demo_orders_star",
    ]


def test_unknown_schema(engine):
    assert errors_of(engine, query(schema="no_such_star")) == [
        "schema: 'no_such_star' is not a schema in the warehouse registry"
    ]


def test_missing_registry_is_an_unknown_schema(layer):
    engine = QueryEngine(layer, meta_schema="test_bi_no_registry")
    assert errors_of(engine, AMOUNT_BY_CITY)[0].startswith("schema: ")


# -- the endpoint --------------------------------------------------------------


def test_endpoint_returns_the_result(live):
    res = live.post(QUERY, json=ORDERS_BY_MONTH)
    assert res.status_code == 200
    body = res.json()
    assert set(body) == {
        "columns",
        "rows",
        "row_count",
        "truncated",
        "elapsed_ms",
        "masking",
    }
    assert body["row_count"] == 3


def test_shape_errors_come_back_as_422(client):
    use(_Session(error=AssertionError("must not reach the database")))
    payload = query(measures=[{"column": "fact_orders.amount", "agg": "median"}])
    payload["sql"] = "SELECT 1"
    res = client.post(QUERY, json=payload)
    assert res.status_code == 422
    body = res.json()
    assert body["error_code"] == "BI_QUERY_INVALID"
    assert "measures[0].agg" in body["message"]
    assert "sql: Extra inputs are not permitted" in body["message"]


def test_invalid_json_is_422(client):
    use(_Session(error=AssertionError("must not reach the database")))
    res = client.post(
        QUERY, content=b"{not json", headers={"Content-Type": "application/json"}
    )
    assert res.status_code == 422
    assert res.json()["message"].startswith("(root): invalid JSON")


class _FailingEngine:
    def __init__(self, error):
        self._error = error

    def run(self, query):
        raise self._error


def test_timeout_is_504_and_retryable(client):
    use(
        _Session(
            _FailingEngine(
                QueryError(
                    "timed out",
                    error_code="POSTGRES_QUERY_TIMEOUT",
                    connector_type="postgresql",
                    retryable=True,
                )
            )
        )
    )
    res = client.post(QUERY, json=AMOUNT_BY_CITY)
    assert res.status_code == 504
    assert res.json()["error_code"] == "BI_QUERY_TIMEOUT"
    assert res.json()["retryable"] is True


def test_other_database_errors_are_500(client):
    use(
        _Session(
            _FailingEngine(
                QueryError("boom", error_code="POSTGRES_QUERY_FAILED", retryable=False)
            )
        )
    )
    res = client.post(QUERY, json=AMOUNT_BY_CITY)
    assert res.status_code == 500
    assert res.json()["error_code"] == "BI_QUERY_FAILED"


def test_unreachable_warehouse_is_503(client):
    use(
        _Session(
            error=ConnectorConnectionError(
                "Connection failed",
                error_code="POSTGRES_CONNECTION_FAILED",
                connector_type="postgresql",
            )
        )
    )
    res = client.post(QUERY, json=AMOUNT_BY_CITY)
    assert res.status_code == 503
    assert res.json()["error_code"] == "POSTGRES_CONNECTION_FAILED"


def test_a_real_timeout_through_the_engine(client, layer, warehouse, monkeypatch):
    # Values are always bound, so a request can't make the database sleep.
    # Swap the built SQL for a slow one to check the whole path on a real
    # PostgreSQL: connector timeout -> 504, and the connection still works.
    import services.bi.query as engine_module

    real_build = engine_module.build_sql

    def slow_build(query, catalog):
        plan = real_build(query, catalog)
        plan.sql, plan.params = "SELECT pg_sleep(2) AS c0, 1 AS c1", []
        return plan

    monkeypatch.setattr(engine_module, "build_sql", slow_build)
    use(_Session(QueryEngine(layer, meta_schema=warehouse["meta"], timeout_ms=50)))
    res = client.post(QUERY, json=AMOUNT_BY_CITY)
    assert res.status_code == 504
    assert res.json()["error_code"] == "BI_QUERY_TIMEOUT"
    assert layer.execute_query("SELECT 1 AS ok") == [{"ok": 1}]
