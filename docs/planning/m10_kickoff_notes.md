# SUBOP — M10 Kickoff Notes

**Milestone:** M10 — Data Quality, Profiling, Lineage & Catalog (29 December 2026 – 2 February 2027, Weeks 34–39)
**Decided:** Tuesday 29 December 2026
**Checked against:** `develop` at `8b983ba`

---

## Part A — Starting Point

### 1. Where M10 Starts

| What | State on 29 December |
|---|---|
| BI layer | Query API, saved dashboards and the builder with filters are on `develop`. |
| ETL speed and abstraction performance KPIs | **Not measured, overdue.** The protocol is in `overdue_kpi_protocols.md`. The ETL speed runs started on 29 December. |
| Warehouse automation KPI | **Not met** in M8 (at least 0.327 of the manual time, against 0.20). Measured again in M10. |
| Dashboard creation KPI | **Not met.** The sessions were not held in M9. The task card is on `develop` (PR #74). |
| Pipelines, runs and lineage | Kept in memory. They disappear when `subop-api` restarts, and a pipeline runs only once, when it is created. |
| Data quality | `data_quality_hook.py` always passes and gives no score. It is already called before every write. |
| Quality, lineage and catalog pages | Placeholder pages without data. |
| `main` | 35 commits behind `develop`. |
| CI on `8b983ba` | Tests, Lint and the frontend job are green. |
| Open pull requests | #70 (module READMEs), #73 (warehouse KPI spec), #79 (M9 frontend handoff). |

The frontend starts from Beyza's M9 handoff, `component_status_m9_handoff_v1.md` (PR #79).

### 2. Work Carried From M9

This is the list in `m9_kickoff_notes.md`, Part B, item 8. Each item now has a place.

| Item | Owner | Place in M10 |
|---|---|---|
| ETL speed KPI | Abdalla | Task 1 |
| Warehouse KPI re-run | Abdalla | Task 2 |
| Abstraction performance KPI | Abdalla | Task 3 |
| Dashboard KPI: task card and sessions | Beyza | Card done (PR #74). Dry run and sessions: task 5 |
| Builder filters and the M9 frontend handoff | Beyza | Filters done (PR #76). Handoff (PR #79): task 4 |
| Excel export, then its button | Abdalla, Beyza | Waits. First to come back |
| PDF export, then its button | Abdalla, Beyza | Waits |
| CDC → SCD, with rows deleted at the source | Abdalla | Waits |
| Schema versioning, column-added drift, BI query timing | Abdalla | Waits |
| MySQL and MSSQL source column reading | Abdalla | Waits |
| Live-CDC workflow and the required frontend check | Abdalla | Waits |
| Module READMEs and `.mailmap` (PR #70), then the clean-machine check | Omer | Task 7. The Excel part of the check waits with the export |
| Restart verification record, then the M8 checklist entry | Abdalla | Task 4 |
| Second-person check of the KPI records | Mert | Task 6 |
| Three named pilot candidates | Abdalla | Part B, item 7 |
| M9 checklist, these notes, merge into `main`, M9 report | Abdalla | Task 4 |
| Snowflake schemas; long-idle CDC latency check | Abdalla | Waits, as stretch |

---

## Part B — Decisions

All decisions below were made on 29 December 2026, unless another date is given.

### 1. Scope

**The goal.** By 2 February, SUBOP shows one complete story with demo data: a pipeline moves
data, the data gets a quality score, it feeds a dashboard, and any chart on that dashboard can
be traced back to its source. Loading the warehouse still runs from the command line in M10.

**In M10:** the four open KPI results, the close of M9, saved pipelines, quality rules with a
score and alerts, lineage, the catalog, and the anomaly prototype.

**Waits.** None of these is one of the 19 final criteria.

| Item | When it comes back |
|---|---|
| Excel export, then its button | First, if there is time in M10 |
| Schema versioning and column-added drift | Decided at the M11 kickoff. Goal G5 names versioning, so it goes first |
| CDC → SCD, with rows deleted at the source | Decided at the M11 kickoff |
| MySQL and MSSQL source column reading | Decided at the M11 kickoff |
| Live-CDC workflow and the required frontend check | Decided at the M11 kickoff |
| BI query timing | With the 5-million-row load test in M11 |
| PDF export, then its button; snowflake schemas; long-idle CDC latency check | Only if time is left after M11 |
| Profiling beyond the quality score | Stretch |
| Chart check in the dark theme | M10 or later (decided 11 December) |

Two product gaps go to M11, beside login and roles: pipelines that run on a schedule, and a
warehouse load that starts from the interface.

### 2. Tasks, Owners and Dates

Carried tasks keep their M9 IDs. The weekly plans give the new tasks their M10 IDs.

**Finish M9 first**

| No. | Task | Owner | Due | Done when |
|---|---|---|---|---|
| 1 | ETL speed KPI (M9W32T5) | Abdalla | Wed 30 December | Batch writes are merged, and two runs before and two runs after the fix are recorded |
| 2 | Warehouse KPI re-run (M9W33T2) | Abdalla | Thu 31 December | PR #73 is merged before the run, and both halves are timed. Backup day: Monday 4 January |
| 3 | Abstraction performance KPI (M9W33T1) | Abdalla | Tue 5 January | Three ratios are recorded, each against 0.85 |
| 4 | M9 close (M9W33T5, M9W33T6) | Abdalla | Fri 8 January | PR #79 is merged; the restart record, the M9 checklist and these notes are committed; `main` is updated; the M9 report is sent |
| 5 | Dashboard creation KPI (M9W33T7, M9W33T9) | Beyza | Fri 15 January | Dry run by 8 January, then three people from outside the team who know no SQL. Every time is recorded unrounded |

**Small tasks.** No other task waits for these.

| No. | Task | Owner | Due | If it is late |
|---|---|---|---|---|
| 6 | Test user in the dry run by 8 January, then a check of the numbers in the KPI records (M9W33T13) | Mert | Fri 22 January | Another team member does the dry run. The records say that no second person checked them |
| 7 | Text fixes in PR #70, then the clean-machine check of the query and dashboards APIs (M9W32T8, M9W33T11) | Omer | Fri 22 January | Beyza makes the text fixes. The M10 checklist says that the clean-machine check was not done |

**Then build M10**

| No. | Task | Owner | Due | Done when |
|---|---|---|---|---|
| 8 | API contract for quality, lineage and catalog | Abdalla | Fri 8 January | One document is committed in `docs/planning/` |
| 9 | Saved pipelines and runs | Abdalla | Thu 14 January | Pipelines, runs and lineage survive a restart, and one call runs a saved pipeline again |
| 10 | Catalog search API | Abdalla | Mon 18 January | A search finds any warehouse table or column by name |
| 11 | Quality rules, score and alerts | Abdalla | Thu 21 January | Every run gets a score, and bad rows are counted and set aside |
| 12 | Catalog page | Beyza | Tue 19 January | Search works in Turkish and English |
| 13 | Lineage API | Abdalla | Tue 26 January | One call returns the path from a chart to its source table, with the pipeline steps between them |
| 14 | Quality page | Beyza | Mon 25 January | It shows the score, the broken rules and the alerts. The Overview page shows the real score |
| 15 | Lineage page | Beyza | Fri 29 January | It draws the path, and a click shows the details of a step |
| 16 | Anomaly prototype | Abdalla | Fri 29 January | It finds unusual rows planted in test data, and the hit rate is recorded |
| 17 | M10 close | Abdalla, Beyza | Tue 2 February | Checklist, frontend handoff, merge into `main` and report |

### 3. Technical Decisions

| Topic | Decision |
|---|---|
| Lineage backend | **Abdalla builds the API, Beyza builds the page.** The M9 kickoff left this open. |
| Contract first | One API contract for quality, lineage and catalog comes before the code. The pages are built from it. |
| Saved pipelines | Pipelines, runs and lineage move from memory to PostgreSQL. |
| Lineage entries | One entry per column with a count, not one entry per value. |
| Quality rules | Null, duplicate, format and range rules sit in the pipeline JSON. Alerts are shown on the Quality page. |
| Anomaly prototype | It may add **scikit-learn** as a new dependency. |
| Lineage page | It uses **ECharts**, which is already installed, instead of D3.js or vis-network. |
| Data | **Demo data only** until M11 security is done. |

### 4. KPI Rules

- **ETL speed after quality checks.** The checks run inside the timed part of a pipeline, so
  the 1-million-row test runs once more after task 11. Its result is recorded beside the
  others.
- **Dashboard creation.** Beyza writes down the start and end time of each session. The rest
  of the protocol of 2 December is unchanged. If a session misses 15:00, the KPI is recorded
  as not met, and the card is not made easier.
- **Every KPI** is recorded unrounded in `m9_kpi_validation.md`, met or not met.

### 5. Checkpoint and Cut Order

**Checkpoint: Friday 15 January.** If saved pipelines (task 9) are not merged by then, the cut
order starts. Steps, in order:

1. The anomaly prototype moves to M11. Goal G7 stays open until it is done.
2. The lineage page shows the path as a list instead of a drawing.
3. The Quality page shows only the score and the alerts, without the list of broken rules.

**Never cut:** the four KPI results, the M9 report, saved pipelines, the quality score, the
lineage path and the catalog search.

### 6. Owners for M11

- **Audit logs stay with Abdalla.** The M9 kickoff left this for review here.
- **Abdalla and Beyza share the security tests and the load test.**
- The other owners from the M9 kickoff are unchanged.
- M11 has more must-have items than M10. Its cuts are agreed before 2 February.

### 7. Pilot and Goal Gaps

- **Pilot: no organisation is named yet.** Candidates are chosen by the M11 kickoff on
  3 February, because the written agreements are due before 24 March. The first written
  agreement, planned for 2 February, will be late. Only the number of candidates is recorded
  here, never a name.
- **Goals G2 and G3:** the mixed route of 2 December is unchanged. Incremental loading is
  built in M11, and the M9 report asks Emrah to accept CDC as the streaming source.

### 8. Team and Process

- Every task reaches `develop` through a pull request with one reviewer, as in M9.
- Abdalla writes the M9 and M10 checklists.
- The M9 report and the M10 report are sent by email and not committed.
- `SUBOP_Milestone_10.docx` matches these notes. It is kept in the project documents, not in
  the repository.
- A later decision is added here with its own date.
