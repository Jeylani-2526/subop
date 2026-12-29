"""Tests for the ETL Engine executor (M5W15T3)."""

import json
import os
import sys
import uuid
from pathlib import Path
from types import SimpleNamespace
from typing import Any, Dict, List

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "services" / "etl_engine"))

import run_store  # noqa: E402
from services.abstraction.abstraction_layer import (  # noqa: E402
    AbstractionLayer,
)
from services.connectors.errors import QueryError, WriteError  # noqa: E402
from pipeline import parse_pipeline  # noqa: E402
import executor  # noqa: E402
import connection_resolver  # noqa: E402

# ---------------------------------------------------------------------------
# Fakes
# ---------------------------------------------------------------------------


class FakeConnector:
    """Minimal ConnectorBase-compatible fake, mirrors test_abstraction_layer.py."""

    def __init__(self, rows=None, fail_on_query=False, fail_on_write=False):
        self.rows = rows or []
        self.fail_on_query = fail_on_query
        self.fail_on_write = fail_on_write
        self.written_rows: List[Any] = []
        self.written_sql: List[str] = []
        self.disconnected = False

    def execute_query(self, sql, params=None):
        if self.fail_on_query:
            raise QueryError(
                "simulated query failure",
                error_code="FAKE_QUERY_FAILED",
                connector_type="postgresql",
                retryable=False,
            )
        return self.rows

    def execute_write(self, sql, params=None):
        if self.fail_on_write:
            raise QueryError(
                "simulated write failure",
                error_code="FAKE_WRITE_FAILED",
                connector_type="postgresql",
                retryable=False,
            )
        self.written_sql.append(sql)
        self.written_rows.append(params)
        return 1

    def health_check(self):
        return True

    def disconnect(self):
        self.disconnected = True


def _valid_doc(transformations=None):
    return {
        "name": "customers-to-warehouse",
        "source": {
            "connector_type": "postgresql",
            "connection_ref": "app-db",
            "object": "customers",
            "query": None,
        },
        "transformations": transformations or [],
        "target": {
            "connector_type": "postgresql",
            "connection_ref": "warehouse",
            "object": "dim_customers",
            "write_mode": "append",
        },
        "processing_purpose": "customer analytics",
        "data_subject_categories": ["customer_pii"],
        "transfer_recipients": [],
    }


@pytest.fixture(autouse=True)
def reset_state():
    run_store.clear_runs()
    yield
    run_store.clear_runs()


@pytest.fixture
def patch_resolver(monkeypatch):
    """
    Patch connection_resolver.resolve_connection so tests never touch
    real env vars or real drivers — returns a FakeConnector-backed
    AbstractionLayer per connection_ref instead.
    """

    layers: Dict[str, Any] = {}

    def _fake_resolve(connector_type, connection_ref):
        if connection_ref not in layers:
            raise AssertionError(
                f"Test didn't register a fake layer for '{connection_ref}'"
            )
        return layers[connection_ref], connector_type

    monkeypatch.setattr(connection_resolver, "resolve_connection", _fake_resolve)

    def _register(connection_ref: str, connector: FakeConnector, database="postgresql"):
        layers[connection_ref] = AbstractionLayer(
            connector=connector, database=database
        )

    return _register


# ---------------------------------------------------------------------------
# Happy path
# ---------------------------------------------------------------------------


def test_data_quality_hook_updates_run_metrics(patch_resolver, monkeypatch):
    """DQ hook results should be persisted on the completed run."""

    source_connector = FakeConnector(
        rows=[
            {"id": 1},
            {"id": 2},
            {"id": 3},
        ]
    )
    target_connector = FakeConnector()

    patch_resolver("app-db", source_connector)
    patch_resolver("warehouse", target_connector)

    def fake_data_quality_check(rows, pipeline_name):
        return SimpleNamespace(
            rows_quarantined=2,
            quality_score=0.75,
        )

    monkeypatch.setattr(
        executor.data_quality_hook,
        "run_data_quality_check",
        fake_data_quality_check,
    )

    pipeline = parse_pipeline(_valid_doc())

    run = executor.execute_pipeline(
        pipeline,
        pipeline_id="pipe-dq-1",
    )

    assert run["status"] == "succeeded"
    assert run["rows_quarantined"] == 2
    assert run["quality_score"] == 0.75


