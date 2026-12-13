# BI API Contract

**Task:** M9W30T3 · **Owner:** Abdalla · **For:** Beyza (M9W30T8 client, types and fixtures;
M9W30T9 builder shell)
**Status:** Contract, written before the code. `POST /bi/query` is built in M9W30T4 (by
Sunday 6 December); the dashboards endpoints in M9W31T4 (11 December); export in Week 32 ·
**Date:** 2 December 2026, Section 7 completed 11 December

The endpoints behind the dashboard builder. They are served by `subop-api` on the same
base URL as the pipeline, CDC and warehouse routes, so `biClient.ts` follows
`pipelinesClient.ts`'s `BASE_URL` convention, as `warehouseClient.ts` does:

```
VITE_API_BASE_URL ?? "http://localhost:8000/api"
```

The Pydantic models in `services/bi/models.py` hold the same shapes as this document,
with tests in `tests/test_bi_models.py`. If the two ever disagree, that is a bug in one
of them.

## 1. Endpoints

| Function in `biClient.ts` | Endpoint | Built |
|---|---|---|
| `runQuery(query)` | `POST /bi/query` | Week 30 (M9W30T4) |
| `listDashboards()` | `GET /bi/dashboards` | Week 31 (M9W31T4) |
| `createDashboard(dashboard)` | `POST /bi/dashboards` | Week 31 (M9W31T4) |
| `getDashboard(id)` | `GET /bi/dashboards/{id}` | Week 31 (M9W31T4) |
| `updateDashboard(id, dashboard)` | `PUT /bi/dashboards/{id}` | Week 31 (M9W31T4) |
| `exportDashboard(id, format)` | `GET /bi/dashboards/{id}/export?format=pdf\|xlsx` | Week 32; its response is fixed in a Week 32 contract |

**Not added:** `DELETE /bi/dashboards/{id}` (not in Architecture Section 6 or the M9
charter); drill-down (dropped on 1 December); any field that carries SQL text. The query
model is structured only: the browser never sends SQL.

## 2. Types (`biTypes.ts`)

`CanonicalType` is the warehouse contract's own type. Import it from `warehouseTypes.ts`
rather than defining a second copy.

```ts
import type { CanonicalType } from "./warehouseTypes";

export type Aggregate = "sum" | "count" | "avg" | "min" | "max";
export type DateGrain = "day" | "month" | "year";
export type FilterOp = "eq" | "in" | "between" | "gte" | "lte";
export type Scalar = string | number | boolean;

export interface BiMeasure {
  column: string;                  // table-qualified: "fact_orders.amount"
  agg: Aggregate;
}

export interface BiFilter {
  column: string;                  // table-qualified: "dim_customer.city"
  op: FilterOp;
  value: Scalar | Scalar[];        // eq, gte, lte: one value; in: 1–1000 values; between: [low, high]
}

export interface BiSort {
  column: string;                  // a result column name (Section 5)
  direction?: "asc" | "desc";      // default "asc"
}

export interface BiQuery {
  schema: string;                  // schema_id from GET /warehouse/schemas
  measures: BiMeasure[];           // 1–10
  dimensions?: string[];           // 0–5, table-qualified
  date_grain?: DateGrain | null;
  filters?: BiFilter[];            // 0–20; a row must match all of them
  sort?: BiSort[];
  limit?: number;                  // default 1000, at most 10000
}

export type QueryColumnRole = "dimension" | "measure" | "date";

export interface QueryColumn {
  name: string;
  canonical_type: CanonicalType;
  role: QueryColumnRole;
}

export type QueryRow = Record<string, string | number | boolean | null>;

export interface QueryResult {
  columns: QueryColumn[];
  rows: QueryRow[];
  row_count: number;
  truncated: boolean;
  elapsed_ms: number;
  masking: "not_enforced" | "enforced";   // always "not_enforced" until M11
}

export type ChartType = "bar" | "line" | "pie" | "kpi" | "table";

export interface WidgetLayout {
  x: number;                       // 12-column grid: x 0–11, w 1–12, x + w <= 12
  y: number;                       // rows: y >= 0, h >= 1
  w: number;
  h: number;
}

export interface Widget {
  id: string;                      // chosen by the builder, unique in the dashboard
  title: string;
  chart_type: ChartType;
  query: BiQuery;                  // query.schema equals the dashboard's schema
  layout: WidgetLayout;
}

export interface DashboardInput {
  name: string;
  schema: string;
  description?: string | null;
  widgets: Widget[];               // 0–20
}

export interface Dashboard extends DashboardInput {
  id: string;                      // UUID, assigned by the server
  created_at: string;              // ISO 8601
  updated_at: string;
}

export interface DashboardSummary {
  id: string;
  name: string;
  schema: string;
  widget_count: number;
  updated_at: string;
}
```

