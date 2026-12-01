// services/bi-dashboard/frontend/components/charts/chartTypes.ts
// T3 kontrat shape'i — W31'de biTypes.ts'ten import edilecek

export interface QueryColumn {
  name: string;
  canonical_type: string; // "text" | "integer" | "numeric" | "boolean" | "timestamp"
  role: string;           // "dimension" | "measure" | "date"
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