def test_execute_pipeline_succeeds_with_no_transformations(patch_resolver):
    source_connector = FakeConnector(
        rows=[{"id": 1, "name": "Alice"}, {"id": 2, "name": "Bob"}]
    )
    target_connector = FakeConnector()

    patch_resolver("app-db", source_connector)
    patch_resolver("warehouse", target_connector)

    pipeline = parse_pipeline(_valid_doc())
    run = executor.execute_pipeline(pipeline, pipeline_id="pipe-1")

    assert run["status"] == "succeeded"
    assert run["rows_read"] == 2
    assert run["rows_written"] == 2
    assert run["started_at"] is not None
    assert run["finished_at"] is not None
    assert target_connector.written_rows == [(1, "Alice", 2, "Bob")]
    assert source_connector.disconnected is True
    assert target_connector.disconnected is True


def test_execute_pipeline_persists_run_in_run_store(patch_resolver):
    patch_resolver("app-db", FakeConnector(rows=[]))
    patch_resolver("warehouse", FakeConnector())

    pipeline = parse_pipeline(_valid_doc())
    run = executor.execute_pipeline(pipeline, pipeline_id="pipe-2")

    stored = run_store.get_run(run["run_id"])
    assert stored["status"] == "succeeded"


def test_upsert_write_mode_logs_fallback_to_insert(patch_resolver):
    patch_resolver("app-db", FakeConnector(rows=[{"id": 1}]))
    patch_resolver("warehouse", FakeConnector())

    doc = _valid_doc()
    doc["target"]["write_mode"] = "upsert"
    pipeline = parse_pipeline(doc)

    run = executor.execute_pipeline(pipeline, pipeline_id="pipe-3")

    assert run["status"] == "succeeded"
    assert any("upsert" in line and "Week 16" in line for line in run["logs"])


# ---------------------------------------------------------------------------
# Target write placeholder style (M6W19T3)
#
# _write_target() previously hardcoded "%s" for every connector_type.
# That's psycopg2/PyMySQL's pyformat style — correct for postgresql
# and mysql, but wrong for mssql (pyodbc, qmark) and sqlite (stdlib
# sqlite3, qmark), both of which need "?" instead. Confirmed directly
# against the real sqlite3 module (not just inferred): it raises
# `OperationalError: near "%": syntax error` on a "%s" placeholder.
# These tests pin the fix by asserting on the actual generated SQL
# text per target connector_type, which the pre-fix tests never did —
# FakeConnector.execute_write only recorded params, not sql.
# ---------------------------------------------------------------------------


def test_write_target_uses_percent_s_placeholders_for_postgresql(patch_resolver):
    patch_resolver("app-db", FakeConnector(rows=[{"id": 1, "name": "Ali"}]))
    target_connector = FakeConnector()
    patch_resolver("warehouse", target_connector)

    pipeline = parse_pipeline(_valid_doc())  # target connector_type: postgresql
    run = executor.execute_pipeline(pipeline, pipeline_id="pipe-ph-pg")

    assert run["status"] == "succeeded"
    assert target_connector.written_sql == [
        "INSERT INTO dim_customers (id, name) VALUES (%s, %s)"
    ]


def test_write_target_uses_percent_s_placeholders_for_mysql(patch_resolver):
    patch_resolver("app-db", FakeConnector(rows=[{"id": 1, "name": "Ali"}]))
    target_connector = FakeConnector()
    patch_resolver("warehouse", target_connector, database="mysql")

    doc = _valid_doc()
    doc["target"]["connector_type"] = "mysql"
    pipeline = parse_pipeline(doc)
    run = executor.execute_pipeline(pipeline, pipeline_id="pipe-ph-mysql")

    assert run["status"] == "succeeded"
    assert target_connector.written_sql == [
        "INSERT INTO dim_customers (id, name) VALUES (%s, %s)"
    ]


