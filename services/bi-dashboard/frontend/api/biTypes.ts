// services/bi-dashboard/frontend/api/biTypes.ts

import type { CanonicalType } from "./warehouseTypes";

export type Aggregate = "sum" | "count" | "avg" | "min" | "max";
export type DateGrain = "day" | "month" | "year";
export type FilterOp = "eq" | "in" | "between" | "gte" | "lte";
export type Scalar = string | number | boolean;

export interface BiMeasure {
  column: string;   // table-qualified: "fact_orders.amount"
  agg: Aggregate;
}

export interface BiFilter {
  column: string;   // table-qualified: "dim_customer.city"
  op: FilterOp;
  value: Scalar | Scalar[];
}

export interface BiSort {
  column: string;
  direction?: "asc" | "desc";
}

export interface BiQuery {
  schema: string;
  measures: BiMeasure[];
  dimensions?: string[];
  date_grain?: DateGrain | null;
  filters?: BiFilter[];
  sort?: BiSort[];
  limit?: number;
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
  masking: "not_enforced" | "enforced";
}

export type ChartType = "bar" | "line" | "pie" | "kpi" | "table";

export interface WidgetLayout {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Widget {
  id: string;
  title: string;
  chart_type: ChartType;
  query: BiQuery;
  layout: WidgetLayout;
}

export interface DashboardInput {
  name: string;
  schema: string;
  description?: string | null;
  widgets: Widget[];
}

export interface Dashboard extends DashboardInput {
  id: string;
  created_at: string;
  updated_at: string;
}

export interface DashboardSummary {
  id: string;
  name: string;
  schema: string;
  widget_count: number;
  updated_at: string;
}

export interface BiApiError {
  error_code: string;
  message: string;
  connector_type: null;
  retryable: boolean;
}