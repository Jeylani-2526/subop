import psycopg2
import psycopg2.errors
from psycopg2.extras import RealDictCursor

from services.connectors.errors import (
    ConnectionError as ConnectorConnectionError,
    QueryError,
    WriteError,
)

_CONNECTOR_TYPE = "postgresql"


class ConnectionConfig:
    """Stores the connection settings for PostgreSQL."""

    def __init__(self, host, port, database, username, password):
        self.host = host
        self.port = port
        self.database = database
        self.username = username
        self.password = password


class PostgresConnector:
    def __init__(self, config):
        self.config = config
        self.connection = None

    def connect(self):
        """Connect to the PostgreSQL database."""
        try:
            self.connection = psycopg2.connect(
                host=self.config.host,
                port=self.config.port,
                database=self.config.database,
                user=self.config.username,
                password=self.config.password,
            )
        except psycopg2.DatabaseError as e:
            raise ConnectorConnectionError(
                f"Connection failed: {e}",
                error_code="POSTGRES_CONNECTION_FAILED",
                connector_type=_CONNECTOR_TYPE,
                retryable=False,
            )

    def disconnect(self):
        """Close the current database connection."""
        if self.connection:
            self.connection.close()

    def execute_query(self, sql, params=None):
        """Run a SELECT query and return rows as dictionaries."""
        if self.connection is None:
            raise QueryError(
                "Not connected. Call connect() first.",
                error_code="POSTGRES_NOT_CONNECTED",
                connector_type=_CONNECTOR_TYPE,
                retryable=False,
            )
        try:
            with self.connection.cursor(cursor_factory=RealDictCursor) as cursor:
                cursor.execute(sql, params)
                rows = cursor.fetchall()
            # End the transaction psycopg2 opened for this read, so it is not
            # left "idle in transaction" holding locks and an old snapshot.
            self.connection.commit()
            return rows
        except psycopg2.DatabaseError as e:
            # Without this, one failed read leaves the connection in an
            # aborted transaction and every later query on it fails too.
            self._rollback_quietly()
            raise QueryError(
                f"Query failed: {e}",
                error_code="POSTGRES_QUERY_FAILED",
                connector_type=_CONNECTOR_TYPE,
                retryable=False,
            )

    def execute_read_only(self, sql, params=None, *, timeout_ms):
        """Run a SELECT in a read-only transaction with a statement timeout.

        The transaction is always rolled back, so nothing it does is kept and
        nothing is left open. Past the timeout it raises a retryable
        POSTGRES_QUERY_TIMEOUT; any other failure is POSTGRES_QUERY_FAILED.
        """
        if self.connection is None:
            raise QueryError(
                "Not connected. Call connect() first.",
                error_code="POSTGRES_NOT_CONNECTED",
                connector_type=_CONNECTOR_TYPE,
                retryable=False,
            )
        timeout = int(timeout_ms)
        if timeout < 1:
            raise ValueError("timeout_ms must be at least 1")
        try:
            # Start from a clean transaction: SET TRANSACTION must come first.
            self.connection.rollback()
            with self.connection.cursor(cursor_factory=RealDictCursor) as cursor:
                cursor.execute("SET TRANSACTION READ ONLY")
                cursor.execute(
                    "SELECT set_config('statement_timeout', %s, true)", (str(timeout),)
                )
                cursor.execute(sql, params)
                return cursor.fetchall()
        except psycopg2.errors.QueryCanceled as e:
            raise QueryError(
                f"Query timed out after {timeout} ms: {e}",
                error_code="POSTGRES_QUERY_TIMEOUT",
                connector_type=_CONNECTOR_TYPE,
                retryable=True,
            )
        except psycopg2.DatabaseError as e:
            raise QueryError(
                f"Query failed: {e}",
                error_code="POSTGRES_QUERY_FAILED",
                connector_type=_CONNECTOR_TYPE,
                retryable=False,
            )
        finally:
            self._rollback_quietly()

    def _rollback_quietly(self):
        try:
            self.connection.rollback()
        except psycopg2.Error:
            pass

    def execute_write(self, sql, params=None):
        """Run INSERT, UPDATE or DELETE and return affected row count."""
        try:
            with self.connection.cursor() as cursor:
                cursor.execute(sql, params)
                affected_rows = cursor.rowcount
                self.connection.commit()
                return affected_rows
        except psycopg2.DatabaseError as e:
            self.connection.rollback()
            raise WriteError(
                f"Write failed: {e}",
                error_code="POSTGRES_WRITE_FAILED",
                connector_type=_CONNECTOR_TYPE,
                retryable=False,
            )

    def health_check(self):
        """Check whether the database connection works."""
        try:
            result = self.execute_query("SELECT 1 AS health")
            return len(result) > 0
        except Exception:
            return False
