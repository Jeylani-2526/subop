# Milestone 9 KPI Validation Record

**Project:** SUBOP
**Milestone:** 9 — BI Dashboard & Analytics
**Protocols:** `docs/planning/overdue_kpi_protocols.md` for Sections 1 and 2, committed in
`5f356af` on 28 December 2026, before any run; `docs/planning/m9_kpi_schema_spec.md` for
Section 3, last changed in `79d550b` on 30 December 2026, before the run

| Section | KPI | Task | Status |
|---|---|---|---|
| 1 | ETL speed, 1,000,000 rows in under 300 seconds | M9W32T5 | **MET** (due September 2026, measured 29 December) |
| 2 | Abstraction performance, at least 0.85 of native throughput | M9W33T1 | Not run yet |
| 3 | DW schema automation, at least 80% faster than manual | M9W33T2 | **NOT MET** (measured 30 December; also not met in M8) |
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

## 3. DW Schema Automation — M9W33T2

**Owner:** Abdalla
**Date:** 30 December 2026
**Environment:** Local Development — Docker Compose (Windows, Git Bash), PostgreSQL only
**Spec:** `docs/planning/m9_kpi_schema_spec.md`, last changed in `79d550b` before the run
**Commit of the run:** `0444620`
**Result:** **NOT MET.** The generated half took **0.8815980048771038** of the manual half's
time, against a limit of 0.20. Both halves built the same five tables. An outside tool was used
to correct errors in both files, which the spec does not allow (3.2), so the ratio is not a
clean measurement. Section 3.3 explains why a clean run would very likely not have met the KPI
either.

### 3.1 Times

| Half | Start (UTC) | End (UTC) | Seconds |
|---|---|---|---|
| Generated | 2026-12-30 12:28:15.660 | 2026-12-30 12:47:22.418 | **1146.758** |
| Manual | 2026-12-30 12:52:59.593 | 2026-12-30 13:14:40.365 | **1300.772** |

- The lines are in `docs/planning/m9_kpi_run_log.txt`, committed unedited.
- The log has one extra `generated start` line and two extra `manual start` lines, written when
  the start command was used again after an error. By the spec the first start line counts.
- The equality check found no difference, so no clock was resumed. For each half, the time to
  the first run without errors and the time to the correct result are the same.

### 3.2 How the Files Were Written

Abdalla did both halves, generated first, on the same day and computer. By Abdalla's account,
every line of both files was first typed by hand. When the first run of each file gave an
error, an outside tool was used to correct the text, and its version was pasted back.

- **Generated half:** the first run failed with invalid JSON. The run without errors ended
  78.889 seconds after the second start line.
- **Manual half:** the first run failed on a misspelled word. The second run failed on a marker
  that had been copied together with the corrected text. The third run succeeded.

For the corrections, this breaks rules 3 (typed by hand, nothing pasted), 4 (only the spec
open) and 5 (no help) of the spec. Correcting by hand would have taken a different time in both
halves, most likely longer. How much longer is not known. The committed files are the corrected
versions.

### 3.3 What a Clean Run Could Have Changed

The log does not show when the first run of each file failed, only when the start command was
used again after it: 1067.869 seconds after the start for the generated half, and 1116.997
seconds for the manual half. So this is an estimate, not a proof.

- By those lines, typing and the first run took about the same time in both halves. The KPI
  needs the manual half to take five times as long as the generated half.
- With 1067.869 seconds for the generated half and nothing added for its correction, the manual
  half would have to take at least 5339.345 seconds. That leaves about 70 minutes for
  correcting the SQL by hand. The first error in it was one misspelled word.

### 3.4 Equality Check

```
Compared dw with dw_manual_m9: fact_nw_orders, dim_nw_customer, dim_nw_employee, dim_nw_shipper, dim_nw_order_date
Checked: tables, columns, types, nullability, primary keys, foreign keys
RESULT: IDENTICAL
```

There is no "For information" list, so identity columns and unique rules match too. The
personal data values, SCD types and tracked columns in the definition match Section 3 of the
spec.

### 3.5 How the Run Followed the Spec

| Rule | As run |
|---|---|
| 1. Who and order | as written: Abdalla, generated first, same day and computer |
| 2. Nothing drafted before | as written; both ways were practised on other tables (a library) the same day, with guidance |
| 3. Typed by hand | **not followed for the corrections** (3.2) |
| 4. Only the spec open | **not followed for the corrections** (3.2) |
| 5. No help | **not followed for the corrections** (3.2) |
| 6. Clock | as written; the first start lines count |
| 7. Later differences | none found |
| 8. One attempt | as written; no half was started again from an empty file |

- **No second person.** Nobody else reviewed the spec for fairness or checked the times
  (Section 8 of the spec).
- **Advisor.** The advisor's agreement to the spec was not obtained before the run.

### 3.6 Why It Was Not Met

The definition is shorter than the SQL, but not five times shorter. Without spaces it has 1,187
characters, against 2,087 for the SQL, which is 57%. The generator saves the column lists, the
types and the warehouse columns, but a person still types every table, key, link and personal
data value.

### 3.7 What the Result Does Not Show

- **Pasting.** Many engineers would paste the column list instead of typing it. That would make
  the manual half faster and the ratio worse for SUBOP.
- **One person, one run.** Another person may type or remember the format at another speed.
- **Not comparable with M8.** The M8 figure, 0.327, was the lowest possible ratio from a record
  with missing times, not a measured one.
- **Table creation only.** Loading data and changing a schema later were not timed.

### 3.8 Evidence

| File | Content |
|---|---|
| `docs/planning/m9_kpi_run_log.txt` | all time lines, errors and the check, unedited |
| `docs/planning/m9_kpi_northwind_star.json` | the generated half |
| `docs/planning/m9_kpi_manual_ddl.sql` | the manual half |

The definition was run from `services/warehouse/definitions/kpi_northwind_star.json`, the path
in the spec. It was moved afterwards with its content unchanged: a test reads every file in that
folder without a database, and this definition takes its columns from the source tables.

Whether to improve the generator and measure again is still open.