**For `chartTypes.ts` (M9W30T7):** the `role` values and the `masking` values guessed there
are kept. `canonical_type` uses the warehouse's upper-case `CanonicalType` (`"DECIMAL"`,
`"VARCHAR"`, …), not lower-case names.

## 3. Which Warehouse Columns a Query May Use

The builder's data panel lists these from the live `GET /warehouse/schemas` response
(each column's `role`, warehouse contract Section 2). No new endpoint is needed.

| Warehouse column role | As a measure | As a dimension | In a filter |
|---|---|---|---|
| `measure` (fact) | `sum`, `count`, `avg`, `min`, `max` | No | Yes |
| `business_key` of the fact | `count` only ("Number of orders") | Yes | Yes |
| `attribute`, `tracked_attribute`, `business_key` (any other table) | No | Yes | Yes |
| `attribute` of the fact (e.g. `status`) | No | Yes | Yes |
| `date_part` (derived date dimension) | No | Yes | Yes |
| `surrogate_key`, `foreign_key`, `dimension_ref`, `scd_metadata` | No | No | No |

The last row is how tables join and how SCD keeps history; a business user never picks
them. For `demo_orders_star` this gives:

- **Measures:** `fact_orders.amount` with any aggregate; `count` of `fact_orders.id`.
- **Dimensions and filters:** `fact_orders.id`, `fact_orders.status`, `dim_customer.id`,
  `dim_customer.name`, `dim_customer.city`, and `dim_date.full_date`, `.year`,
  `.quarter`, `.month`, `.day`, `.day_of_week`; filters may also use `fact_orders.amount`.

`dim_customer` is personal data. Until M11 security is Done, the BI layer runs on demo
data only.

## 4. Query Rules

These rules are what M9W30T4 builds. Fixtures can rely on them.

| Rule | Detail |
|---|---|
| Names | Every table and column is checked against the schema's entry in `dw_meta.schema_registry`, including the role rules of Section 3. An unknown schema, table or column is a **422 with its field path**, never a SQL error. |
| Joins | The fact is joined to each dimension the query uses, **fact LEFT JOIN dimension**, on the fact's `foreign_key` = the dimension's `surrogate_key`. Dimensions the query doesn't use are not joined. |
| Missing dimension rows | Because of the LEFT JOIN, a fact row with a NULL key (the M8 loader loads and reports these) still counts. Its dimension values are `null`, so **totals always equal the fact's total** (decided 1 December). |
| Type 2 history | A fact row shows the dimension version it was loaded against (M8 loader decision, 23 November). An order stays under the city its customer had when the order was loaded, not today's city. |
| Date grain | `date_trunc` of the fact column that feeds the schema's derived date dimension (`fact_orders.created_at` in the demo), **in UTC**, as the M8 loader takes dates. It adds the result column `period`. A schema needs exactly one derived date dimension for `date_grain`; otherwise 422 at `date_grain`. |
| Filters | A row must match every filter (AND); there is no OR in M9. `between` includes both ends. **Every value is a bind parameter**, never part of the SQL text. A value must fit the column's canonical type: a number for `INTEGER`, `BIGINT` and `DECIMAL`; `"YYYY-MM-DD"` for `DATE`; ISO 8601 for `TIMESTAMP`; text for `VARCHAR` and `TEXT`; `true`/`false` for `BOOLEAN`. Otherwise 422 at `filters[i].value`. |
| Grouping | The result is grouped by `period` and every dimension; measures are aggregated. |
| Sort | By result column names (Section 5). Default: `period`, then the dimensions, in request order, ascending. Nulls come last. |
| Limit | Default 1000, at most 10 000. `truncated` is `true` when more rows exist than were returned. `row_count` is the number of rows returned. |
| Read-only | The query runs through the Abstraction Layer in a **read-only transaction with a statement timeout** (10 s by default). Past the timeout: 504 `BI_QUERY_TIMEOUT`. |
| Masking | `apply_masking()` returns the rows unchanged and the response says `masking: "not_enforced"`. It is the single point where M11's column masking plugs in (Architecture Section 8). |

## 5. Result Columns

| Kind | `name` | `role` | `canonical_type` |
|---|---|---|---|
| Date grain | `"period"` | `date` | `DATE`; the first day of the period, as `"YYYY-MM-DD"` |
| Dimension | the table-qualified name, e.g. `"dim_customer.city"` | `dimension` | the column's own canonical type |
| Measure | `"<agg>(<column>)"`, e.g. `"sum(fact_orders.amount)"` | `measure` | `count` → `BIGINT`; `sum` and `avg` → `DECIMAL`; `min` and `max` → the column's own type |

- **Order:** `period` first, then dimensions, then measures, each in request order.
- **Rows** are objects keyed by column name. Numbers are JSON numbers, `DATE` values are
  `"YYYY-MM-DD"`, `TIMESTAMP` values are ISO 8601 in UTC, and a missing value is `null`.
- **`elapsed_ms`** is the time spent in the database, in milliseconds, not rounded.

## 6. Examples (Base for `biFixtures.ts`)

Values in 6.1 come from the seed rows in `services/cdc/cdc_replication_setup.sql`.
`elapsed_ms` and the values in 6.2 are illustrative.

### 6.1 Total of amount by city

```json
POST /api/bi/query
{
  "schema": "demo_orders_star",
  "measures": [{ "column": "fact_orders.amount", "agg": "sum" }],
  "dimensions": ["dim_customer.city"]
}
```

```json
200
{
  "columns": [
    { "name": "dim_customer.city", "canonical_type": "VARCHAR", "role": "dimension" },
    { "name": "sum(fact_orders.amount)", "canonical_type": "DECIMAL", "role": "measure" }
  ],
  "rows": [
    { "dim_customer.city": "Ankara", "sum(fact_orders.amount)": 82.5 },
    { "dim_customer.city": "Istanbul", "sum(fact_orders.amount)": 149.9 },
    { "dim_customer.city": "Izmir", "sum(fact_orders.amount)": 310.0 }
  ],
  "row_count": 3,
  "truncated": false,
  "elapsed_ms": 6.84,
  "masking": "not_enforced"
}
```

### 6.2 Number of orders by month

```json
POST /api/bi/query
{
  "schema": "demo_orders_star",
  "measures": [{ "column": "fact_orders.id", "agg": "count" }],
  "date_grain": "month"
}
```

```json
200
{
  "columns": [
    { "name": "period", "canonical_type": "DATE", "role": "date" },
    { "name": "count(fact_orders.id)", "canonical_type": "BIGINT", "role": "measure" }
  ],
  "rows": [
    { "period": "2026-10-01", "count(fact_orders.id)": 12 },
    { "period": "2026-11-01", "count(fact_orders.id)": 31 },
    { "period": "2026-12-01", "count(fact_orders.id)": 4 }
  ],
  "row_count": 3,
  "truncated": false,
  "elapsed_ms": 5.12,
  "masking": "not_enforced"
}
```

### 6.3 An empty result

The same query as 6.1 with `"filters": [{ "column": "dim_customer.city", "op": "eq",
"value": "Trabzon" }]`. The columns are still listed:

```json
200
{
  "columns": [
    { "name": "dim_customer.city", "canonical_type": "VARCHAR", "role": "dimension" },
    { "name": "sum(fact_orders.amount)", "canonical_type": "DECIMAL", "role": "measure" }
  ],
  "rows": [],
  "row_count": 0,
  "truncated": false,
  "elapsed_ms": 3.07,
  "masking": "not_enforced"
}
```

A value carrying SQL behaves the same way. `"value": "Ankara' OR '1'='1"` is bound as
text and matched against city names; no city has that name, so the result is empty.

### 6.4 An unknown column

```json
POST /api/bi/query
{
  "schema": "demo_orders_star",
  "measures": [{ "column": "fact_orders.amount", "agg": "sum" }],
  "dimensions": ["dim_customer.country"]
}
```

```json
422
{
  "error_code": "BI_QUERY_INVALID",
  "message": "dimensions[0]: 'dim_customer.country' is not a column of demo_orders_star",
  "connector_type": null,
  "retryable": false
}
```

## 7. Dashboards (Built in Week 31)

The shapes are fixed now, so the builder's save and reopen can be designed against them.

| Rule | Detail |
|---|---|
| Widget query | A full `BiQuery`. Its `schema` must equal the dashboard's `schema`, so the builder can send `widget.query` to `POST /bi/query` unchanged. |
| Chart types | `kpi`: one measure, no dimension and no date grain. `bar`, `line`, `pie`: one measure and exactly one dimension or date grain. `table`: any valid query. |
| Layout | A 12-column grid (decided 1 December): `x` 0–11, `w` 1–12, `x + w ≤ 12`; `y ≥ 0` and `h ≥ 1`, in rows. The API doesn't check overlaps; the builder places widgets. Below 900 px the builder card-stacks and ignores `x`. |
| Widget id | Chosen by the builder: letters, digits, `_` and `-`, up to 40 characters, unique within the dashboard. |
| Sizes | Up to 20 widgets; the name and each title 1–100 characters; the description up to 500. |
| Saving | `POST` and `PUT` check every widget query against the registry as `POST /bi/query` does, without running it. A saved dashboard never holds a query that can't run. The dashboard's `schema` must be in the registry even when it has no widgets. |
| Order of checks | Shape (field paths as in Section 9), then the registry (paths start `widgets[i].query.`), then the id. A `PUT` to an unknown id answers 404 once the body is valid. A rejected save changes nothing. |
| Storage | `bi_meta.dashboards`, created on first use: `id`, `name`, `schema_id`, `config` (the validated body, JSONB), `created_at`, `updated_at`. The schema name is `BI_DASHBOARD_SCHEMA` (default `bi_meta`). |
| `id` | A UUID string, assigned by the server. An id that is not a UUID is a 404, like any unknown id. |
| Times | `created_at` and `updated_at` are ISO 8601 in UTC. `PUT` keeps `created_at` and moves `updated_at`. |
| Two saves at once | The last `PUT` wins; there is no conflict check in M9. |

| Endpoint | Success | Errors |
|---|---|---|
| `GET /bi/dashboards` | 200 `DashboardSummary[]`, most recently updated first; `[]` when none | 503 |
| `POST /bi/dashboards` | 201 `Dashboard` | 422 `BI_DASHBOARD_INVALID`, 503 |
| `GET /bi/dashboards/{id}` | 200 `Dashboard` | 404 `BI_DASHBOARD_NOT_FOUND`, 503 |
| `PUT /bi/dashboards/{id}` | 200 `Dashboard`; the whole dashboard is replaced | 404, 422, 503 |

Example body for `POST /bi/dashboards`:

```json
{
  "name": "Orders overview",
  "schema": "demo_orders_star",
  "description": null,
  "widgets": [
    {
      "id": "w1",
      "title": "Total amount by city",
      "chart_type": "bar",
      "query": {
        "schema": "demo_orders_star",
        "measures": [{ "column": "fact_orders.amount", "agg": "sum" }],
        "dimensions": ["dim_customer.city"]
      },
      "layout": { "x": 0, "y": 0, "w": 6, "h": 4 }
    },
    {
      "id": "w2",
      "title": "Orders by month",
      "chart_type": "line",
      "query": {
        "schema": "demo_orders_star",
        "measures": [{ "column": "fact_orders.id", "agg": "count" }],
        "date_grain": "month"
      },
      "layout": { "x": 6, "y": 0, "w": 6, "h": 4 }
    }
  ]
}
```

## 8. Export (Week 32)

`GET /bi/dashboards/{id}/export?format=pdf|xlsx` is listed so the endpoint set is
complete. Its response, and how the PDF gets chart images on the server, are fixed in a
Week 32 contract before any code. Excel holds one sheet per widget with its result.

## 9. Errors

Same four-field envelope as the pipeline, CDC and warehouse routes: `error_code`,
`message`, `connector_type` (always `null` here) and `retryable`. A 422 lists **every**
problem in `message`, as `path: reason` pairs joined by `"; "`. Shape problems are
reported first; the cross-field checks run once the shape is valid; the registry checks
run last.

| Status | `error_code` | When | `retryable` |
|---|---|---|---|
| 422 | `BI_QUERY_INVALID` | `POST /bi/query`: the body fails validation, or a name is not in the registry | false |
| 504 | `BI_QUERY_TIMEOUT` | The query ran past the statement timeout | true |
| 500 | `BI_QUERY_FAILED` | The database rejected the query for any other reason | false |
| 422 | `BI_DASHBOARD_INVALID` | `POST`/`PUT /bi/dashboards`: the body fails validation, including a widget query | false |
| 404 | `BI_DASHBOARD_NOT_FOUND` | No dashboard with this id | false |
| 503 | connector `error_code` | The warehouse database is not reachable | as reported |

A shape example (`"agg": "median"`, an unknown field `"sql"`):

```json
422
{
  "error_code": "BI_QUERY_INVALID",
  "message": "measures[0].agg: Input should be 'sum', 'count', 'avg', 'min' or 'max'; sql: Extra inputs are not permitted",
  "connector_type": null,
  "retryable": false
}
```

## 10. What the Builder Should Show

| What the UI shows | Condition |
|---|---|
| Plain phrases, never `SUM(amount)` | `sum` "Total of", `avg` "Average of", `min` "Lowest", `max` "Highest", `count` of the fact's business key "Number of orders". Labels through `tr.ts` and `en.ts` keys. |
| "Unknown" | A dimension value is `null` (Section 4, missing dimension rows). One new key in both languages. |
| "Showing the first N rows" | `truncated` is `true` |
| "This took too long; try a filter or fewer dimensions" | 504 `BI_QUERY_TIMEOUT` |
| One generic error line | Any other error. The builder only offers valid names, so a 422 means a bug, not a user mistake. |

`extractDimMeasure` in `chartUtils.ts` looks for `role === "dimension"`. With a date grain
the grouping column has `role: "date"`. Today it still works, because the fallback takes
the first column and `period` is always first, but it should look for `"date"` too.

## 11. Decisions Recorded

- **Table-qualified names** everywhere, in requests and in result columns, so
  `fact_orders.id` and `dim_customer.id` never clash (decided 1 December).
- **Missing dimension rows are kept** (LEFT JOIN) and shown as "Unknown", so totals
  always match the fact (decided 1 December).
- **`BI_QUERY_TIMEOUT`**, 504, retryable, added beside the two codes the Week 30 plan
  named (decided 1 December). `BI_DASHBOARD_INVALID` and `BI_QUERY_FAILED` are added
  for the same reason: every failure gets a code in the envelope.
- **12-column layout grid** (decided 1 December; Beyza confirms it at the sync).
- **One measure per bar, line and pie widget**, matching the T7 components, which draw
  the first measure. Several series per chart are not in M9.
- **No SQL text, and no unknown fields:** every model rejects fields it doesn't define.
- **Reused, not reinvented:** `CanonicalType` and the error envelope from the warehouse
  contract; the `role` and `masking` values from Beyza's `chartTypes.ts`.
- **Recorded in M9W31T4 (11 December):** a dashboard's schema must exist even with no
  widgets; an id that is not a UUID is a 404; checks run shape → registry → id; the last
  `PUT` wins. The two `/api/kpis` fields for the Overview trend lines are documented in
  `docs/data-layer/etl_engine_api_spec_v1.md` Section 7, not here, because `/api/kpis` is
  not a BI route.
- **Confirmed at the 2 December sync:** the `services/bi/` location, the structured
  query model and `bi_meta.dashboards`.
