# Overdue KPI Protocols: ETL Speed and Abstraction Performance

**Task:** M9W32T2 · **Owner:** Abdalla · **Date:** 28 December 2026
**Purpose:** The written rules for the two overdue KPIs, committed **before** any run.
Results go to `docs/planning/m9_kpi_validation.md`: Section 1 for ETL speed (M9W32T5) and
Section 2 for abstraction performance (M9W33T1).

| KPI | Target | Due | Decided by |
|---|---|---|---|
| ETL speed | 1,000,000 rows in under 300 seconds | September 2026 | the slower of two runs after the fix |
| Abstraction performance | at least 0.85 of native throughput | August 2026 | the lowest of three ratios |

## 1. Rules for Both KPIs

1. **Protocol first.** This file is on a commit older than the first run. A later change is
   allowed only before the run it affects, and the record says what changed and why.
2. **Every run is recorded,** unrounded, with the commit it ran on. A slow run is a result.
3. **A run is invalid only if** its status is not `succeeded`, a row check fails, or the
   computer slept or restarted during it. An invalid run stays in the record with its
   reason, and is repeated.
4. **Same data.** The checksums printed by `--check` are recorded and must be equal for all
   runs that are compared.
5. **Same machine and settings.** One computer, on mains power, with sleep turned off and
   no other heavy program open. No PostgreSQL setting is changed for a run.
6. **Met or not met,** nothing in between. If a KPI is not met, the slowest step is named.

## 2. Data

`infrastructure/scripts/generate_benchmark_data.py` fills the schema `bench` from a fixed
seed (20261228). The CDC publication lists its tables by name, so `bench` is never captured.
The data is generated and holds no names or other personal data.

| Table | Rows | Used for |
|---|---|---|
| `bench.orders_raw` | 1,010,000 | ETL source, and the reads in Section 4 |
| `bench.orders_loaded` | empty before each run | ETL target |
| `bench.customers`, `bench.orders` | 500 and 5,000 | small set for the dashboard task card; not used by either KPI |

`bench.orders_raw` holds 1,000,000 complete rows and 10,000 rows with no amount. The
pipeline must drop those 10,000, so exactly 1,000,000 rows are written.

**Row size.** A source row has four short columns: `id`, `qty_text`, `amount`, `note`. The
engine holds all rows in memory at once: a check on 28 December, with writes switched off
and nothing timed, peaked at about 1.3 GB for this table and about 1.8 GB for a similar one
with seven columns. Narrow rows are also an easier test than wide ones, so the result is
reported as "1,000,000 rows of 4 columns", never as "1,000,000 rows" alone.

## 3. ETL Speed

### 3.1 What Is Measured

| Item | Rule |
|---|---|
| Work | one pipeline, started through `POST /api/pipelines/`, from `pg-main` to `dw-main` |
| Transformations | all four types: rename, cast, drop null rows, drop columns |
| Time | the run record's `finished_at` minus `started_at` |
| States | **baseline:** the engine as it is on `develop`; **after the fix:** with batch writes |
| Runs | two per state, the same number for both |
| Result of a state | the **slower** of its two runs |
| Verdict | **met** if the result after the fix is under 300 seconds. The baseline is reported beside it |

`pg-main` and `dw-main` are two connections to the same PostgreSQL server, as everywhere in
the development stack. No network between two servers is measured.

**The cast is to a whole number, not to `float`.** A `float` cast makes the engine keep one
lineage entry for every row, which costs time and memory. This choice makes the run lighter
and is stated in the record.

### 3.2 Prepare, Once Per State

The API image holds a copy of the code, so it is rebuilt for each state. Build before
stopping the other containers, because `up` starts them again.

```bash
git status --short && git log -1 --oneline      # clean tree; record the commit
docker compose up -d --build subop-api
docker compose stop mysql mssql oracle pgadmin kafka-ui connect kafka zookeeper
docker compose ps --services --status running    # expect: postgres, subop-api

# no output means the container runs the code of this commit
docker compose exec -T subop-api cat services/etl_engine/executor.py \
  | diff --strip-trailing-cr - services/etl_engine/executor.py

docker info --format '{{.MemTotal}}'             # record; memory Docker has, in bytes
```

Stop the CDC consumer too, if it is running on the host.

Generate the data once, before the first baseline run. It is **not** generated again for
the second state:

```bash
python infrastructure/scripts/generate_benchmark_data.py --rows 1000000 --tables etl
```

### 3.3 Each Run

**1. Reset and check.** Record the output. `orders_loaded` must have 0 rows and the
`orders_raw` checksum must equal the first one.

```bash
docker compose restart subop-api
python infrastructure/scripts/generate_benchmark_data.py --reset-target
```

**2. Start the pipeline.** The call returns when the run has ended, which can take more
than an hour for the baseline. Wait about 20 seconds after the restart first.

