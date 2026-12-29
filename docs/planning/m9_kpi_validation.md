# Milestone 9 KPI Validation Record

**Project:** SUBOP
**Milestone:** 9 — BI Dashboard & Analytics
**Protocols:** `docs/planning/overdue_kpi_protocols.md` for Sections 1 and 2, committed in
`5f356af` on 28 December 2026, before any run

| Section | KPI | Task | Status |
|---|---|---|---|
| 1 | ETL speed, 1,000,000 rows in under 300 seconds | M9W32T5 | Baseline measured; the runs after the fix are open |
| 2 | Abstraction performance, at least 0.85 of native throughput | M9W33T1 | Not run yet |
| 3 | DW schema automation, at least 80% faster than manual | M9W33T2 | Not run yet |
| 4 | Dashboard creation under 15 minutes | M9W33T9 | Not run yet |

## 1. ETL Speed — M9W32T5

**Owner:** Abdalla
**Dates:** baseline on 29 December 2026
**Environment:** Local Development — Docker Compose (Windows, Git Bash)
**Result:** open until the runs after the fix. The baseline result is **4371.206167
seconds** for 1,000,000 rows of 4 columns, the slower of two runs. That is more than 14
times the 300-second limit.

### 1.1 Runs

| Run | Commit | `started_at` (UTC) | `finished_at` (UTC) | Seconds | Rows read | Rows written |
|---|---|---|---|---|---|---|
| Baseline 1 | `d0ad919` | 2026-12-29 11:26:48.015280 | 2026-12-29 12:39:39.221447 | **4371.206167** | 1,010,000 | 1,000,000 |
| Baseline 2 | `d0ad919` | 2026-12-29 12:51:05.017651 | 2026-12-29 14:01:23.260559 | 4218.242908 | 1,010,000 | 1,000,000 |

Both runs have the status `succeeded`. Run ids: `b1f8da22-11c5-49d5-95b5-aecc0e33cbf9` and
`2c42e003-8710-434d-b1ad-62353db2b6a5`.

### 1.2 Data and Row Check

`bench.orders_raw` was generated once, before baseline 1, with `--rows 1000000 --tables etl`
and the default seed. Before each run its checksum was the same and the target was empty:

```
bench.orders_raw: 1010000 rows, checksum 1510443638342716127471
bench.orders_loaded: 0 rows, checksum 0
```

After each run the source rows with an amount and the target rows gave the same figures:

```
  side  |  count  | quantity |    amount
--------+---------+----------+---------------
 target | 1000000 |  4998741 | 1261461285.43
 source | 1000000 |  4998741 | 1261461285.43
```

### 1.3 Machine

| Item | Value |
|---|---|
| Computer | laptop, AMD Ryzen 5 3500U, 13.9 GB of memory, Windows |
| Memory given to Docker | 7,237,500,928 bytes |
| PostgreSQL | 15.18 (Debian 15.18-1.pgdg13+1) |
| Containers running | `postgres` and `subop-api` only |
| Also running | a MySQL server installed on Windows (`mysqld`), left running for all runs |

### 1.4 How the Runs Followed the Protocol

- **Same steps, one script.** A local script ran the commands of protocol Section 3.3 in
  their order, with the same pipeline, and kept every output.
- **API container started another way.** The command in Section 3.2 built the image, but
  could not start `subop-mysql`: port 3306 was already taken by the MySQL server on
  Windows. The API was started with `docker compose up -d --no-build --no-deps subop-api`.
  Neither the pipeline nor the timing uses MySQL. The code in the container was compared
  with the commit before each run and was equal.
- **Rehearsal.** Before the data was generated, one run with 10,000 rows tested the
  commands. It took 26.42193 seconds and is not a KPI result.
- **One extra query.** During baseline 1, one read of PostgreSQL's row counter checked
  that the run was moving.
- **Sleep.** Windows' power log (Kernel-Power events 42, 107, 506 and 507) was read after
  each run. It has no sleep event from 11:26 UTC, when baseline 1 started, until the end
  of baseline 2.

### 1.5 Second-Person Check

Open. The five checks of protocol Section 5 are done by someone other than Abdalla.
