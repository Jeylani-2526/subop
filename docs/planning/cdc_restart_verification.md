# CDC Restart and Resume Verification Report (M9W32T9)

**Date:** November 25, 2026  
**Scope:** Scenario A (Consumer Outage), Scenario B (Kafka Connect Outage), Scenario C (`subop-api` Restart and Status Endpoint Verification)

---

## 1. Summary Table

| Scenario | Test Step | `event_log` Total | `warehouse.orders` Row Count | Latest LSN (`max _cdc_lsn`) | Distinct LSN Count | Result |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| **Baseline (Snapshot)** | Seed rows loaded | 6 *(expected)* | 3 *(seed)* | `26735280` | 1 | Pass |
| **Scenario A** | Consumer outage + `id=4` (`INSERT`, `UPDATE`, `DELETE`) + restart | **9** *(+3)* | **4** *(id=4 soft-deleted)* | **`27065776`** | **2** | Pass |
| **Scenario B** | `connect` outage + `id=5` (`INSERT`, `UPDATE`, `DELETE`) + restart | **12** *(+3)* | **5** *(id=5 soft-deleted)* | **`27078616`** | **3** | Pass |
| **Scenario C** | `subop-api` restart + status endpoint check | 12 | 5 | `27078616` | 3 | Pass (`200 OK`, findings noted) |

---

## 2. Environment Setup and Baseline State

Because the Kafka bootstrap environment variable was not set inside `subop-api`, the consumer was run with `--bootstrap kafka:29092`. Initially, 6 seed records (`id=1,2,3` for `cdc_demo.orders`, `id=1001,1002,1003` for `cdc_demo.customers`) were processed.

```text
docker compose exec subop-api env | grep -iE "KAFKA|BOOTSTRAP"
KAFKA_CONNECT_URL=http://connect:8083
```

```text
grep -E "KAFKA_ADVERTISED_LISTENERS|BOOTSTRAP" docker-compose.yml
      KAFKA_ADVERTISED_LISTENERS:             PLAINTEXT://kafka:29092,PLAINTEXT_HOST://localhost:9092
      BOOTSTRAP_SERVERS: kafka:29092
      KAFKA_CLUSTERS_0_BOOTSTRAPSERVERS: kafka:29092
```

```text
docker compose exec subop-api python -m services.cdc.kafka_consumer --bootstrap kafka:29092
2026-11-25 14:02:49,249 INFO subscribed to ^subop-postgres-cdc\.cdc_demo\..* as group subop-cdc-consumer
2026-11-25 14:02:52,471 INFO snapshot cdc_demo.orders id=1 ts_ms=1795614588967 lsn=26735280 -> warehouse
2026-11-25 14:02:52,518 INFO snapshot cdc_demo.orders id=2 ts_ms=1795614588967 lsn=26735280 -> warehouse
2026-11-25 14:02:52,537 INFO snapshot cdc_demo.orders id=3 ts_ms=1795614588967 lsn=26735280 -> warehouse
2026-11-25 14:02:52,560 INFO snapshot cdc_demo.customers id=1001 ts_ms=1795614588967 lsn=26735280 -> warehouse
2026-11-25 14:02:52,572 INFO snapshot cdc_demo.customers id=1002 ts_ms=1795614588967 lsn=26735280 -> warehouse
2026-11-25 14:02:52,584 INFO snapshot cdc_demo.customers id=1003 ts_ms=1795614588967 lsn=26735280 -> warehouse
```

---

## 3. Scenario A: Consumer Outage

After stopping the consumer, `INSERT`, `UPDATE`, and `DELETE` changes for `id=4` were generated with `cdc_demo_changes.py --all`; once the consumer restarted, all three events were applied to the warehouse in order.

### Demo Changes (`id=4`)
```text
docker compose exec subop-api python -m services.cdc.cdc_demo_changes --all
INSERT id=4 commit_ts=2026-11-25T14:15:44.308883+00:00 commit_ts_ms=1795616144308 customer_id=9001
UPDATE id=4 commit_ts=2026-11-25T14:15:44.314202+00:00 commit_ts_ms=1795616144314 status=shipped
DELETE id=4 commit_ts=2026-11-25T14:15:44.321916+00:00 commit_ts_ms=1795616144321
```

