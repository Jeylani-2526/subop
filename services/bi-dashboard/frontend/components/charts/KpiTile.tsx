// services/bi-dashboard/frontend/components/charts/KpiTile.tsx
import { useT } from "../../src/i18n/LanguageProvider";
import { makeFormatter } from "./chartUtils";
import type { QueryResult } from "./chartTypes";

interface KpiTileProps {
  result: QueryResult;
  measureLabel?: string;
}

export default function KpiTile({ result, measureLabel }: KpiTileProps) {
  const { language } = useT();
  const fmt = makeFormatter(language);

  // İlk measure kolonunun ilk değerini göster
  const measureCol = result.columns.find((c) => c.role === "measure");
  const key = measureCol?.name ?? result.columns[0]?.name ?? "";
  const rawValue = result.rows[0]?.[key];
  const value = rawValue != null ? fmt.format(Number(rawValue)) : "—";
  const label = measureLabel ?? key;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 8,
        padding: "20px 24px",
        minHeight: 100,
        justifyContent: "center",
      }}
    >
      <div
        style={{
          fontSize: 13,
          color: "var(--color-text-muted)",
          fontWeight: 500,
        }}
      >
        {label}
      </div>
      <div
        style={{
          fontSize: 32,
          fontWeight: 700,
          color: "var(--color-primary)",
          letterSpacing: "-0.5px",
          lineHeight: 1.1,
        }}
      >
        {value}
      </div>
      {result.row_count > 0 && (
        <div style={{ fontSize: 11, color: "var(--color-text-muted)" }}>
          {result.elapsed_ms} ms
        </div>
      )}
    </div>
  );
}
