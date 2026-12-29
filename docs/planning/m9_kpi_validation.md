# Milestone 9 KPI Validation Record

**Project:** SUBOP
**Milestone:** 9 — BI Dashboard & Analytics
**Protocols:** `docs/planning/overdue_kpi_protocols.md` for Sections 1 and 2, committed in
`5f356af` on 28 December 2026, before any run

| Section | KPI | Task | Status |
|---|---|---|---|
| 1 | ETL speed, 1,000,000 rows in under 300 seconds | M9W32T5 | **MET** (due September 2026, measured 29 December) |
| 2 | Abstraction performance, at least 0.85 of native throughput | M9W33T1 | Not run yet |
| 3 | DW schema automation, at least 80% faster than manual | M9W33T2 | Not run yet |
| 4 | Dashboard creation under 15 minutes | M9W33T9 | Not run yet |

## 1. ETL Speed — M9W32T5

**Owner:** Abdalla
**Date:** 29 December 2026
**Environment:** Local Development — Docker Compose (Windows, Git Bash)
**Result:** **MET.** 1,000,000 rows of 4 columns took **42.389144 seconds** after the fix,
the slower of two runs, against a limit of 300 seconds. The baseline on the same data and
machine was **4371.206167 seconds**, so the fix made the pipeline about 103 times faster.

### 1.1 Runs

| Run | Commit | `started_at` (UTC) | `finished_at` (UTC) | Seconds | Rows read | Rows written |
|---|---|---|---|---|---|---|
| Baseline 1 | `d0ad919` | 2026-12-29 11:26:48.015280 | 2026-12-29 12:39:39.221447 | **4371.206167** | 1,010,000 | 1,000,000 |
| Baseline 2 | `d0ad919` | 2026-12-29 12:51:05.017651 | 2026-12-29 14:01:23.260559 | 4218.242908 | 1,010,000 | 1,000,000 |
| After the fix 1 | `9dd8af4` | 2026-12-29 16:13:00.309912 | 2026-12-29 16:13:42.699056 | **42.389144** | 1,010,000 | 1,000,000 |
| After the fix 2 | `9dd8af4` | 2026-12-29 16:13:58.511024 | 2026-12-29 16:14:38.754383 | 40.243359 | 1,010,000 | 1,000,000 |

All four runs have the status `succeeded`. The slower run of each state, in bold, is the
result of that state. Run ids, in order: `b1f8da22-11c5-49d5-95b5-aecc0e33cbf9`,
`2c42e003-8710-434d-b1ad-62353db2b6a5`, `47fbd1de-dedf-4485-8114-fe44963eab16` and
`42487f34-b120-49d7-bf10-2ea91fc27a8e`.

### 1.2 What Changed Between the Two States

The engine wrote every row with its own `INSERT` and its own commit. Commit `9dd8af4`
writes up to 1,000 rows with one `INSERT` and one commit on PostgreSQL. Other databases
get their own limits, and a type without a limit is still written row by row. The read and
the four transformations did not change.

### 1.3 Data and Row Check

`bench.orders_raw` was generated once, before baseline 1, with `--rows 1000000 --tables etl`
and the default seed. Before each of the four runs its checksum was the same and the
target was empty:

```
bench.orders_raw: 1010000 rows, checksum 1510443638342716127471
bench.orders_loaded: 0 rows, checksum 0
```

After each of the four runs the source rows with an amount and the target rows gave the
same figures:

```
  side  |  count  | quantity |    amount
--------+---------+----------+---------------
 target | 1000000 |  4998741 | 1261461285.43
 source | 1000000 |  4998741 | 1261461285.43
```

### 1.4 Machine

| Item | Value |
|---|---|
| Computer | laptop, AMD Ryzen 5 3500U, 13.9 GB of memory, Windows |
| Memory given to Docker | 7,237,500,928 bytes |
| PostgreSQL | 15.18 (Debian 15.18-1.pgdg13+1) |
| Containers running | `postgres` and `subop-api` only, checked before each run |
| Also running | a MySQL server installed on Windows (`mysqld`), seen on port 3306 before baseline 1 |

### 1.5 How the Runs Followed the Protocol

- **Same steps, one script.** A local script ran the commands of protocol Section 3.3 in
  their order, with the same pipeline, and kept every output.
- **API container started another way.** The command in Section 3.2 built the image, but
  could not start `subop-mysql`: port 3306 was already taken by the MySQL server on
  Windows. The API was started with `docker compose up -d --no-build --no-deps subop-api`.
  Neither the pipeline nor the timing uses MySQL. The code in the container was compared
  with the commit before each run and was equal.
- **Rehearsal.** Before the 1,000,000 rows were generated, one run with 10,000 rows
  tested the commands. It took 26.42193 seconds and is not a KPI result.
- **One extra query.** During baseline 1, one read of PostgreSQL's row counter checked
  that the run was moving.
- **Sleep.** Windows' power log (Kernel-Power events 42, 107, 506 and 507) was read after
  each baseline run. It has no sleep event from 11:26 UTC, when baseline 1 started, until
  the end of baseline 2. The log was not read after the two short runs that followed the
  fix; a sleep could not have made them look faster.

### 1.6 What the Result Does Not Show

- **Narrow rows.** The source has 4 short columns and the target 3. Wider rows take longer
  and need more memory, because the engine holds all rows at once.
- **A light cast.** The cast is to a whole number. A cast to `float` makes the engine keep
  one lineage entry for every row, which costs time and memory.
- **One server.** Source and target are in the same PostgreSQL, so no network between two
  servers is measured.
- **PostgreSQL only.** Writing to MySQL, SQL Server or SQLite was not timed.

### 1.7 Second-Person Check

Open. The five checks of protocol Section 5 are done by someone other than Abdalla.
