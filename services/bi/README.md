# BI Backend

**Status:** 🚧 In progress — M9  
**Owner:** Abdalla

## Description

The BI backend provides analytical query execution and dashboard persistence for the BI Dashboard & Analytics module.

## Main Files

| File | Description |
|------|-------------|
| `api.py` | FastAPI endpoints for BI queries and dashboard management |
| `dashboard_store.py` | PostgreSQL-based dashboard persistence |
| `models.py` | Pydantic models and validation rules |
| `query.py` | Registry-based query validation, SQL generation and execution |

## Implemented Features

- Structured analytical queries with measures, dimensions, filters and sorting.
- Aggregations: sum, count, avg, min and max.
- Date grouping by day, month and year.
- Registry-based table and column validation.
- Parameterized SQL queries.
- Read-only query execution with a configurable statement timeout.
- Dashboard creation, listing, retrieval and replacement.
- Dashboard configuration persistence using PostgreSQL JSONB.
- Query and dashboard validation.
- Query result metadata, row limits and truncation indicators.

## Implemented API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/bi/query` | Execute an analytical query |
| GET | `/api/bi/dashboards` | List saved dashboards |
| POST | `/api/bi/dashboards` | Create a dashboard |
| GET | `/api/bi/dashboards/{id}` | Retrieve a dashboard |
| PUT | `/api/bi/dashboards/{id}` | Replace a dashboard |

## Architecture

The query engine uses the warehouse schema registry (`dw_meta.schema_registry`) to validate analytical queries.

Validated queries are translated into parameterized SQL and executed through the Abstraction Layer using read-only transactions.

Dashboard configurations are stored in `bi_meta.dashboards` by default.

The frontend implementation is located in [`../bi-dashboard/frontend/`](../bi-dashboard/frontend/).

## Known Limitations

- Column masking is not currently enforced and is planned for M11.
- The BI layer operates on demo data until M11 security is completed.
- Dashboard deletion and drill-down are not part of the M9 scope.
- Excel export is not built yet.
- PDF export moved to M10.

## Documentation

- [BI API Contract](../../docs/planning/bi_api_contract.md)
- [BI Dashboard & Analytics](../bi-dashboard/README.md)
