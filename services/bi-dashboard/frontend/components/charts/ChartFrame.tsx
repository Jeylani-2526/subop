// services/bi-dashboard/frontend/components/charts/ChartFrame.tsx
import { ReactNode } from "react";
import { useT } from "../../src/i18n/LanguageProvider";

interface ChartFrameProps {
  title?: string;
  loading?: boolean;
  empty?: boolean;
  error?: string | null;
  children: ReactNode;
}

export default function ChartFrame({
  title,
  loading = false,
  empty = false,
  error = null,
  children,
}: ChartFrameProps) {
  const { t } = useT();

  return (
    <div
      style={{
        background: "var(--color-surface)",
        border: "1px solid var(--color-border)",
        borderRadius: 8,
        padding: "16px",
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      {title && (
        <div
          style={{
            fontSize: 13,
            fontWeight: 600,
            color: "var(--color-text)",
          }}
        >
          {title}
        </div>
      )}

      {loading && (
        <div
          style={{
            minHeight: 180,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "var(--color-text-muted)",
            fontSize: 13,
          }}
        >
          {t("chart_loading")}
        </div>
      )}

      {!loading && error && (
        <div
          style={{
            minHeight: 180,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "var(--color-error)",
            fontSize: 13,
            background: "var(--color-error-bg)",
            borderRadius: 6,
            padding: "12px 16px",
          }}
        >
          {error}
        </div>
      )}

      {!loading && !error && empty && (
        <div
          style={{
            minHeight: 180,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "var(--color-text-muted)",
            fontSize: 13,
          }}
        >
          {t("chart_empty")}
        </div>
      )}

      {!loading && !error && !empty && children}
    </div>
  );
}
