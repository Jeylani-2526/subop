import pytest

from services.connectors.errors import ConnectorError
from services.connectors.postgres_connector import (
    ConnectionConfig,
    PostgresConnector,
)


def test_connect_success(test_db_connection):
    """Verify that a valid connection config connects without error."""
    assert test_db_connection.connection is not None


def test_connect_failure():
    """Verify that wrong credentials raise ConnectorError."""
    bad_config = ConnectionConfig(
        host="127.0.0.1",
        port=5432,
        database="subop",
        username="wrong_user",
        password="wrong_password",
    )
    connector = PostgresConnector(bad_config)
    with pytest.raises(ConnectorError):
        connector.connect()


def test_health_check_returns_true(test_db_connection):
    """Verify that the health check returns True for a live connection."""
    assert test_db_connection.health_check() is True


def test_execute_query_returns_list(test_db_connection):
    """Verify that a SELECT query returns a list of dictionaries."""
    result = test_db_connection.execute_query("SELECT 1 AS test")
    assert isinstance(result, list)
    assert result[0]["test"] == 1


def test_execute_write_insert(test_db_connection):
    """Test INSERT, UPDATE, and DELETE operations in sequence."""
    test_db_connection.execute_write("""
        CREATE TABLE IF NOT EXISTS test_users (
            id SERIAL PRIMARY KEY,
            name TEXT
        )
        """)

    inserted_rows = test_db_connection.execute_write(
        "INSERT INTO test_users (name) VALUES (%s)",
        ("Omer",),
    )
    assert inserted_rows == 1

    updated_rows = test_db_connection.execute_write(
        "UPDATE test_users SET name = %s WHERE name = %s",
        ("Omer Updated", "Omer"),
    )
    assert updated_rows >= 1

    deleted_rows = test_db_connection.execute_write(
        "DELETE FROM test_users WHERE name = %s",
        ("Omer Updated",),
    )
    assert deleted_rows >= 1


# -- M9W30T4: transactions end after reads; read-only reads with a timeout ----

import psycopg2.extensions  # noqa: E402

_IDLE = psycopg2.extensions.TRANSACTION_STATUS_IDLE


def test_execute_query_ends_its_transaction(test_db_connection):
    test_db_connection.execute_query("SELECT 1 AS one")
    assert test_db_connection.connection.get_transaction_status() == _IDLE


def test_a_failed_read_does_not_block_the_next_one(test_db_connection):
    with pytest.raises(ConnectorError) as exc:
        test_db_connection.execute_query("SELECT * FROM no_such_table_t4")
    assert exc.value.error_code == "POSTGRES_QUERY_FAILED"
    assert test_db_connection.execute_query("SELECT 1 AS one") == [{"one": 1}]


def test_read_only_returns_rows_and_leaves_nothing_open(test_db_connection):
    rows = test_db_connection.execute_read_only(
        "SELECT %s::int AS n", (7,), timeout_ms=1000
    )
    assert rows == [{"n": 7}]
    assert test_db_connection.connection.get_transaction_status() == _IDLE


def test_read_only_refuses_a_write(test_db_connection):
    test_db_connection.execute_write(
        "CREATE TABLE IF NOT EXISTS test_t4_read_only (id INT)"
    )
    try:
        with pytest.raises(ConnectorError) as exc:
            test_db_connection.execute_read_only(
                "INSERT INTO test_t4_read_only VALUES (1) RETURNING id",
                timeout_ms=1000,
            )
        assert exc.value.error_code == "POSTGRES_QUERY_FAILED"
        assert "read-only" in exc.value.message
        count = test_db_connection.execute_query(
            "SELECT count(*) AS n FROM test_t4_read_only"
        )
        assert count == [{"n": 0}]
    finally:
        test_db_connection.execute_write("DROP TABLE IF EXISTS test_t4_read_only")


def test_read_only_timeout_is_its_own_retryable_error(test_db_connection):
    with pytest.raises(ConnectorError) as exc:
        test_db_connection.execute_read_only("SELECT pg_sleep(2)", timeout_ms=50)
    assert exc.value.error_code == "POSTGRES_QUERY_TIMEOUT"
    assert exc.value.retryable is True
    # The timeout was local to that transaction, and the connection still works.
    rows = test_db_connection.execute_query("SHOW statement_timeout")
    assert rows[0]["statement_timeout"] == "0"


def test_read_only_needs_a_connection():
    connector = PostgresConnector(ConnectionConfig("h", 1, "d", "u", "p"))
    with pytest.raises(ConnectorError) as exc:
        connector.execute_read_only("SELECT 1", timeout_ms=1000)
    assert exc.value.error_code == "POSTGRES_NOT_CONNECTED"
