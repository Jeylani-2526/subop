"""tests/test_bi_dashboards.py — M9W31T4.

The dashboards endpoints of bi_api_contract.md Section 7, against a real
PostgreSQL: demo_orders_star is generated and loaded into throwaway schemas,
and dashboards are saved in a throwaway schema of their own. The unreachable
warehouse case uses a small fake.
"""

from __future__ import annotations

import json
import sys
import uuid
from datetime import datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "services" / "etl_engine"))
sys.path.insert(0, str(ROOT / "services" / "etl_engine" / "api"))

from app import app  # noqa: E402
from services.abstraction.abstraction_layer import AbstractionLayer  # noqa: E402
from services.bi.api import get_session  # noqa: E402
from services.bi.dashboard_store import DashboardStore  # noqa: E402
from services.bi.query import QueryEngine  # noqa: E402
from services.connectors.errors import (  # noqa: E402
    ConnectionError as ConnectorConnectionError,
)
from services.warehouse.metadata import validate_definition  # noqa: E402
from services.warehouse.schema_generator import SchemaGenerator  # noqa: E402
from services.warehouse.scd_loader import WarehouseLoader  # noqa: E402

DEMO = ROOT / "services" / "warehouse" / "definitions" / "demo_orders_star.json"
DASHBOARDS = "/api/bi/dashboards"

BAR = {
    "id": "w1",
    "title": "Total amount by city",
    "chart_type": "bar",
    "query": {
        "schema": "demo_orders_star",
        "measures": [{"column": "fact_orders.amount", "agg": "sum"}],
        "dimensions": ["dim_customer.city"],
    },
    "layout": {"x": 0, "y": 0, "w": 6, "h": 4},
}
LINE = {
    "id": "w2",
    "title": "Orders by month",
    "chart_type": "line",
    "query": {
        "schema": "demo_orders_star",
        "measures": [{"column": "fact_orders.id", "agg": "count"}],
        "date_grain": "month",
    },
    "layout": {"x": 6, "y": 0, "w": 6, "h": 4},
}


def body(**changes):
    # The contract's own example body for POST /bi/dashboards.
    data = {
        "name": "Orders overview",
        "schema": "demo_orders_star",
        "description": None,
        "widgets": [json.loads(json.dumps(BAR)), json.loads(json.dumps(LINE))],
    }
    data.update(changes)
    return data


# -- a loaded demo warehouse and an empty dashboard store ----------------------


@pytest.fixture
def layer(test_db_connection):
    return AbstractionLayer(connector=test_db_connection, database="postgresql")


