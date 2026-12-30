# Module 4 — CDC / Real-Time Layer

**Status:** Implemented — core CDC infrastructure available; CDC-to-SCD integration deferred to M10  
**Owner:** Abdullah + Omer

## Description

Captures database changes (INSERT, UPDATE, DELETE) in near-real-time using Debezium and Apache Kafka, and delivers normalized change events to the data warehouse.

The module includes Kafka consumption, event normalization, warehouse delivery, state management and latency monitoring.

## Main Files

| File | Description |
|------|-------------|
| `api.py` | CDC API |
| `kafka_consumer.py` | Kafka event consumption |
| `normalizer.py` | Change event normalization |
| `warehouse_sink.py` | Warehouse event delivery |
| `state_store.py` | CDC state management |
| `latency_kpi.py` | Latency KPI calculation |
| `latency_store.py` | Latency data storage |
| `cdc_demo_changes.py` | CDC demonstration |
| `cdc_replication_setup.sql` | Database replication setup |
| `debezium_postgres_connector.json` | Debezium PostgreSQL connector configuration |

## KPI Target

End-to-end latency under 30 seconds from source change to warehouse delivery.

Met in M8 for PostgreSQL: p95 649.85 ms idle, 648.95 ms active.

## Prerequisites

- Apache Kafka
- Debezium / Kafka Connect
- PostgreSQL configured for logical replication
- Target data warehouse

## Remaining Work

CDC-to-SCD integration has been deferred to M10.