def test_write_target_uses_qmark_placeholders_for_mssql(patch_resolver):
    patch_resolver("app-db", FakeConnector(rows=[{"id": 1, "name": "Ali"}]))
    target_connector = FakeConnector()
    patch_resolver("warehouse", target_connector, database="mssql")

    doc = _valid_doc()
    doc["target"]["connector_type"] = "mssql"
    pipeline = parse_pipeline(doc)
    run = executor.execute_pipeline(pipeline, pipeline_id="pipe-ph-mssql")

    assert run["status"] == "succeeded"
    assert target_connector.written_sql == [
        "INSERT INTO dim_customers (id, name) VALUES (?, ?)"
    ]


def test_write_target_uses_qmark_placeholders_for_sqlite(patch_resolver):
    patch_resolver("app-db", FakeConnector(rows=[{"id": 1, "name": "Ali"}]))
    target_connector = FakeConnector()
    patch_resolver("warehouse", target_connector, database="sqlite")

    doc = _valid_doc()
    doc["target"]["connector_type"] = "sqlite"
    pipeline = parse_pipeline(doc)
    run = executor.execute_pipeline(pipeline, pipeline_id="pipe-ph-sqlite")

    assert run["status"] == "succeeded"
    assert target_connector.written_sql == [
        "INSERT INTO dim_customers (id, name) VALUES (?, ?)"
    ]


# ---------------------------------------------------------------------------
# Batch writes (M9W32T5)
# ---------------------------------------------------------------------------


class FailsOnSecondWrite(FakeConnector):
    def execute_write(self, sql, params=None):
        if self.written_sql:
            raise WriteError(
                "simulated failure in the second batch",
                error_code="FAKE_WRITE_FAILED",
                connector_type="postgresql",
                retryable=False,
            )
        return super().execute_write(sql, params)


def _batch_sizes(rows, connector_type):
    return [len(b) for b in executor._insert_batches(rows, connector_type)]


def _rows(count, columns=2):
    return [{f"c{n}": (i, n) for n in range(columns)} for i in range(count)]


def _run_to(target, rows, patch_resolver, connector_type="postgresql"):
    patch_resolver("app-db", FakeConnector(rows=rows))
    patch_resolver("warehouse", target, database=connector_type)
    doc = _valid_doc()
    doc["target"]["connector_type"] = connector_type
    return executor.execute_pipeline(parse_pipeline(doc), pipeline_id="pipe-batch")


def test_last_batch_that_is_not_full_is_written(patch_resolver):
    target = FakeConnector()
    rows = [{"id": i, "name": f"n{i}"} for i in range(2500)]

    run = _run_to(target, rows, patch_resolver)

    assert run["status"] == "succeeded"
    assert run["rows_written"] == 2500
    assert [sql.count("(%s, %s)") for sql in target.written_sql] == [1000, 1000, 500]
    # Every value arrives once, in the order it was read.
    sent = [value for params in target.written_rows for value in params]
    assert sent == [value for row in rows for value in row.values()]


def test_failure_in_second_batch_reports_the_committed_rows(patch_resolver):
    target = FailsOnSecondWrite()

    run = _run_to(target, _rows(2500), patch_resolver)

    assert run["status"] == "failed"
    assert run["error"]["error_code"] == "FAKE_WRITE_FAILED"
    assert run["rows_written"] == 1000
    assert run["logs"][-1] == (
        "1000 row(s) were already committed to 'dim_customers' and stay there."
    )
    assert target.disconnected is True


def test_failure_in_first_batch_reports_no_committed_rows(patch_resolver):
    run = _run_to(FakeConnector(fail_on_write=True), _rows(3), patch_resolver)

    assert run["status"] == "failed"
    assert run["rows_written"] == 0
    assert not any("already committed" in line for line in run["logs"])


