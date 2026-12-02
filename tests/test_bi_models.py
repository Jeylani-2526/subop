"""tests/test_bi_models.py — M9W30T3.

Pure validation tests: no database needed.
"""

from __future__ import annotations

import copy

import pytest

from services.bi.models import (
    DASHBOARD_INVALID,
    LIMIT_CAP,
    LIMIT_DEFAULT,
    QUERY_INVALID,
    BiValidationError,
    Dashboard,
    QueryResult,
    parse_dashboard,
    parse_query,
)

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
    q = copy.deepcopy(AMOUNT_BY_CITY)
    q.update(changes)
    return q


def errors_of(payload, parse=parse_query):
    with pytest.raises(BiValidationError) as exc:
        parse(payload)
    return exc.value.errors


def paths(errors):
    return [e.split(": ", 1)[0] for e in errors]


# ---------- Query: valid shapes ----------


def test_amount_by_city_is_valid_with_defaults():
    q = parse_query(AMOUNT_BY_CITY)
    assert q.schema_name == "demo_orders_star"
    assert q.limit == LIMIT_DEFAULT
    assert q.filters == [] and q.sort == [] and q.date_grain is None
    assert q.output_columns() == ["dim_customer.city", "sum(fact_orders.amount)"]


def test_date_grain_adds_period_first():
    q = parse_query(ORDERS_BY_MONTH)
    assert q.output_columns() == ["period", "count(fact_orders.id)"]


def test_every_filter_op_accepts_its_value_shape():
    q = parse_query(
        query(
            filters=[
                {"column": "fact_orders.status", "op": "eq", "value": "paid"},
                {"column": "dim_customer.city", "op": "in", "value": ["Ankara"]},
                {"column": "fact_orders.amount", "op": "between", "value": [10, 99.5]},
                {"column": "dim_date.full_date", "op": "gte", "value": "2026-11-01"},
                {"column": "dim_date.full_date", "op": "lte", "value": "2026-11-30"},
            ]
        )
    )
    assert [f.op for f in q.filters] == ["eq", "in", "between", "gte", "lte"]


def test_sort_by_a_result_column():
    q = parse_query(
        query(sort=[{"column": "sum(fact_orders.amount)", "direction": "desc"}])
    )
    assert q.sort[0].direction == "desc"


def test_limit_at_the_cap_is_accepted():
    assert parse_query(query(limit=LIMIT_CAP)).limit == LIMIT_CAP


# ---------- Query: the four cases M9W30T3 names ----------


def test_unknown_aggregate_is_rejected_with_its_path():
    errors = errors_of(
        query(measures=[{"column": "fact_orders.amount", "agg": "median"}])
    )
    assert paths(errors) == ["measures[0].agg"]


def test_empty_measures_is_rejected_with_its_path():
    assert paths(errors_of(query(measures=[]))) == ["measures"]


def test_limit_over_the_cap_is_rejected_with_its_path():
    assert paths(errors_of(query(limit=LIMIT_CAP + 1))) == ["limit"]


@pytest.mark.parametrize("value", [[10], [10, 20, 30], 10, "10"])
def test_between_without_two_values_is_rejected_with_its_path(value):
    errors = errors_of(
        query(
            filters=[{"column": "fact_orders.amount", "op": "between", "value": value}]
        )
    )
    assert paths(errors) == ["filters[0].value"]


# ---------- Query: other rejections ----------


def test_error_code_is_bi_query_invalid():
    with pytest.raises(BiValidationError) as exc:
        parse_query(query(measures=[]))
    assert exc.value.error_code == QUERY_INVALID


def test_sql_text_is_not_a_field():
    errors = errors_of(query(sql="SELECT * FROM dw.fact_orders"))
    assert paths(errors) == ["sql"]


@pytest.mark.parametrize(
    "name", ["city", "dim_customer.city; DROP TABLE x", "Dim_Customer.city", "a.b.c"]
)
def test_a_column_must_be_table_qualified(name):
    assert paths(errors_of(query(dimensions=[name]))) == ["dimensions[0]"]


def test_schema_is_required():
    payload = query()
    del payload["schema"]
    assert paths(errors_of(payload)) == ["schema"]


@pytest.mark.parametrize(
    "op, value",
    [("in", []), ("in", "Ankara"), ("eq", ["Ankara"]), ("gte", None), ("eq", {})],
)
def test_filter_value_must_fit_its_op(op, value):
    errors = errors_of(
        query(filters=[{"column": "dim_customer.city", "op": op, "value": value}])
    )
    assert paths(errors) == ["filters[0].value"]


def test_unknown_filter_op_is_rejected():
    errors = errors_of(
        query(filters=[{"column": "dim_customer.city", "op": "like", "value": "A%"}])
    )
    assert paths(errors) == ["filters[0].op"]


def test_duplicate_measure_and_dimension_are_rejected():
    errors = errors_of(
        query(
            measures=AMOUNT_BY_CITY["measures"] * 2,
            dimensions=["dim_customer.city", "dim_customer.city"],
        )
    )
    assert paths(errors) == ["measures[1]", "dimensions[1]"]


