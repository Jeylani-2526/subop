// services/bi-dashboard/frontend/components/charts/chartUtils.ts

import type { QueryResult } from "./chartTypes";

// Read a CSS token from index.css
export function cssVar(name: string): string {
  return getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
}

// SUBOP color palette, from index.css tokens
export function chartColors(): string[] {
  return [
    cssVar("--color-primary") || "#1b3a6b",
    cssVar("--color-secondary") || "#2e75b6",
    cssVar("--color-success") || "#2e7d32",
    cssVar("--color-warning") || "#e65100",
    cssVar("--color-danger") || "#c62828",
    cssVar("--color-neutral-400") || "#9ca3af",
  ];
}

// First dimension/date column and first measure column of a QueryResult.
// A null dimension value is shown with unknownLabel (contract Section 10).
export function extractDimMeasure(
  result: QueryResult,
  unknownLabel = "",
): {
  dimKey: string;
  measureKey: string;
  labels: string[];
  values: number[];
} {
  const dimCol = result.columns.find(
    (c) => c.role === "dimension" || c.role === "date",
  );
  const measureCol = result.columns.find((c) => c.role === "measure");

  const dimKey = dimCol?.name ?? result.columns[0]?.name ?? "";
  const measureKey = measureCol?.name ?? result.columns[1]?.name ?? "";

  const labels = result.rows.map((r) => {
    const v = r[dimKey];
    return v === null || v === undefined ? unknownLabel : String(v);
  });
  const values = result.rows.map((r) => Number(r[measureKey] ?? 0));

  return { dimKey, measureKey, labels, values };
}

// Number format by active language
export function makeFormatter(language: "tr" | "en") {
  return new Intl.NumberFormat(language === "tr" ? "tr-TR" : "en-US");
}