### Consumer Restart and Processed Events
```text
docker compose exec subop-api python -m services.cdc.kafka_consumer --bootstrap kafka:29092
2026-11-25 14:16:28,704 INFO subscribed to ^subop-postgres-cdc\.cdc_demo\..* as group subop-cdc-consumer
2026-11-25 14:16:31,774 INFO insert cdc_demo.orders id=4 ts_ms=1795616144308 lsn=27064896 -> warehouse
2026-11-25 14:16:31,787 INFO update cdc_demo.orders id=4 ts_ms=1795616144314 lsn=27065560 -> warehouse
2026-11-25 14:16:31,799 INFO delete cdc_demo.orders id=4 ts_ms=1795616144321 lsn=27065776 -> warehouse
```

### Consumer State Output (`--show-state`)
```text
docker compose exec subop-api python -m services.cdc.kafka_consumer --show-state
cdc_demo.customers {"table_name": "cdc_demo.customers", "baseline": {"id": "INT8", "city": "VARCHAR(64)", "name": "VARCHAR(64)", "created_at": "TIMESTAMPTZ(6)", "updated_at": "TIMESTAMPTZ(6)"}, "halted": false, "halt_error_code": null, "halt_reason": null, "halted_at": null, "last_event_ts_ms": 1795614588967, "last_lsn": 26735280, "events_processed": 3}
cdc_demo.orders {"table_name": "cdc_demo.orders", "baseline": {"id": "INT8", "amount": "NUMERIC(12,2)", "status": "VARCHAR(32)", "created_at": "TIMESTAMPTZ(6)", "updated_at": "TIMESTAMPTZ(6)", "customer_id": "INT8"}, "halted": false, "halt_error_code": null, "halt_reason": null, "halted_at": null, "last_event_ts_ms": 1795616144321, "last_lsn": 27065776, "events_processed": 6}
```

### Database Verification
```text
docker compose exec postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "
SELECT count(*) AS event_log_count FROM cdc_meta.event_log;
SELECT * FROM warehouse.orders ORDER BY id;
SELECT max(_cdc_lsn) AS max_lsn, count(*) AS total_rows, count(DISTINCT _cdc_lsn) AS distinct_lsn FROM warehouse.orders;
"'
 event_log_count 
-----------------
               9
(1 row)

 max_lsn  | total_rows | distinct_lsn 
----------+------------+--------------
 27065776 |          4 |            2
(1 row)
```

---

## 4. Scenario B: Kafka Connect Outage

After stopping `connect`, `INSERT`, `UPDATE`, and `DELETE` records were created for `id=5`. When `connect` was started again, it returned to `RUNNING`, and 3 new events appeared in `cdc_meta.event_log` and `warehouse.orders`.

### Stopping Kafka Connect
```text
docker compose stop connect
[+] stop 1/1
 ✔ Container subop-connect Stopped
```

### Generating Changes While `connect` Was Stopped
```text
docker compose exec subop-api python -m services.cdc.cdc_demo_changes --all
INSERT id=5 commit_ts=2026-11-25T14:26:12.293364+00:00 commit_ts_ms=1795616772293 customer_id=9001
UPDATE id=5 commit_ts=2026-11-25T14:26:12.297626+00:00 commit_ts_ms=1795616772297 status=shipped
DELETE id=5 commit_ts=2026-11-25T14:26:12.301228+00:00 commit_ts_ms=1795616772301
```

### Starting Kafka Connect
```text
docker compose start connect
[+] start 3/3
 ✔ Container subop-zookeeper Healthy                                                                                                                                        0.5s ✔ Container subop-kafka     Healthy                                                                                                                                        0.5s ✔ Container subop-connect   Started
```

### Consumer Restart After `connect` Came Back Up
not recorded

### Connector Status
```text
curl -s http://localhost:8083/connectors/subop-postgres-cdc/status
{"name":"subop-postgres-cdc","connector":{"state":"RUNNING","worker_id":"172.18.0.11:8083","version":"3.6.3.Final"},"tasks":[{"id":0,"state":"RUNNING","worker_id":"172.18.0.11:8083","version":"3.6.3.Final"}],"type":"source"}
```