@pytest.fixture
def names(layer):
    suffix = uuid.uuid4().hex[:8]
    names = {k: f"test_bid_{k}_{suffix}" for k in ("src", "dw", "meta", "bi")}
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
    layer.execute_write(
        f"INSERT INTO {s}.orders VALUES "
        f"(1, 1001, 'pending', 149.90, '2026-11-20 10:00+00'), "
        f"(2, 1002, 'paid', 82.50, '2026-11-21 09:30+00'), "
        f"(3, 1003, 'shipped', 310.00, '2026-11-22 08:00+00')"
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


class _Session:
    def __init__(self, layer=None, names=None, error=None):
        self._layer, self._names, self._error = layer, names, error

    def engine(self):
        if self._error:
            raise self._error
        return QueryEngine(
            self._layer, meta_schema=self._names["meta"], timeout_ms=5000
        )

    def store(self):
        if self._error:
            raise self._error
        return DashboardStore(self._layer, schema=self._names["bi"])


@pytest.fixture
def client():
    yield TestClient(app)
    app.dependency_overrides.pop(get_session, None)


def use(session):
    app.dependency_overrides[get_session] = lambda: session


@pytest.fixture
def live(client, layer, names):
    use(_Session(layer, names))
    return client


def moment(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def create(live, payload=None):
    response = live.post(DASHBOARDS, json=payload or body())
    assert response.status_code == 201, response.text
    return response.json()


# -- the plan's required cases -------------------------------------------------


def test_create_returns_the_dashboard_with_id_and_times(live):
    saved = create(live)
    assert str(uuid.UUID(saved["id"])) == saved["id"]
    assert saved["created_at"] == saved["updated_at"]
    assert saved["name"] == "Orders overview"
    assert saved["schema"] == "demo_orders_star"
    assert saved["description"] is None
    assert [w["id"] for w in saved["widgets"]] == ["w1", "w2"]
    assert saved["widgets"][0]["layout"] == BAR["layout"]


def test_list_is_empty_before_any_save(live):
    response = live.get(DASHBOARDS)
    assert response.status_code == 200
    assert response.json() == []


def test_list_shows_summaries_most_recently_updated_first(live):
    first = create(live, body(name="First", widgets=[BAR]))
    second = create(live, body(name="Second"))
    listed = live.get(DASHBOARDS).json()
    assert listed == [
        {
            "id": second["id"],
            "name": "Second",
            "schema": "demo_orders_star",
            "widget_count": 2,
            "updated_at": second["updated_at"],
        },
        {
            "id": first["id"],
            "name": "First",
            "schema": "demo_orders_star",
            "widget_count": 1,
            "updated_at": first["updated_at"],
        },
    ]


def test_reopen_returns_the_saved_dashboard_unchanged(live):
    saved = create(live)
    response = live.get(f"{DASHBOARDS}/{saved['id']}")
    assert response.status_code == 200
    assert response.json() == saved


def test_a_reopened_widget_query_runs_unchanged(live):
    # Contract Section 7: the builder sends widget.query to POST /bi/query as is.
    saved = live.get(f"{DASHBOARDS}/{create(live)['id']}").json()
    result = live.post("/api/bi/query", json=saved["widgets"][0]["query"])
    assert result.status_code == 200
    assert result.json()["rows"] == [
        {"dim_customer.city": "Ankara", "sum(fact_orders.amount)": 82.5},
        {"dim_customer.city": "Istanbul", "sum(fact_orders.amount)": 149.9},
        {"dim_customer.city": "Izmir", "sum(fact_orders.amount)": 310.0},
    ]


def test_replace_swaps_the_whole_dashboard_and_keeps_created_at(live):
    saved = create(live)
    other = create(live, body(name="Other"))
    changed = body(name="Orders by month only", description="Monthly", widgets=[LINE])
    response = live.put(f"{DASHBOARDS}/{saved['id']}", json=changed)
    assert response.status_code == 200
    replaced = response.json()
    assert replaced["id"] == saved["id"]
    assert replaced["created_at"] == saved["created_at"]
    assert moment(replaced["updated_at"]) > moment(saved["updated_at"])
    assert replaced["name"] == "Orders by month only"
    assert replaced["description"] == "Monthly"
    assert [w["id"] for w in replaced["widgets"]] == ["w2"]
    assert live.get(f"{DASHBOARDS}/{saved['id']}").json() == replaced
    # The replaced dashboard is now the most recently updated.
    assert [d["id"] for d in live.get(DASHBOARDS).json()] == [saved["id"], other["id"]]


@pytest.mark.parametrize("dashboard_id", [str(uuid.uuid4()), "not-a-uuid"])
def test_an_unknown_id_is_404(live, dashboard_id):
    for response in (
        live.get(f"{DASHBOARDS}/{dashboard_id}"),
        live.put(f"{DASHBOARDS}/{dashboard_id}", json=body()),
    ):
        assert response.status_code == 404
        assert response.json() == {
            "error_code": "BI_DASHBOARD_NOT_FOUND",
            "message": f"no dashboard with id '{dashboard_id}'",
            "connector_type": None,
            "retryable": False,
        }


def test_a_chart_with_an_unknown_column_is_422_and_nothing_is_saved(live):
    bad = json.loads(json.dumps(LINE))
    bad["query"]["measures"][0]["column"] = "fact_orders.amout"
    response = live.post(DASHBOARDS, json=body(widgets=[BAR, bad]))
    assert response.status_code == 422
    assert response.json() == {
        "error_code": "BI_DASHBOARD_INVALID",
        "message": "widgets[1].query.measures[0].column: "
        "'fact_orders.amout' is not a column of demo_orders_star",
        "connector_type": None,
        "retryable": False,
    }
    assert live.get(DASHBOARDS).json() == []


# -- the rest of Section 7 -----------------------------------------------------


def test_a_failed_replace_keeps_the_saved_dashboard(live):
    saved = create(live)
    bad = json.loads(json.dumps(BAR))
    bad["query"]["dimensions"] = ["dim_customer.customer_key"]
    response = live.put(f"{DASHBOARDS}/{saved['id']}", json=body(widgets=[bad]))
    assert response.status_code == 422
    assert response.json()["message"] == (
        "widgets[0].query.dimensions[0]: "
        "'dim_customer.customer_key' can't be used as a dimension"
    )
    assert live.get(f"{DASHBOARDS}/{saved['id']}").json() == saved


def test_every_registry_problem_is_listed_with_its_widget_path(live):
    bad = json.loads(json.dumps(BAR))
    bad["query"]["measures"][0] = {"column": "dim_customer.city", "agg": "sum"}
    bad["query"]["dimensions"] = ["dim_customer.town"]
    message = live.post(DASHBOARDS, json=body(widgets=[bad])).json()["message"]
    assert message.split("; ") == [
        "widgets[0].query.measures[0].column: "
        "'dim_customer.city' can't be used as a measure",
        "widgets[0].query.dimensions[0]: "
        "'dim_customer.town' is not a column of demo_orders_star",
    ]


def test_a_schema_not_in_the_registry_is_422_even_with_no_widgets(live):
    response = live.post(DASHBOARDS, json=body(schema="nope", widgets=[]))
    assert response.status_code == 422
    assert response.json()["message"] == (
        "schema: 'nope' is not a schema in the warehouse registry"
    )


def test_shape_problems_are_reported_before_the_registry_is_read(live):
    kpi = json.loads(json.dumps(BAR))
    kpi["chart_type"] = "kpi"
    kpi["query"]["measures"][0]["column"] = "fact_orders.amout"
    response = live.post(DASHBOARDS, json=body(widgets=[kpi]))
    assert response.status_code == 422
    assert response.json()["message"] == (
        "widgets[0].chart_type: a kpi widget needs exactly one measure "
        "and no dimension or date grain"
    )


def test_invalid_json_gets_the_envelope(live):
    response = live.post(
        DASHBOARDS, content=b"{not json", headers={"content-type": "application/json"}
    )
    assert response.status_code == 422
    assert response.json()["error_code"] == "BI_DASHBOARD_INVALID"
    assert response.json()["message"].startswith("(root): invalid JSON: ")


def test_widget_queries_are_checked_but_never_run(live, monkeypatch):
    def run(self, query):
        raise AssertionError("a saved widget query must not run")

    monkeypatch.setattr(QueryEngine, "run", run)
    saved = create(live)
    assert live.put(f"{DASHBOARDS}/{saved['id']}", json=body()).status_code == 200


def test_the_store_creates_its_table_on_first_use(layer, names):
    store = DashboardStore(layer, schema=names["bi"])
    assert store.list_dashboards() == []
    found = layer.execute_query(
        "SELECT to_regclass(%s) IS NOT NULL AS ok", (store.table,)
    )
    assert found[0]["ok"] is True


def test_an_unreachable_warehouse_is_503_on_every_route(client):
    use(
        _Session(
            error=ConnectorConnectionError(
                "could not connect",
                error_code="POSTGRES_CONNECTION_FAILED",
                connector_type="postgresql",
                retryable=True,
            )
        )
    )
    some_id = str(uuid.uuid4())
    for response in (
        client.get(DASHBOARDS),
        client.post(DASHBOARDS, json=body()),
        client.get(f"{DASHBOARDS}/{some_id}"),
        client.put(f"{DASHBOARDS}/{some_id}", json=body()),
    ):
        assert response.status_code == 503
        assert response.json()["error_code"] == "POSTGRES_CONNECTION_FAILED"
        assert response.json()["retryable"] is True