def test_sort_must_name_a_result_column():
    errors = errors_of(query(sort=[{"column": "fact_orders.amount"}]))
    assert paths(errors) == ["sort[0].column"]


def test_limit_must_be_a_whole_number():
    assert paths(errors_of(query(limit="1000"))) == ["limit"]


def test_every_shape_problem_is_listed_at_once():
    errors = errors_of(
        {
            "schema": "demo_orders_star",
            "measures": [{"column": "fact_orders.amount", "agg": "median"}],
            "date_grain": "week",
            "limit": 0,
        }
    )
    assert paths(errors) == ["measures[0].agg", "date_grain", "limit"]


# ---------- Dashboards ----------


def widget(**changes):
    w = {
        "id": "w1",
        "title": "Total amount by city",
        "chart_type": "bar",
        "query": copy.deepcopy(AMOUNT_BY_CITY),
        "layout": {"x": 0, "y": 0, "w": 6, "h": 4},
    }
    w.update(changes)
    return w


def dashboard(*widgets):
    return {
        "name": "Orders overview",
        "schema": "demo_orders_star",
        "widgets": list(widgets) or [widget()],
    }


def test_valid_dashboard():
    d = parse_dashboard(
        dashboard(
            widget(),
            widget(
                id="w2",
                chart_type="line",
                query=copy.deepcopy(ORDERS_BY_MONTH),
                layout={"x": 6, "y": 0, "w": 6, "h": 4},
            ),
        )
    )
    assert d.schema_name == "demo_orders_star"
    assert [w.id for w in d.widgets] == ["w1", "w2"]


def test_widget_query_must_use_the_dashboard_schema():
    q = query(schema="kpi_shipments_star")
    errors = errors_of(dashboard(widget(query=q)), parse_dashboard)
    assert paths(errors) == ["widgets[0].query.schema"]


def test_layout_must_fit_twelve_columns():
    errors = errors_of(
        dashboard(widget(layout={"x": 8, "y": 0, "w": 6, "h": 4})), parse_dashboard
    )
    assert paths(errors) == ["widgets[0].layout"]


@pytest.mark.parametrize(
    "chart_type, changes",
    [
        ("kpi", {}),
        ("pie", {"dimensions": []}),
        ("bar", {"date_grain": "month"}),
        (
            "line",
            {
                "measures": [
                    {"column": "fact_orders.amount", "agg": "sum"},
                    {"column": "fact_orders.id", "agg": "count"},
                ]
            },
        ),
    ],
)
def test_chart_type_rules(chart_type, changes):
    w = widget(chart_type=chart_type, query=query(**changes))
    errors = errors_of(dashboard(w), parse_dashboard)
    assert paths(errors) == ["widgets[0].chart_type"]


def test_kpi_and_table_widgets():
    kpi = widget(id="total", chart_type="kpi", query=query(dimensions=[]))
    table = widget(
        id="detail",
        chart_type="table",
        query=query(dimensions=["dim_customer.city", "fact_orders.status"]),
    )
    assert len(parse_dashboard(dashboard(kpi, table)).widgets) == 2


def test_widget_ids_must_be_unique():
    errors = errors_of(dashboard(widget(), widget()), parse_dashboard)
    assert paths(errors) == ["widgets[1].id"]


def test_query_errors_inside_a_widget_carry_the_widget_path():
    q = query(measures=[{"column": "fact_orders.amount", "agg": "median"}])
    with pytest.raises(BiValidationError) as exc:
        parse_dashboard(dashboard(widget(query=q)))
    assert exc.value.error_code == DASHBOARD_INVALID
    assert paths(exc.value.errors) == ["widgets[0].query.measures[0].agg"]


def test_blank_dashboard_name_is_rejected():
    payload = dashboard()
    payload["name"] = "   "
    assert paths(errors_of(payload, parse_dashboard)) == ["name"]


# ---------- Response shapes ----------


def test_query_result_reports_masking_not_enforced_by_default():
    r = QueryResult(
        columns=[
            {
                "name": "dim_customer.city",
                "canonical_type": "VARCHAR",
                "role": "dimension",
            },
            {
                "name": "sum(fact_orders.amount)",
                "canonical_type": "DECIMAL",
                "role": "measure",
            },
        ],
        rows=[{"dim_customer.city": "Ankara", "sum(fact_orders.amount)": 82.5}],
        row_count=1,
        truncated=False,
        elapsed_ms=4.2,
    )
    assert r.model_dump()["masking"] == "not_enforced"


def test_dashboard_serialises_schema_under_its_contract_name():
    d = Dashboard.model_validate(
        {
            **dashboard(),
            "id": "6f1c2a9e-0b7d-4c1e-9a43-2f5d8e7b1c30",
            "created_at": "2026-12-07T10:00:00+00:00",
            "updated_at": "2026-12-07T10:00:00+00:00",
        }
    )
    out = d.model_dump(by_alias=True)
    assert out["schema"] == "demo_orders_star" and "schema_name" not in out
