# Module 5 — Metadata-Driven Data Warehouse

**Status:** Implemented — core warehouse infrastructure available; Snowflake schemas and CDC-to-SCD integration deferred to M10  
**Owner:** Abdullah + Omer

## Description

Provides metadata-driven warehouse schema generation and management, including fact tables, dimension tables, Slowly Changing Dimensions (SCD) and schema comparison.

The module uses metadata definitions to reduce the need for manually written SQL.

## Main Files

| File | Description |
|------|-------------|
| `api.py` | Warehouse API |
| `metadata.py` | Warehouse metadata definitions |
| `pg_types.py` | PostgreSQL type handling |
| `scd_loader.py` | Slowly Changing Dimension loading |
| `schema_compare.py` | Warehouse schema comparison |
| `schema_generator.py` | Metadata-driven schema generation |
| `source_catalog.py` | Source metadata catalog |
| `definitions/demo_orders_star.json` | Example orders star schema definition |
| `definitions/kpi_shipments_star.json` | Example shipments KPI star schema definition |

## KPI Target

Warehouse schema generated 80% faster than a manually written equivalent.

Not met in M8: at least 0.327 of the manual time, against a target of 0.20.

## Storage

PostgreSQL 15 is the target database. No separate analytical engine
(e.g. ClickHouse) is included — the BI layer queries PostgreSQL directly.

## Remaining Work

- Snowflake schemas — deferred to M10.
- CDC-to-SCD integration — deferred to M10.
