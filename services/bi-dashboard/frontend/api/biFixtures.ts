// services/bi-dashboard/frontend/api/biFixtures.ts

import type { QueryResult, BiQuery, BiApiError } from "./biTypes";

// 6.1 — Şehre göre toplam tutar
export const QUERY_AMOUNT_BY_CITY: BiQuery = {
  schema: "demo_orders_star",
  measures: [{ column: "fact_orders.amount", agg: "sum" }],
  dimensions: ["dim_customer.city"],
};

export const RESULT_AMOUNT_BY_CITY: QueryResult = {
  columns: [
    { name: "dim_customer.city", canonical_type: "VARCHAR", role: "dimension" },
    {
      name: "sum(fact_orders.amount)",
      canonical_type: "DECIMAL",
      role: "measure",
    },
  ],
  rows: [
    { "dim_customer.city": "Ankara", "sum(fact_orders.amount)": 82.5 },
    { "dim_customer.city": "Istanbul", "sum(fact_orders.amount)": 149.9 },
    { "dim_customer.city": "Izmir", "sum(fact_orders.amount)": 310.0 },
  ],
  row_count: 3,
  truncated: false,
  elapsed_ms: 6.84,
  masking: "not_enforced",
};

// 6.2 — Aya göre sipariş sayısı
export const QUERY_ORDERS_BY_MONTH: BiQuery = {
  schema: "demo_orders_star",
  measures: [{ column: "fact_orders.id", agg: "count" }],
  date_grain: "month",
};

export const RESULT_ORDERS_BY_MONTH: QueryResult = {
  columns: [
    { name: "period", canonical_type: "DATE", role: "date" },
    {
      name: "count(fact_orders.id)",
      canonical_type: "BIGINT",
      role: "measure",
    },
  ],
  rows: [
    { period: "2026-10-01", "count(fact_orders.id)": 12 },
    { period: "2026-11-01", "count(fact_orders.id)": 31 },
    { period: "2026-12-01", "count(fact_orders.id)": 4 },
  ],
  row_count: 3,
  truncated: false,
  elapsed_ms: 5.12,
  masking: "not_enforced",
};

// 6.3 — Boş sonuç (Trabzon filtresi)
export const RESULT_EMPTY: QueryResult = {
  columns: [
    { name: "dim_customer.city", canonical_type: "VARCHAR", role: "dimension" },
    {
      name: "sum(fact_orders.amount)",
      canonical_type: "DECIMAL",
      role: "measure",
    },
  ],
  rows: [],
  row_count: 0,
  truncated: false,
  elapsed_ms: 3.07,
  masking: "not_enforced",
};

// 6.4 — 422: bilinmeyen kolon (bi_api_contract.md hata örneği)
export const ERROR_UNKNOWN_COLUMN: { status: number; body: BiApiError } = {
  status: 422,
  body: {
    error_code: "BI_QUERY_INVALID",
    message:
      "dimensions[0]: 'dim_customer.country' is not a column of demo_orders_star",
    connector_type: null,
    retryable: false,
  },
};