### Database Verification
```text
docker compose exec postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" --pset pager=off -c "
SELECT count(*) AS event_log_count FROM cdc_meta.event_log;
SELECT id, customer_id, status, amount, _cdc_lsn, _cdc_op, _cdc_deleted FROM warehouse.orders ORDER BY id;
SELECT max(_cdc_lsn) AS max_lsn, count(*) AS total_rows, count(DISTINCT _cdc_lsn) AS distinct_lsn FROM warehouse.orders;
"'
 event_log_count 
-----------------
              12
(1 row)

 id | customer_id | status  | amount | _cdc_lsn | _cdc_op  | _cdc_deleted 
----+-------------+---------+--------+----------+----------+--------------
  1 |        1001 | pending | 149.90 | 26735280 | snapshot | f
  2 |        1002 | paid    |  82.50 | 26735280 | snapshot | f
  3 |        1003 | shipped | 310.00 | 26735280 | snapshot | f
  4 |        9001 | shipped | 149.90 | 27065776 | delete   | t
  5 |        9001 | shipped | 149.90 | 27078616 | delete   | t
(5 rows)

 max_lsn  | total_rows | distinct_lsn 
----------+------------+--------------
 27078616 |          5 |            3
(1 row)
```

---

## 5. Scenario C: `subop-api` Restart and Status Endpoint Verification

After restarting `subop-api`, the container became `healthy` and the actual CDC status endpoint returned `200 OK` with the expected state.

### Service Status
```text
docker compose ps subop-api
NAME        IMAGE             COMMAND                  SERVICE     CREATED             STATUS                    PORTS
subop-api   subop-subop-api   "uvicorn services.et…"   subop-api   About an hour ago   Up 12 seconds (healthy)   0.0.0.0:8000->8000/tcp, [::]:8000->8000/tcp
```

### Endpoint Checks
```text
curl -s -i http://localhost:8000/api/v1/cdc/status
HTTP/1.1 404 Not Found
date: Wed, 25 Nov 2026 14:33:28 GMT
server: uvicorn
content-length: 22
content-type: application/json
vary: Origin
```

```text
curl -s http://localhost:8000/openapi.json | python -c "import sys, json; paths = [p for p in json.load(sys.stdin).get('paths', {}) if 'cdc' in p.lower()]; print(paths)"
['/api/cdc/connectors', '/api/cdc/connectors/{connector_id}/status', '/api/cdc/events']
```

```text
curl -s -i http://localhost:8000/api/cdc/connectors/subop-postgres-cdc/status
HTTP/1.1 200 OK
date: Wed, 25 Nov 2026 14:36:02 GMT
server: uvicorn
content-length: 982
content-type: application/json
vary: Origin

{"connector_id":"subop-postgres-cdc","connector_name":"subop-postgres-cdc","state":"RUNNING","task_state":"RUNNING","connect_reachable":true,"last_event_ts_ms":1795616772301,"events_processed":12,"halted":false,"tables":[{"table":"cdc_demo.orders","events_processed":9,"last_event_ts_ms":1795616772301,"last_lsn":27078616,"halted":false,"halt_error_code":null,"halt_reason":null,"halted_at":null},{"table":"cdc_demo.customers","events_processed":3,"last_event_ts_ms":1795614588967,"last_lsn":26735280,"halted":false,"halt_error_code":null,"halt_reason":null,"halted_at":null}],"halted_tables":[],"drift_state":"none","lag_ms":96284,"latency":{"window_size":100,"sample_size":6,"e2e":{"median_ms":71872.0,"p95_ms":96281.75,"max_ms":96284},"capture":{"median_ms":48304.5,"p95_ms":96114.75,"max_ms":96115},"publish":{"median_ms":142.0,"p95_ms":158.0,"max_ms":160},"consumer":{"median_ms":23423.0,"p95_ms":46827.5,"max_ms":46830},"warehouse":{"median_ms":3.0,"p95_ms":7.75,"max_ms":9}}}
```

---

## 6. Findings and Unexpected Observations

* **Endpoint path mismatch (`/api/v1/cdc/status` -> `404`):** `/api/v1/cdc/status` returned `404 Not Found`; the OpenAPI schema showed `/api/cdc/connectors/subop-postgres-cdc/status`, which returned `200 OK`.
* **Missing Kafka bootstrap env var in `subop-api`:** No Kafka bootstrap environment variable was set in the container, so the consumer required `--bootstrap kafka:29092`.
* **Missing helper utility in container:** `pkill` was not available inside `subop-api`, so `docker compose restart subop-api` was used to end the consumer session.
* **Outage-related lag value:** The status response reported `lag_ms` `96284` and `e2e.max_ms` `96284`, reflecting the service stop/restart window during testing.