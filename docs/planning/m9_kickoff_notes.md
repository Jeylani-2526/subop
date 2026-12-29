# SUBOP — M9 Kickoff Sync

**Sync date:** Wednesday 2 December 2026
**Milestone:** M9 — BI Dashboard & Analytics (1 – 28 December 2026, Weeks 30–33; 28 December a formal close)
**Prepared under:** M9W30T2, against `develop` at `c6fabe6`

---

## Part A — Agenda / Talking Points

**0. Recorded, not re-opened (2 min)**
Decided by Abdalla on 1 December and written into `SUBOP_Milestone_9.docx`. Part B records them; the sync does not discuss them again.

| Topic | Decision |
|---|---|
| Scope | **Option (A), full roadmap scope**: builder, charts, filters and date grain, the BI API with PDF and Excel export, the 15-minute KPI, and every M8 deferral placed in M9. Option (B) becomes the cut order (item 6). |
| Drill-down | **Dropped**, for feasibility with a junior team. Filters and the date grain stay. Module 6 is **BI Dashboard & Analytics**, not OLAP (Week 12 addendum). |
| Team split | Abdalla 40%, Beyza 40%, Omer 20%. Mert keeps one small verification task per week, outside the split. |
| Omer's items | The BI query API (M9W30T4) and both overdue-KPI benchmarks (M9W30T5) move to Abdalla. Omer keeps the CI live-CDC workflow (M9W30T11) and the frontend CI job (M9W30T12). |
| M8 code closure | develop merged into main by PR #55 on 30 November (`ff41c0c`), Lint and Tests green (CI run #343). M8 report sent to Emrah on 30 November. |

**1. M8 closure and the starting point (10 min)**
Walk through `m8_completion_checklist.docx` (M9W30T1): **12 of 14 criteria Done**, 1 Not met, 1 Pending. Don't re-open settled items without new evidence.

| Criterion | Status | What remains |
|---|---|---|
| 6. DW schema automation KPI | **Not met** (generated ≥ 0.327 of manual, against 0.20) | Re-measure on a realistic-width spec agreed before the run: spec W31, run W32. Mert checks the date lines. |
| 14. Closure documents | **Pending** | Part A of these notes. Done once this file is committed. |