@pytest.mark.parametrize(
    "connector_type, columns, expected",
    [
        ("postgresql", 5, [1000, 200]),
        ("mysql", 5, [1000, 200]),
        # SQL Server: 1,000 rows and 2,100 values at most, so 5 columns
        # already lower the number of rows.
        ("mssql", 2, [1000, 200]),
        ("mssql", 5, [400, 400, 400]),
        ("sqlite", 5, [199] * 6 + [6]),
        # More columns than values allowed: still one row, never none.
        ("sqlite", 1001, [1] * 1200),
        # No limits listed: row by row, as before.
        ("oracle", 5, [1] * 1200),
    ],
)
def test_batch_size_depends_on_connector_and_columns(connector_type, columns, expected):
    assert _batch_sizes(_rows(1200, columns), connector_type) == expected


def test_row_with_other_columns_starts_a_new_batch(patch_resolver):
    target = FakeConnector()
    rows = [{"id": 1, "a": 1}, {"id": 2, "a": 2}, {"id": 3}, {"id": 4, "a": 4}]

    run = _run_to(target, rows, patch_resolver)

    assert run["rows_written"] == 4
    assert list(zip(target.written_sql, target.written_rows)) == [
        ("INSERT INTO dim_customers (id, a) VALUES (%s, %s), (%s, %s)", (1, 1, 2, 2)),
        ("INSERT INTO dim_customers (id) VALUES (%s)", (3,)),
        ("INSERT INTO dim_customers (id, a) VALUES (%s, %s)", (4, 4)),
    ]


def _sqlite(tmp_path):
    from services.connectors import sqlite_connector as c

    return c.SQLiteConnector(c.ConnectionConfig(str(tmp_path / "batch.db")))


def _postgresql(_):
    from services.connectors import postgres_connector as c

    return c.PostgresConnector(
        c.ConnectionConfig(
            host=os.getenv("POSTGRES_HOST", "127.0.0.1"),
            port=int(os.getenv("POSTGRES_PORT", 5433)),
            database=os.getenv("POSTGRES_DB", "subop"),
            username=os.getenv("POSTGRES_USER", "subop"),
            password=os.getenv("POSTGRES_PASSWORD", "subop_dev"),
        )
    )


def _mysql(_):
    from services.connectors import mysql_connector as c

    return c.MySQLConnector(
        c.ConnectionConfig(
            host=os.environ["MYSQL_HOST"],
            port=int(os.environ["MYSQL_PORT"]),
            database=os.environ["MYSQL_DATABASE"],
            username=os.environ["MYSQL_USER"],
            password=os.environ["MYSQL_PASSWORD"],
        )
    )


def _mssql(_):
    from services.connectors import mssql_connector as c

    return c.MSSQLConnector(
        c.ConnectionConfig(
            host=os.environ["MSSQL_HOST"],
            port=int(os.environ["MSSQL_PORT"]),
            database=os.environ["MSSQL_DATABASE"],
            username=os.environ["MSSQL_USERNAME"],
            password=os.environ["MSSQL_SA_PASSWORD"],
        )
    )


def _needs(variable):
    return pytest.mark.skipif(
        variable not in os.environ, reason=f"{variable} is not set; runs in CI"
    )


@pytest.fixture(
    params=[
        pytest.param(("sqlite", _sqlite), id="sqlite"),
        pytest.param(("postgresql", _postgresql), id="postgresql"),
        pytest.param(("mysql", _mysql), id="mysql", marks=_needs("MYSQL_HOST")),
        pytest.param(("mssql", _mssql), id="mssql", marks=_needs("MSSQL_HOST")),
    ]
)
def real_target(request, tmp_path, monkeypatch):
    """(connector_type, table, connector) on a real database."""
    connector_type, build = request.param
    connector = build(tmp_path)
    connector.connect()
    # The run closes its target; the test still reads the table afterwards.
    monkeypatch.setattr(connection_resolver, "release_connection", lambda _: None)
    table = f"test_batch_{uuid.uuid4().hex[:8]}"
    text = "NVARCHAR(20)" if connector_type == "mssql" else "VARCHAR(20)"
    connector.execute_write(
        f"CREATE TABLE {table} (id INT NOT NULL PRIMARY KEY, city {text}, qty INT)"
    )
    yield connector_type, table, connector
    connector.execute_write(f"DROP TABLE {table}")
    connector.disconnect()


