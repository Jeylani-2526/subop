// services/bi-dashboard/frontend/components/charts/chartUtils.ts

import type { QueryResult } from "./chartTypes";

// index.css'ten CSS token okuma
export function cssVar(name: string): string {
  return getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
}

// SUBOP renk paleti — index.css token'larından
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

// QueryResult'tan ilk dimension/date ve ilk measure kolonunu bul
export function extractDimMeasure(result: QueryResult): {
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

  const labels = result.rows.map((r) => String(r[dimKey] ?? ""));
  const values = result.rows.map((r) => Number(r[measureKey] ?? 0));

  return { dimKey, measureKey, labels, values };
}

// Sayı formatı — aktif dile göre
export function makeFormatter(language: "tr" | "en") {
  return new Intl.NumberFormat(language === "tr" ? "tr-TR" : "en-US");
}