- **A slip, not a cut-order step.** The Week 30 plan and the M9 charter say the checklist and Part A moved to Week 30 "as step 1 of M8's cut order". That is not accurate. The cut order only starts if the SCD loader is not green by Friday 27 November, and it was green on 23 November. The checklist is also on M8's never-cut list. **Recommended:** Part B and the final charter record both as a slip of one to two days.
- **Two carried items have no owner or target yet.** Place them here:

  | Item | Recommended placement |
  |---|---|
  | Rows deleted at the source are not handled by the SCD loader (23 November decision) | Abdalla, **Week 33**, with CDC → SCD: both decide how a dimension reacts when a source row disappears. Falls under cut-order step 2 if the trigger fires. |
  | Long-idle CDC latency check (Week 23's 56 s case; the M8 protocol spaced idle changes about 6 s apart) | **Optional.** Abdalla, in Week 31 while the stack is up for the benchmarks. Recorded as an observation in `m8_kpi_validation.md` Section 2.4, not as a KPI result. |

- The other carried items already have an owner and a week in the charter (checklist Section 3). Confirm them as a block.
- **Noted, no change this week:** CI run #343 shows two Node.js 20 deprecation warnings from the GitHub actions in `ci.yml`. Fixing them means editing the required Lint and Tests workflow, which Week 30 leaves untouched.

The starting point for M9, confirmed on `develop` at `c6fabe6` (1 December):

| What | State |
|---|---|
| BI backend | **No code.** `services/bi-dashboard/backend/` holds a README naming Beyza + Omer. See item 3. |
| Chart library | **Apache ECharts 6.1.0 installed** (1 Dec), with `components/charts/`: bar, line, pie, KPI tile and a frame. See item 2. |
| Schema registry | Present: `dw_meta.schema_registry` (M8). The query engine reads names from it. |
| Read-only queries | **Not supported yet.** `AbstractionLayer.execute_query(sql, params)` has no read-only or timeout option. M9W30T4 adds one. |
| Frontend lint | **0 errors** (2 warnings) after Beyza's fix `45b0ad4`; `npm run build` passes. Omer's frontend CI job can start. |
| i18n | `tr.ts` and `en.ts` hold the same 130 keys. |
| CI | Python only (`ci.yml`, `lint.yml`). No `cdc-live.yml`, no frontend job. |
| KPIs in M9 | Dashboard creation under 15 min (due December); DW schema re-run; ETL speed and abstraction performance, both **Overdue**. |

**2. Chart library — confirm or reverse (10 min)**
Beyza's spike (`chart_library_decision.md`, M9W30T6) scored both libraries on the five criteria the builder needs:

| Criterion | Chart.js | ECharts |
|---|---|---|
| Theming from `index.css` tokens | 2 | 3 |
| Turkish number formats | 2 | 3 |
| Image output for PDF | 2 | 3 |
| Bundle size | 3 | 2 |
| TypeScript types | 2 | 3 |
| **Total (of 15)** | **11** | **14** |

- **The choice was made before the sync.** ECharts was installed and the T7 components were built on it on 1 December. The plan had the sync decide first. So the real question is: confirm, or reverse? Reversing costs only `components/charts/`, because pages never import the library directly.
- **Three corrections to the decision document** before it is final:
  1. It says ECharts 5.x; `package.json` installs **6.1.0**.
  2. It says ECharts' Turkish locale formats numbers as `1.234,5` automatically. ECharts locales only translate interface text, such as month names. Numbers are formatted by `Intl.NumberFormat`, which T7 already does, so the code is right and only the reasoning changes.
  3. It says the Week 32 export can call `getDataURL()` on the server. That runs only in the browser, and the backend is Python. The Week 32 export contract decides how PDF gets chart images.
- **A chart type with no component.** The charter's Chart Components output and the contract's `chart_type` both include **table**, but T7 has no table component. **Recommended:** Beyza, Week 31, with the builder's live swap.
- **Recommended:** confirm ECharts; Beyza corrects the document this week.

**3. BI backend location and query model (10 min)**
- **Location. Recommended: a new `services/bi/` package.** `services/bi-dashboard/backend/` can't hold importable Python, because every service is imported as `services.<name>` and a hyphen isn't allowed in that name. The router is mounted at `/api/bi` in `services/etl_engine/api/app.py`, beside the CDC and warehouse routers (the 3 November pattern). The old README is updated to point to `services/bi/` and to name Abdalla as owner.
- **Query model. Recommended: structured JSON queries only.** The browser sends measures with an aggregate, dimension attributes, filters and a date grain, **never SQL text**:
  - Every table and column name is checked against the schema's entry in `dw_meta.schema_registry`. An unknown name is a 422 with its field path, never a SQL error.
  - Every filter value is a bind parameter.
  - Reads are read-only, with a statement timeout.
  - Responses say `masking: "not_enforced"` until M11, reported honestly the way `average_quality_score: null` is.
  - **Demo data only until M11 security is Done.** `dim_customer` is personal data, and masking doesn't exist yet.
- **Contract date:** `bi_api_contract.md` is committed by **Thursday 3 December EOD**; Beyza's T8 waits on it. Her `chartTypes.ts` already guesses two of its values: `role` is `dimension`, `measure` or `date`, and `masking` is `not_enforced` or `enforced`. The contract confirms or changes them.

**4. Dashboard storage (5 min)**
- **Recommended: a `bi_meta.dashboards` table** in the warehouse database, with each dashboard's config validated by Pydantic models. This is the same pattern as the M8 metadata format.
- A dashboard is a name, a schema and a list of widgets (id, title, chart type, query, layout). The shapes are fixed in Thursday's contract; the endpoints are built in Week 31.

**5. Dashboard creation KPI protocol and Week 33 availability (15 min)**
The roadmap KPI: **a user with no SQL knowledge builds a working dashboard in under 15 minutes**, due December (Goal G6). Agree the protocol **before** the builder exists, as M8 did for its two KPIs.

- **Recommended protocol:**
  - At least **two participants** with no SQL knowledge who are **not on the team**.
  - One written task card, the same for every participant.
  - No help once the timer starts.
  - Time runs from opening the builder to a saved dashboard that matches the card.
  - **Met when every participant finishes under 15:00.** Recorded unrounded in `m9_kpi_validation.md`.
  - **Mert takes the start and end date lines.** This is the lesson of the M8 KPI's two missing lines: a run counts only if both lines exist.
- **Schedule:** Beyza recruits the participants in Week 31, a dry run with a team member happens in Week 32, and the session runs early in Week 33.
- **To settle at the sync:** how many participants; in person or remote; and who drafts the task card (recommended: Beyza, reviewed by Abdalla).
- **Week 33 availability (21–27 December):** each person states the days they can work. Week 33 includes 25 December, and closure work starts Wednesday 23 December. The KPI session is booked against what is said here.
- If the run misses 15 minutes, it is recorded as **not met**, with what slowed people down. The task card is not simplified afterwards.

**6. Cut order and its trigger (5 min)**
Option (B) from the scope decision becomes the cut order. **Trigger: Friday 18 December**, if export or snowflake is not green in CI. Steps, in order:
1. Snowflake schemas move to M10 as stretch. Goal G5 says "star **or** snowflake", so G5 doesn't need them.
2. CDC → SCD moves to M10, together with the deleted-source-rows item (item 1).
3. PDF export moves to M10; Excel export stays.

**Never cut:** the query API, the dashboards API, the builder, the charts, the 15-minute KPI, the DW KPI re-run, the checklist, the merge and the report. Confirm the list and the date.

**7. Alignment report items (25 min)**
Four items from the 23 November alignment report, carried by M8W29T5.

**7a. New owners for every M10–M12 criterion, security first.**
In the goal statement, Omer owns, alone or shared, 11 of the 19 final criteria, including all of security, the load test and uptime. Since M8 he works at 20% on tasks nothing depends on, so these owners no longer match the team.

**Recommended rule:** the **owner** answers for the criterion and is Abdalla or Beyza. **Omer** builds bounded, hands-on pieces. **Mert** is the second person who checks the result.

| Criterion (validate by) | Owner on paper | Proposed owner | Hands-on support | Second-person check |
|---|---|---|---|---|
| **RBAC** (Mar 2027) | Omer | Abdalla | Omer: role tests; Beyza: login and role-aware UI | Mert |
| **Column masking** (Mar 2027) | Omer | Abdalla: plugs into `apply_masking()`, the hook M9 builds | Omer: masking rule tests | Mert |
| **Audit logs** (Mar 2027) | Omer | Abdalla | Omer: audit middleware and table, bounded | Mert |
| **Security validation** (Mar 2027) | Omer | Abdalla: writes the test plan | Omer: runs parts | **Mert runs the full test** |
| **KVKK / GDPR documentation** (Mar 2027) | Abdalla | Abdalla | — | Mert, against a checklist |
| **Load test, 5M rows** (Mar 2027) | Omer | Abdalla | **Omer runs it**, building on his W31 timing check and the W30 data generator | Mert |
| **Zero code change, re-validation** (Mar 2027) | Omer | Abdalla | Omer: a full pipeline across engines, including Oracle | Mert |
| **Data quality** (Feb 2027) | Abdalla | Abdalla | — | Mert |
| **Lineage & catalog** (Feb 2027) | Abdalla + Beyza | Abdalla (lineage backend) + Beyza (graph and catalog UI) | — | Mert |
| **Pilot institutions** (May 2027) | Abdalla | Abdalla | All: outreach (7b) | — |
| **System uptime, 99.5%** (May 2027) | Omer | Abdalla | Omer: health check and uptime log (M11) | Mert keeps the record during the pilot |
| **Pilot satisfaction, 4.0 / 5** (May 2027) | Abdalla | **Beyza**: survey design and results, a UX task | — | Mert collects the responses |
| **Final documentation** (May 2027) | All | User guide: Beyza. Deployment guide: Omer. Technical report and pilot report: Abdalla. Performance testing report: Abdalla + Omer | — | Mert, for completeness |

- **Said plainly:** under this table Abdalla is an owner, alone or shared, on 12 of 13 rows. The table matches who can carry critical work, but it repeats the alignment report's Issue 6: one person on the whole critical path. The second-person column is the agreed answer to that, not a reduction of the load. **Decide at the sync whether the load is accepted.**
- Emrah is told the new owners in the M9 report.

**7b. Pilot outreach — 3 named candidates by Monday 28 December.**
The goal needs **2 to 3 real organisations** to finish pilot testing by May 2027 (criteria 16–18). Agreeing data use (KVKK) and access takes months, so outreach starts in M9, not in March.

- **At this sync:** each person brings **one or two organisation ideas**: a name and why it fits.
- **What makes a good candidate:**
  - It keeps business data in PostgreSQL, MySQL or MSSQL.
  - Someone there who doesn't write SQL builds reports, which matches the G6 KPI.
  - It can work with demo or anonymised data. **No real personal data enters SUBOP before M11 security is Done.**
  - A named contact person.
- **Ask Emrah** whether he can introduce organisations from his network.
- **Owner:** Abdalla, who also writes a one-page SUBOP introduction for the first contact by 28 December.

| Step | When |
|---|---|
| Candidate ideas collected | This sync, 2 December |
| **3 named candidates recorded** | **By Monday 28 December** (in the M9 Completion Checklist) |
| First contact with each | M10, January 2027 |
| First agreement in writing | By the end of M10 (2 February) |
| 2 to 3 agreements in writing | Before M12 opens (24 March) |
| Pilot runs | M12 (24 March – 11 May 2027) |

**7c. G2 and G3 gaps — choose a route to take to Emrah.**
Two goals are not met by design, and the final review judges them against the goal statement as written:

- **G2** names **NoSQL** and **streaming** sources. MongoDB was dropped in M6, and streaming exists only inside CDC, not as a pipeline source.
- **G3** names **incremental** and **parallel** processing modes. Only batch mode exists, with no scheduler.

| Route | What it means | Cost | Effect at the final review |
|---|---|---|---|
| **1. Build small versions** | For example, a read-only MongoDB connector; a Kafka topic as a pipeline source; incremental loading by a timestamp column; several tables run in parallel | Adds work to M10–M11, which already carry new modules and deferrals | Goals met as written |
| **2. Amend the goal statement** | Emrah agrees in writing to narrow G2 and G3 to what is built | No build work; needs Emrah's agreement | Goals met as amended; the amendment is on record |
| **3. Mixed** | Build some parts, amend the rest | Partial build work | Depends on the split |

- No route is recommended here; the sync chooses. Whatever is chosen goes to Emrah, in writing, before M10 opens, and anything built gets an owner and a milestone in Part B.

**7d. Must-have and stretch for M10–M12.**
Proposed, for the sync to confirm. Anything a cut order moves out of M9 lands in M10 by name.

| Milestone | Must-have | Stretch |
|---|---|---|
| **M10** — Data Quality, Profiling, Lineage & Catalog (29 Dec – 2 Feb) | Quality rules (null, duplicate, format, range) run on every pipeline and give a score per dataset; anomalies flagged with alerts; source-to-dashboard lineage; catalog search UI; the ML anomaly prototype (a required deliverable); pilot agreements (7b) | Profiling extras beyond the score |
| **M11** — Security, Compliance & Full Integration (3 Feb – 23 Mar) | RBAC; column masking; audit logs; security validation; KVKK/GDPR documents; 5M-row load test; zero-code-change re-validation; MySQL CDC (G4 needs it); nightly retention job | Oracle CDC (a stretch goal in the goal statement) |
| **M12** — Pilot Testing, Documentation & Final Delivery (24 Mar – 11 May) | Pilot with 2–3 organisations; 99.5% uptime; satisfaction survey; final technical report; pilot report; performance testing report; user and deployment guides; final presentation | Demo video (recommended, not required); SCD Types 4–6 |

- **To decide:** anonymisation is named in G9's goal but not in its definition of done. Is it part of masking in M11 (must-have), or stretch?

**8. Team and process (8 min)**
- **Mert's push access:** confirmed live during the sync, for example by Mert pushing a test branch. His Week 30 task (restart and resume verification, M9W30T13) is due Sunday 6 December. If it misses again, the Week 31 plan reassigns it; it is not carried a third time.
- **Omer:** the CI live-CDC PR (M9W30T11) is due Thursday 3 December. The frontend CI job (M9W30T12) can start now, because `npm run lint` reports 0 errors after `45b0ad4`.
- **Pull requests.** Beyza's three M9 commits went straight to `develop`. In M8 almost every change went through a PR (#36–#55); only two did not, Omer's `e0eadad` and Abdalla's contract update `8f117aa`. **Recommended:** from now on every task reaches `develop` through a PR with one reviewer, Abdalla's included. This also gives each critical piece the second pair of eyes the alignment report asked for.
- **A change outside its task.** Commit `45b0ad4` (the ESLint fix) also changed `CDCPage.tsx`. With no latency data, the card now shows the target text instead of "No data yet", and the `cdc_latency_no_data` key is no longer used. Beyza explains the change or reverts it.

**9. Close (5 min)**
- Abdalla captures Part B during the sync and commits it the same day.
- `SUBOP_Milestone_9.docx` is finalised against Part B the same day, in the project documents. Charters are not committed to the repository. It also corrects the cut-order wording from item 1.
- The next fixed date is the BI API contract, Thursday 3 December EOD.
- Advisor reporting: one report at the close of the milestone. The M9 report goes to Emrah by Monday 28 December and includes the new M10–M12 owners and the G2/G3 route.

---

## Part B — Kickoff Notes

**Held:** Wednesday 2 December 2026.
Items 1 to 6 record the sync. Item 7 lists the decisions taken after it, up to 28 December,
under the day each was made. Item 8 lists the work that continues in M10.

### 1. Scope and M8 Closure — Confirmed

- **Scope: option (A), full roadmap scope,** as decided on 1 December. Drill-down stays
  dropped. The team split stays Abdalla 40%, Beyza 40%, Omer 20%, with Mert outside it.
- **M8 closure stands:** 12 of 14 criteria Done. The warehouse schema automation KPI is not
  met and is measured again.
- **A slip, not a cut-order step.** The M8 checklist and Part A of these notes were
  committed on 1 December, one day after M8's close. M8's cut order never started, because
  the SCD loader was green on 23 November. The M9 charter is corrected to say this.
- **Rows deleted at the source** are handled together with CDC → SCD. Owner: Abdalla.
- **The long-idle CDC latency check** stays optional, as an observation and not a KPI result.

### 2. BI Build — Decided

| Topic | Decision |
|---|---|
| Chart library | **Apache ECharts.** The three corrections to `chart_library_decision.md` were merged the same day (PR #58). Beyza adds the table chart. |
| BI backend location | **A new `services/bi/` package**, mounted at `/api/bi` in `services/etl_engine/api/app.py`. |
| Query model | **Structured JSON queries only, never SQL text.** Names are checked against `dw_meta.schema_registry`, values are bind parameters, and reads are read-only with a timeout. Responses say `masking: "not_enforced"` until M11. |
| Dashboard storage | **`bi_meta.dashboards`** in the warehouse database, validated by Pydantic models. |
| Data | **Demo data only** until M11 security is Done. |

### 3. Dashboard Creation KPI Protocol — Decided

- **Three participants** with no SQL knowledge, not on the team, working remotely.
- One written task card, the same for everyone. No help once the timer starts.
- Time runs from opening the builder to a saved dashboard that matches the card.
- **Met when all three finish under 15:00,** recorded unrounded with a start and an end line
  for each. A miss is recorded as not met, and the card is not made easier afterwards.
- Participants appear in the record as P1 to P3, never by name.
- Sessions were planned for 21–22 December. Item 7 records what changed.

### 4. Cut Order — Decided

**Trigger: Friday 18 December,** if export or snowflake is not green in CI. Steps, in order:

1. Snowflake schemas move to M10 as stretch. Goal G5 says "star **or** snowflake".
2. CDC → SCD moves to M10, together with rows deleted at the source.
3. PDF export moves to M10. Excel export stays.

**Never cut:** the query API, the dashboards API, the builder, the charts, the 15-minute KPI,
the warehouse KPI re-run, the checklist, the merge and the report.

### 5. Owners for M10–M12 — Decided

The owner answers for the criterion. Mert is the second person who checks the result.

| Criterion | Owner |
|---|---|
| Data quality | Abdalla |
| Lineage and catalog | Beyza. Who builds the lineage backend: **to be decided at the M10 kickoff** |
| RBAC, column masking, security validation | Abdalla |
| Audit logs | Abdalla. May move to Omer; reviewed at the M10 kickoff |
| KVKK / GDPR documentation | Abdalla |
| Load test (5M rows) and zero-code-change re-validation | Abdalla |
| Pilot institutions and system uptime | Abdalla |
| Pilot satisfaction | Beyza |
| Final documentation | Beyza coordinates |

### 6. Pilot Outreach and Goal Gaps

- **Pilot outreach.** Target: three named candidates by 28 December, owner Abdalla.
  **Named so far: none.** The outreach continues in M10. Names are kept in the project
  documents, and only the number is recorded here.
- **Goals G2 and G3: a mixed route.**

  | Gap | Decision |
  |---|---|
  | Incremental loading (G3) | Built in M11 |
  | Streaming source (G2) | Emrah is asked to accept CDC as the streaming source |
  | NoSQL source (G2) and parallel mode (G3) | Stretch |
  | Anonymisation (G9) | Must-have in M11 |

- The full must-have and stretch list for M10 is agreed at the M10 kickoff.
- The new owners and the G2/G3 route go to Emrah with the M9 report.

### 7. Decisions After the Sync

| Date | Decision |
|---|---|
| **7 Dec** | The live-CDC workflow, the frontend CI job and the query timing check move from Omer to Abdalla. |
| | **ETL speed KPI:** measure a baseline, add batch writes, then measure again under the same protocol. Both results are kept, unrounded. |
| | Reading MySQL and MSSQL source columns moves from Week 31 to Week 32. |
| **11 Dec** | A new warehouse schema version may only add columns. A dropped or retyped column stays a 409. |
| | M9 charts are checked in the light theme only. |
| **18 Dec** | **The cut order starts, all three steps:** snowflake (stretch), CDC → SCD and PDF export move to M10. |
| | Reading MySQL and MSSQL source columns moves to M10. |
| | The dashboard KPI sessions move to 23–24 December. |
| | The second-person checks of the BI layer stay with Omer, as one clean-machine check. |
| **25 Dec** | **Dashboard creation KPI: not met.** The sessions were not held, so there is no time to report. They are the first item in M10. |
| | Schema versioning, column-added drift, the live-CDC workflow with the required frontend check, and BI query timing move to M10. |
| | **Warehouse KPI:** the spec was not agreed with the advisor before the run. Beyza reviews it for fairness instead, and the M9 report says so. Abdalla does both halves, the generated half first. |
| | Abdalla commits the restart verification record, with Mert as its author. |
| | If the remaining work does not fit, Excel export moves first. |
| **28 Dec** | **M9 keeps 28 December as its closing date.** Open work continues in M10 (item 8). |
| | **ETL speed:** two runs before the fix and two after; the slower one counts. |
| | **Abstraction performance:** both sides return rows with column names. All rules are in `overdue_kpi_protocols.md`. |
| | **Warehouse KPI:** four tables of the public Northwind sample, no copy-paste in either half, and Beyza checks the four start and end times. |

### 8. Work That Continues in M10

Not done on 28 December. Nothing here is closed silently.

| Item | Owner | When |
|---|---|---|
| ETL speed KPI: baseline, batch writes, second run | Abdalla | 29–30 December |
| Warehouse KPI re-run, with no second-person review or time check | Abdalla | Thursday 31 December; backup Monday 4 January |
| Abstraction performance KPI | Abdalla | Set in the M10 plan |
| Dashboard KPI: task card and sessions | Beyza | First item in M10 |
| Builder filters and the M9 frontend handoff | Beyza | Set in the M10 plan |
| Excel export, then its button | Abdalla, Beyza | Set in the M10 plan |
| PDF export, then its button | Abdalla, Beyza | Set in the M10 plan |
| CDC → SCD, with rows deleted at the source | Abdalla | Set in the M10 plan |
| Schema versioning, column-added drift, BI query timing | Abdalla | Set in the M10 plan |
| MySQL and MSSQL source column reading | Abdalla | Set in the M10 plan |
| Live-CDC workflow and the required frontend check | Abdalla | Set in the M10 plan |
| Module READMEs and `.mailmap` (PR #70), then the clean-machine check | Omer | Set in the M10 plan |
| Restart verification record, then the M8 checklist entry | Abdalla | Set in the M10 plan |
| Second-person check of the KPI records | To be named | After the runs |
| Three named pilot candidates | Abdalla | Set in the M10 plan |
| M9 checklist, M10 notes Part A, merge into `main`, M9 report | Abdalla | Set in the M10 plan; the merge and the report come last |
| Snowflake schemas; long-idle CDC latency check | Abdalla | Stretch |

Until the first three rows have a result, those KPIs are recorded as **not measured,
overdue**. The warehouse KPI also keeps its M8 result: not met.

### 9. Team and Process

- **Pull requests:** every task reaches `develop` through a PR with one reviewer, Abdalla's
  included.
- **Mert's push access: not confirmed.**
- **Advisor reporting:** one report for M9, sent by email and not committed.
- `SUBOP_Milestone_9.docx` is final against these notes. It is kept in the project
  documents, not in the repository.
