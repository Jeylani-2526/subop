// services/bi-dashboard/frontend/components/charts/chartTypes.ts
// T3 kontrat shape'i — W31'de biTypes.ts'ten import edilecek

import type { CanonicalType } from "../../api/warehouseTypes";

// warehouseTypes.ts'teki ColumnRole warehouse'a özel (surrogate_key vs.)
// Chart katmanı için ayrı bir role tipi tanımlanıyor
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
