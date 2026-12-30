# SUBOP Frontend — M9 Handoff: Component & Page Status (v1)

**Milestone:** M9, Weeks 30–33 · **Last updated:** 30 December 2026 — Beyza Ülkümen
**Branch:** `docs/m9w33-frontend-handoff` · **Follows:** `component_status_m8_handoff_v1.md`
**Purpose:** the starting point for M10: what is live, what is still a shell, known gaps,
and the state of i18n.

---

## 1. API Clients

| Client | File | Status | Notes |
|---|---|---|---|
| `pipelinesClient` | `api/pipelinesClient.ts` | ✅ Live | `/api/pipelines`; `KPISummary` gained two optional fields, `pipelines_created_today` and `last_run_finished_at` (M9W31T13) |
| `cdcClient` | `api/cdcClient.ts` | ✅ Live | unchanged in M9 |
| `warehouseClient` | `api/warehouseClient.ts` | ✅ Live | unchanged in M9 |
| `biClient` | `api/biClient.ts` | ✅ Live | `/api/bi`: `runQuery` (POST `/bi/query`), `listDashboards`, `createDashboard`, `getDashboard`, `updateDashboard`. Errors are `BiApiError` (`status`, `error_code`, `retryable`). Types are in `api/biTypes.ts`. |

**Not in the client yet:** `exportDashboard` (waits for the export endpoint) and any delete
call (there is no delete endpoint).

---

## 2. Shared Components

Unchanged since M8: `AppShell`, `NavigationSidebar`, `StatusBadge`, `KPISummaryCard`,
`DataTable`, and `PipelineRow` (inline in `HomePage.tsx`). All ✅ Live.

New in M9:

| Component | File | Status | Notes |
|---|---|---|---|
| `ChartFrame` | `components/charts/ChartFrame.tsx` | ✅ Live | titled card around every chart |
| `BarChart`, `LineChart`, `PieChart` | `components/charts/` | ✅ Live | Apache ECharts, partial registration in `echartsSetup.ts`; decision in `planning/chart_library_decision.md` |
| `KpiTile` | `components/charts/KpiTile.tsx` | ✅ Live | one number; no query time shown |
| `TableChart`, `TruncatedNote` | `components/charts/` | ✅ Live | plain-word column headers; "first N rows" note when the API cuts the result |
| `chartTypes.ts`, `chartUtils.ts`, `index.ts` | `components/charts/` | ✅ Live | shared types and helpers |
| `LiveWidget` | `components/builder/LiveWidget.tsx` | ✅ Live | runs one chart's query on the live API and draws it |
| `builderRules.ts` | `components/builder/builderRules.ts` | ✅ Live | which columns the builder offers (contract Section 3), chart-type rules (Section 7), filter rules; pure functions |
| `FilterPanel`, `FilterChips` | `components/builder/FilterPanel.tsx` | ✅ Live | the add-filter dialog and the chips above a chart (M9W32T7) |
| `DataPanel` | `components/builder/DataPanel.tsx` | ✅ Live | the builder's left "Data" panel: model picker, search, collapsible lists of measures and groupings |

---

## 3. Pages

| Page | File | API | Status | Since |
|---|---|---|---|---|
| `HomePage` | `HomePage.tsx` | `pipelinesClient`, `cdcClient` | ✅ Live | M6; trend lines from real values in M9 |
| `PipelinesPage` | `PipelinesPage.tsx` | `pipelinesClient` | ✅ Live | M6 |
| `CDCPage` | `CDCPage.tsx` | `cdcClient` | ✅ Live | M7 |
| `WarehousePage` | `WarehousePage.tsx` | `warehouseClient` | ✅ Live | M8 |
| `ReportsPage` | `ReportsPage.tsx` | `biClient` | ✅ Live | M9: dashboards list, open, new |
| `DashboardBuilderPage` | `DashboardBuilderPage.tsx` | `biClient`, `warehouseClient` | ✅ Live | M9: routes `/reports/builder` and `/reports/builder/:id`, loaded on demand |
| `QualityPage` | `QualityPage.tsx` | — | 🔲 Shell | — |
| `LineagePage` | `LineagePage.tsx` | — | 🔲 Shell | — |
| `CatalogPage` | `CatalogPage.tsx` | — | 🔲 Shell | — |
| `AdminPage` | `AdminPage.tsx` | — | 🔲 Shell | — |
| `UsersPage` | `UsersPage.tsx` | — | 🔲 Shell | — |

Shell pages show the `shell_coming_soon` key. No page is fixture-backed any more.

---

## 4. Dashboard Builder

### Features
- Pick a data model; the builder offers only the columns contract Section 3 allows, in plain
  words ("Total of amount", "by city").
- Chart types: bar, line, pie, single number (KPI tile) and table. Bar, line and pie need
  exactly one breakdown, a dimension or a date grain.
- Date grain: daily, monthly, yearly (only when the data model has one date dimension).
- Filters (Section 5), up to 20 per chart; up to 20 charts per dashboard.
- Save, list and reopen: a new dashboard is created with POST and then lives at
  `/reports/builder/:id`; later saves use PUT.
- Data panel (left): the model picker, a search box (shown when the lists are long), the
  measures ("Gösterilebilecekler") and the groupings ("Gruplanabilecekler") as collapsible
  lists, groupings under their table heading. A click on a measure adds a chart; a click on
  a grouping applies it to the selected chart. The panel marks what the selected chart
  already uses and says why grouping is unavailable (no chart selected, or a single-number
  chart).