def _run_to_real(real_target, rows, patch_resolver):
    connector_type, table, connector = real_target
    patch_resolver("app-db", FakeConnector(rows=rows))
    patch_resolver("warehouse", connector, database=connector_type)
    doc = _valid_doc()
    doc["target"]["connector_type"] = connector_type
    doc["target"]["object"] = table
    run = executor.execute_pipeline(parse_pipeline(doc), pipeline_id="pipe-real")
    stored = connector.execute_query(f"SELECT id, city, qty FROM {table} ORDER BY id")
    return run, [dict(row) for row in stored]


def _city_rows(count):
    cities = ["Şanlıurfa", "İzmir", None]
    return [
        {"id": i, "city": cities[i % 3], "qty": None if i % 7 == 0 else i}
        for i in range(1, count + 1)
    ]


def test_batches_store_every_row_on_a_real_database(real_target, patch_resolver):
    rows = _city_rows(2100)

    run, stored = _run_to_real(real_target, rows, patch_resolver)

    assert run["status"] == "succeeded", run["logs"]
    assert run["rows_written"] == 2100
    assert stored == rows


def test_failed_batch_leaves_what_rows_written_says(real_target, patch_resolver):
    rows = _city_rows(2100)
    rows[1500]["id"] = 1  # a duplicate key, after at least one full batch

    run, stored = _run_to_real(real_target, rows, patch_resolver)

    assert run["status"] == "failed"
    assert 0 < run["rows_written"] <= 1500
    assert stored == rows[: run["rows_written"]]


# ---------------------------------------------------------------------------
# Transformation dispatch
# ---------------------------------------------------------------------------


def test_unregistered_transformation_type_fails_the_run(patch_resolver):
    patch_resolver("app-db", FakeConnector(rows=[{"id": 1}]))
    patch_resolver("warehouse", FakeConnector())

    doc = _valid_doc(
        transformations=[{"step_id": "s1", "type": "does_not_exist", "params": {}}]
    )
    pipeline = parse_pipeline(doc)

    run = executor.execute_pipeline(pipeline, pipeline_id="pipe-4")

    assert run["status"] == "failed"
    assert run["error"]["error_code"] == "UNKNOWN_TRANSFORMATION_TYPE"
    assert run["error"]["retryable"] is False
    assert "s1" in run["error"]["message"]


def test_registered_transformation_is_applied_in_order(patch_resolver):
    patch_resolver("app-db", FakeConnector(rows=[{"id": 1, "flag": False}]))
    target_connector = FakeConnector()
    patch_resolver("warehouse", target_connector)

    calls = []

    def mark_step_a(rows, params):
        calls.append("a")
        return rows

    def mark_step_b(rows, params):
        calls.append("b")
        return rows

    executor.register_transformation("step_a", mark_step_a)
    executor.register_transformation("step_b", mark_step_b)
    try:
        doc = _valid_doc(
            transformations=[
                {"step_id": "s1", "type": "step_a", "params": {}},
                {"step_id": "s2", "type": "step_b", "params": {}},
            ]
        )
        pipeline = parse_pipeline(doc)
        run = executor.execute_pipeline(pipeline, pipeline_id="pipe-5")

        assert run["status"] == "succeeded"
        assert calls == ["a", "b"]
    finally:
        executor._TRANSFORMATION_REGISTRY.pop("step_a", None)
        executor._TRANSFORMATION_REGISTRY.pop("step_b", None)


# ---------------------------------------------------------------------------
# Connector failure paths
# ---------------------------------------------------------------------------


