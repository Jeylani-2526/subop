# Module 3 — ETL Engine

**Status:** Implemented — core ETL engine available  
**Owner:** Abdullah + Omer

## Description

Provides extract, transform and load pipeline infrastructure across heterogeneous data sources using a database-agnostic Pipeline DSL.

The module includes pipeline execution, connection resolution, pipeline and run storage, API infrastructure, lineage storage and data quality hooks.

## Main Files

| File | Description |
|------|-------------|
| `pipeline.py` | Pipeline definitions |
| `executor.py` | Pipeline execution |
| `connection_resolver.py` | Connector and connection resolution |
| `pipeline_store.py` | Pipeline storage |
| `run_store.py` | Pipeline run storage |
| `api/app.py` | ETL Engine API |
| `lineage_store.py` | Lineage storage |
| `data_quality_hook.py` | Data quality integration hook |
| `compliance_check.py` | Compliance checks |
| `demo_etl_pipeline_e2e.py` | End-to-end ETL demonstration |

## KPI Target

1 million rows processed in under 5 minutes.

Met on 29 December 2026: 1,000,000 rows of 4 columns in 42.389144 seconds (the slower of two runs).

## Documentation

- [ETL Engine API Specification](../../docs/data-layer/etl_engine_api_spec_v1.md)
- [ETL Engine Contracts](../../docs/data-layer/etl_engine_contracts_v1.md)
- [ETL Engine Contracts Outline](../../docs/data-layer/etl_engine_contracts_outline_v1.md)
