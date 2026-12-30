# Module 1 — Connector Framework

**Status:** Implemented — 8 connectors available; further source coverage planned  
**Owner:** Omer

## Description

Provides standardized, configurable access to relational databases, file-based sources and REST APIs through a consistent connector interface and shared error-handling model.

## Supported Sources

| Source | Type | Library | Read | Write |
|--------|------|---------|------|-------|
| PostgreSQL | Relational | psycopg2 | Yes | Yes |
| MySQL | Relational | PyMySQL | Yes | Yes |
| MS SQL Server | Relational | pyodbc | Yes | Yes |
| Oracle | Relational | oracledb | Yes | Yes |
| SQLite | Relational | sqlite3 | Yes | Yes |
| CSV | File | csv | Yes | No |
| JSON | File | json | Yes | No |
| REST API | API | httpx | Yes | No |

## Main Files

| File | Description |
|------|-------------|
| `postgres_connector.py` | PostgreSQL connector, including read-only query execution |
| `mysql_connector.py` | MySQL connector |
| `mssql_connector.py` | Microsoft SQL Server connector |
| `oracle_connector.py` | Oracle database connector |
| `sqlite_connector.py` | SQLite connector |
| `csv_connector.py` | CSV file connector |
| `json_connector.py` | JSON file connector |
| `rest_api_connector.py` | REST API connector |
| `file_connector_base.py` | Shared file connector infrastructure |
| `streaming_connector_base.py` | Asynchronous streaming connector interface |
| `errors.py` | Shared connector error hierarchy |
| `../../tests/test_connector_conformance.py` | Shared connector conformance test suite |

## Implemented Features

- Configurable connector initialization.
- Consistent connection and disconnection lifecycle.
- Standardized query results using `List[Dict[str, Any]]`.
- Health checks across all eight connectors.
- Read and write operations for relational database connectors.
- Read-only PostgreSQL query execution with configurable statement timeout.
- Shared file connector infrastructure.
- Standardized connector errors and retryability metadata.
- Asynchronous streaming interface for future or separate concrete streaming implementations.

## Error Handling

All connectors use the shared `ConnectorError` hierarchy:

- `ConnectionError`
- `QueryError`
- `WriteError`

The standardized error envelope contains `error_code`, `message`, `connector_type` and `retryable`.

The retryable flag allows downstream components to classify failures and determine whether an operation may be retried.

## Streaming and Remaining Source Coverage

The streaming connector base defines subscription, unsubscription and health-check interfaces. Actual message consumption must be provided by a concrete streaming implementation.

MongoDB, Cassandra, Excel, Parquet and GraphQL are not implemented as standalone connectors in this directory.

Kafka and Debezium integration should be documented separately according to the CDC module's implementation status.

## Validation

The M4 connector readiness confirmation records 15 passing tests covering PostgreSQL, MySQL and MSSQL.

The shared connector conformance suite covers all eight implemented connectors through five common test scenarios:

- Successful connection.
- Standardized query result structure.
- Health check.
- Successful disconnection.
- Standardized error handling.

**Latest validation (24 December 2026): 40/40 conformance tests passed.**

Run the conformance suite:

```bash
python -m pytest tests/test_connector_conformance.py -v
```

PostgreSQL, MySQL, MSSQL and Oracle require running database servers. SQLite, CSV and JSON use local resources, while REST API conformance tests use a mocked HTTP transport.

## Local Setup — MS SQL Server

`pyodbc` requires the Microsoft ODBC Driver 18 for SQL Server to be installed as a system driver.

Install on Windows:

```powershell
winget install Microsoft.msodbcsql.18
```

Verify the installation:

```powershell
Get-OdbcDriver | Where-Object Name -like "*SQL Server*"
```

Without the required system driver, MSSQL connection tests may fail with an `[IM002] Data source name not found` error.

## Documentation

- [M4 Connector Readiness](../../docs/data-layer/m4_connector_readiness.md)
- [Connector Summary](../../docs/data-layer/connector_summary_m4_prep_v1.md)