def test_source_query_failure_marks_run_failed_with_connector_error(
    patch_resolver,
):
    patch_resolver("app-db", FakeConnector(fail_on_query=True))
    patch_resolver("warehouse", FakeConnector())

    pipeline = parse_pipeline(_valid_doc())
    run = executor.execute_pipeline(pipeline, pipeline_id="pipe-6")

    assert run["status"] == "failed"
    assert run["error"]["error_code"] == "FAKE_QUERY_FAILED"
    assert run["error"]["connector_type"] == "postgresql"
    assert run["error"]["retryable"] is False


def test_target_write_failure_marks_run_failed(patch_resolver):
    patch_resolver("app-db", FakeConnector(rows=[{"id": 1}]))
    patch_resolver("warehouse", FakeConnector(fail_on_write=True))

    pipeline = parse_pipeline(_valid_doc())
    run = executor.execute_pipeline(pipeline, pipeline_id="pipe-7")

    assert run["status"] == "failed"
    assert run["error"]["error_code"] == "FAKE_WRITE_FAILED"


def test_connection_resolution_failure_still_creates_a_run_record(monkeypatch):
    def _raise(connector_type, connection_ref):
        raise QueryError(
            "no such connection",
            error_code="CONNECTION_REF_NOT_FOUND",
            connector_type=connector_type,
            retryable=False,
        )

    monkeypatch.setattr(connection_resolver, "resolve_connection", _raise)

    pipeline = parse_pipeline(_valid_doc())
    run = executor.execute_pipeline(pipeline, pipeline_id="pipe-8")

    assert run["status"] == "failed"
    assert run["error"]["error_code"] == "CONNECTION_REF_NOT_FOUND"
    # A run_id exists and is retrievable even though nothing was read.
    assert run_store.get_run(run["run_id"])["run_id"] == run["run_id"]


# ---------------------------------------------------------------------------
# connection_resolver unit tests (env-var based connection_ref resolution)
# ---------------------------------------------------------------------------


def test_resolve_connection_missing_env_var_raises_connector_error(
    monkeypatch,
):
    monkeypatch.delenv("SUBOP_CONN_MISSING_REF", raising=False)

    from services.connectors.errors import ConnectorError

    with pytest.raises(ConnectorError) as exc_info:
        connection_resolver.resolve_connection("postgresql", "missing-ref")

    assert exc_info.value.error_code == "CONNECTION_REF_NOT_FOUND"


def test_resolve_connection_malformed_json_raises_connector_error(monkeypatch):
    monkeypatch.setenv("SUBOP_CONN_BAD_REF", "not-json")

    from services.connectors.errors import ConnectorError

    with pytest.raises(ConnectorError) as exc_info:
        connection_resolver.resolve_connection("postgresql", "bad-ref")

    assert exc_info.value.error_code == "CONNECTION_REF_MALFORMED"


def test_resolve_connection_incomplete_credentials_raises_connector_error(
    monkeypatch,
):
    monkeypatch.setenv("SUBOP_CONN_PARTIAL_REF", json.dumps({"host": "localhost"}))

    from services.connectors.errors import ConnectorError

    with pytest.raises(ConnectorError) as exc_info:
        connection_resolver.resolve_connection("postgresql", "partial-ref")

    assert exc_info.value.error_code == "CONNECTION_REF_INCOMPLETE"


def test_resolve_connection_unsupported_connector_type_raises_connector_error():
    from services.connectors.errors import ConnectorError

    with pytest.raises(ConnectorError) as exc_info:
        connection_resolver.resolve_connection("mongodb", "some-ref")

    assert exc_info.value.error_code == "UNSUPPORTED_CONNECTOR_TYPE"


def test_env_var_naming_convention():
    assert (
        connection_resolver._env_var_name("prod-warehouse")
        == "SUBOP_CONN_PROD_WAREHOUSE"
    )
    assert connection_resolver._env_var_name("app_db") == "SUBOP_CONN_APP_DB"
    assert connection_resolver._env_var_name("Ref 1") == "SUBOP_CONN_REF_1"