```bash
curl -s -X POST http://localhost:8000/api/pipelines/ \
  -H 'Content-Type: application/json' -d @- <<'JSON'
{
  "name": "bench-etl-speed",
  "source": {"connector_type": "postgresql", "connection_ref": "pg-main", "object": "bench.orders_raw"},
  "transformations": [
    {"step_id": "rename", "type": "rename_columns", "params": {"mapping": {"qty_text": "quantity"}}},
    {"step_id": "cast", "type": "type_cast", "params": {"casts": {"quantity": "int"}}},
    {"step_id": "drop-nulls", "type": "drop_null_rows", "params": {"required_columns": ["amount"]}},
    {"step_id": "drop-note", "type": "drop_columns", "params": {"columns": ["note"]}}
  ],
  "target": {"connector_type": "postgresql", "connection_ref": "dw-main", "object": "bench.orders_loaded", "write_mode": "append"},
  "processing_purpose": "KPI benchmark on generated data",
  "data_subject_categories": [],
  "transfer_recipients": []
}
JSON
```

**3. Save the run record** before anything restarts the API, because runs are kept in
memory only. Use `id` and `run_id` from the answer above:

```bash
curl -s http://localhost:8000/api/pipelines/<id>/runs/<run_id>
```

**4. Check the rows.** `status` is `succeeded`, `rows_read` is 1010000 and `rows_written`
is 1000000. This query must print the same three figures on both lines:

```bash
docker compose exec -T postgres psql -U subop -d subop -c "
SELECT 'source' AS side, count(*), sum(qty_text::int) AS quantity, sum(amount) AS amount
FROM bench.orders_raw WHERE amount IS NOT NULL
UNION ALL
SELECT 'target', count(*), sum(quantity), sum(amount) FROM bench.orders_loaded"
```

### 3.4 After the Last Run of the Day

```bash
docker compose start
bash infrastructure/scripts/check_cdc_slot.sh
```

While Connect is stopped, the CDC slot makes PostgreSQL keep its write-ahead log, so disk
use grows until Connect runs again. Do not leave it stopped for days.

### 3.5 What the Record Holds

For each run: state, commit, `started_at`, `finished_at`, seconds (unrounded), rows read and
written, checksum of `bench.orders_raw`, and the output of the row check. Once: computer,
memory given to Docker, PostgreSQL version, containers running.

## 4. Abstraction Performance

### 4.1 What Is Compared

The same SQL runs in two ways on the same PostgreSQL:

| Side | How |
|---|---|
| **SUBOP** | `AbstractionLayer.execute_query` and `execute_write`, on a connection from `resolve_connection` |
| **Native** | `psycopg2` directly, with `RealDictCursor`, and a commit after each statement |

**Both sides return rows with column names, and both commit after each statement** (decided
28 December 2026), so they do the same work. This is the easier of two possible
comparisons: psycopg2's default cursor returns plain tuples, which is less work. The tuple
time is therefore recorded too (4.3), and the record says which comparison decides.

### 4.2 The Three Workloads

| Workload | One round | Counted as |
|---|---|---|
| Large read | `SELECT id, qty_text, amount, note FROM bench.orders_raw WHERE id <= 100000 ORDER BY id` | 100,000 rows |
| Small reads | 2,000 reads of one row by `id`, ids 1 to 2,000 | 2,000 rows |
| Writes | 2,000 single-row `INSERT`s into a `bench` table that is emptied before each side's turn | 2,000 rows |

| Item | Rule |
|---|---|
| Data | `bench.orders_raw` as generated in 3.2, same checksum |
| Rounds | one warm-up round, recorded but not counted, then 10 counted rounds |
| Order | the two sides alternate who goes first, round by round |
| Clock | `time.perf_counter()` around the statements only; connecting and emptying are outside |
| Throughput | rows in the 10 counted rounds divided by their total time |
| Ratio | SUBOP throughput divided by native throughput, per workload, unrounded |
| Verdict | **met** if **all three** ratios are at least 0.85 |

### 4.3 Recorded Beside the Verdict

These do not decide the KPI. Both use the large read and the same 10 rounds:

- native with the default cursor (plain tuples);
- SUBOP with `column_types` given for all four columns. This turns on type mapping for each
  value. Today only the ETL engine does this, for the columns a pipeline casts.

### 4.4 How It Runs

The script is `infrastructure/scripts/benchmark_abstraction.py`, written in M9W33T1. It runs
inside the API container, next to PostgreSQL. From the host, each call would also cross
Docker's port forwarding, and that extra time on both sides would hide SUBOP's own cost.

```bash
docker compose exec -T subop-api python - < infrastructure/scripts/benchmark_abstraction.py
```

Preparation is the same as 3.2. The record holds the commit, the `--check` output, every
round's time for both sides, the three ratios and the two extra figures.

## 5. Second-Person Check

For each KPI, someone other than the person who ran it confirms:

1. this protocol was committed before the first run;
2. each run followed it as written, or the change is recorded;
3. the row counts match;
4. `started_at` and `finished_at` give the recorded seconds;
5. all runs that are compared used the same data and machine.