- Layout: three panels (data, charts, settings) on one screen height, each scrolling inside
  itself; stacked below 900 px, where the two data lists start closed; view-only at 767 px
  and below.
- Every chart handles loading, empty, error and timeout states.

### Not in the builder
No drag-and-drop layout, no drill-down (dropped on 1 December), no dashboard delete.

---

## 5. Filters (M9W32T7)

- "Add filter" opens a dialog with its own scroll, so the buttons stay in view on any screen
  height. It has three steps: what to filter (a column), the condition in plain words (is,
  is one of, between, at least, at most), and the value. Esc or a click outside closes it.
- Text values are listed from POST `/bi/query` grouped by that column; no new endpoint. If
  the API cuts the list, a note tells the user so. Dates use date inputs with quick ranges (this year, last year, last 30 and 90 days);
  numbers use number inputs.
- A new filter is checked against the API first. A 422 shows one plain line in the form and
  the filter is not added.
- Active filters appear as chips above the chart and are removed with one click. They are
  stored in the chart's `query.filters`, so save and reopen keep them.
- Rules: all filters must match (AND, no OR). A timestamp column has no "is" condition;
  its bounds are read as whole days. A filter cannot be edited, only removed and added again.

---

## 6. Overview Trend Lines (M9W31T13)

- Active Pipelines shows how many pipelines were created today; Records Processed Today shows
  the time since the last finished run.
- The arrow follows the value; a missing value shows a dash, never a guess. Data Quality keeps
  "Not available yet" until M10.
- These numbers restart when `subop-api` restarts, because run history is in memory.

---

## 7. i18n Audit

**Method:** the same as M8. Each key is searched in the `.ts`/`.tsx` sources, excluding
`src/i18n/`. Eleven keys are only reached through a template literal (`bi_chart_*`,
`bi_grain_*`, and `bi_filter_op_eq`, `_in`, `_between`), which a plain search cannot see, so
the audit also checks those prefixes.

**Result (30 December 2026):** 233 keys; `tr.ts` and `en.ts` hold the same set; no unused
keys. M8 closed at 128 keys. M9 added 105: builder and charts, dashboards list, trend lines,
33 for filters, and 4 for the data panel.

---

## 8. Cleanup

`api/biFixtures.ts` is removed. It was written for the builder shell and has had no importer
since the builder went live (found with `git grep biFixtures`).

---

## 9. Known Gaps (for M10)

- **Export buttons:** no Excel download button yet; it waits for the export endpoint
  (`GET /api/bi/dashboards/{id}/export`). When it lands: `exportDashboard(id, "xlsx")` in
  `biClient.ts`, a button on each `ReportsPage` row and in the builder. No PDF button; PDF is
  an M10 item.
- **No dashboard delete** in the interface (no endpoint). Dashboards are deleted from
  `bi_meta.dashboards` in the database.
- **Charts were checked in the light theme only** (11 December). The dark theme is untested.
- **Narrow screens** (stacked below 900 px, view-only at 767 px and below) were checked in
  Chrome on the real page with a sample data model at 1366, 800 and 700 px, not against the
  live API.
- **Failure states were not checked in a browser:** a 404 on reopen, a failed save and a
  query timeout.
- **Overview trend values reset** when `subop-api` restarts (Section 6).
- **Bundle:** the builder is loaded on demand, 618.90 kB (210.32 kB gzip); the main bundle is
  258.37 kB (77.48 kB gzip).
- **Lint:** 0 errors, 2 warnings (`PipelinesPage.tsx` line 119, exhaustive-deps;
  `LanguageProvider.tsx` line 53, react-refresh).
- **Dashboard creation KPI (under 15 minutes):** the session record belongs in
  `docs/planning/m9_kpi_validation.md`, Section 4. This handoff does not state a result.

---

## 10. M10 Starting Point

M10 is **Data Quality, Profiling, Lineage & Catalog**. The lineage graph and the catalog
screens are this team's frontend work.

### High priority
- [ ] `LineagePage`: lineage graph
- [ ] `CatalogPage`: catalog screens
- [ ] `QualityPage`: data quality and profiling
- [ ] Link from a `WarehousePage` column to its lineage (carried from M8)

### Medium priority
- [ ] Excel download button, then the PDF button, once the endpoints exist
- [ ] Chart check in the dark theme
- [ ] Browser check of the failure states and of the narrow layouts on the live API (Section 9)

### Low priority, carried from M8 and not touched in M9
- [ ] `KPISummaryCard` sparkline support
- [ ] Configurable CDC latency alert threshold
- [ ] `WarehousePage` schema versioning view
- [ ] Pipeline form as a multi-step wizard
- [ ] Mobile: card view for the `CDCPage` event feed

---

## 11. M9 Summary

| Week | Delivered |
|---|---|
| W30 | Chart library decision (ECharts) and chart components; BI client and types; builder shell on fixtures; ESLint config and `LanguageProvider` fix |
| W31 | Builder on the live API; `TableChart` and partial ECharts imports; save, list and reopen; Overview trend lines; i18n parity |
| W32 | Plain table headers and the 767 px view-only fix; filters in the builder and their review fixes (dialog, cut-list note); a redesigned data panel; dashboard KPI task card |
| W33 | This handoff; i18n audit; the Excel button, the dry run and the KPI sessions are tracked in the weekly plan |