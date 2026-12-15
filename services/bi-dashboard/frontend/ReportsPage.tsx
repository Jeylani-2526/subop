// services/bi-dashboard/frontend/ReportsPage.tsx
// M9W31T12 — saved dashboards: name, data model, number of charts, last updated.

import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import AppShell from "./components/AppShell";
import { useT } from "./src/i18n/LanguageProvider";
import { listDashboards } from "./api/biClient";
import type { DashboardSummary } from "./api/biTypes";

export default function ReportsPage() {
  const { t, language } = useT();
  const navigate = useNavigate();
  const [items, setItems] = useState<DashboardSummary[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    listDashboards()
      .then((list) => {
        setItems(list);
        setStatus("ready");
      })
      .catch(() => setStatus("error"));
  }, []);

  const locale = language === "tr" ? "tr-TR" : "en-US";
  const formatDate = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString(locale);
  };

  const primaryBtn: React.CSSProperties = {
    padding: "8px 16px",
    background: "var(--color-primary)",
    color: "#fff",
    border: "none",
    borderRadius: 6,
    cursor: "pointer",
    fontSize: 14,
  };
  const th: React.CSSProperties = {
    textAlign: "left",
    padding: "10px 12px",
    fontSize: 12,
    fontWeight: 600,
    textTransform: "uppercase",
    letterSpacing: "0.05em",
    color: "var(--color-text-muted)",
    borderBottom: "1px solid var(--color-border)",
  };
  const td: React.CSSProperties = {
    padding: "10px 12px",
    fontSize: 14,
    color: "var(--color-text)",
    borderBottom: "1px solid var(--color-border)",
  };
  const muted: React.CSSProperties = {
    fontSize: 14,
    color: "var(--color-text-muted)",
    margin: 0,
  };

  return (
    <AppShell pageTitle={t("page_title_reports")} userRole="admin">
      <div style={{ padding: 24 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
            marginBottom: 16,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>{t("page_title_reports")}</h2>
          <button style={primaryBtn} onClick={() => navigate("/reports/builder")}>
            {t("bi_reports_new")}
          </button>
        </div>

        {status === "loading" && <p style={muted}>{t("bi_reports_loading")}</p>}
        {status === "error" && (
          <p style={{ ...muted, color: "var(--color-error)" }}>{t("bi_reports_error")}</p>
        )}

        {status === "ready" && items.length === 0 && (
          <div
            style={{
              border: "2px dashed var(--color-border)",
              borderRadius: 8,
              padding: "48px 16px",
              textAlign: "center",
            }}
          >
            <p style={{ ...muted, marginBottom: 16 }}>{t("bi_reports_empty")}</p>
            <button style={primaryBtn} onClick={() => navigate("/reports/builder")}>
              {t("bi_reports_new")}
            </button>
          </div>
        )}

        {status === "ready" && items.length > 0 && (
          <div
            style={{
              background: "var(--color-surface)",
              border: "1px solid var(--color-border)",
              borderRadius: 8,
              overflowX: "auto",
            }}
          >
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={th}>{t("bi_reports_col_name")}</th>
                  <th style={th}>{t("bi_reports_col_schema")}</th>
                  <th style={{ ...th, textAlign: "right" }}>{t("bi_reports_col_charts")}</th>
                  <th style={th}>{t("bi_reports_col_updated")}</th>
                  <th style={th} />
                </tr>
              </thead>
              <tbody>
                {items.map((d) => (
                  <tr key={d.id}>
                    <td style={{ ...td, fontWeight: 500 }}>{d.name}</td>
                    <td style={td}>{d.schema}</td>
                    <td style={{ ...td, textAlign: "right" }}>{d.widget_count}</td>
                    <td style={td}>{formatDate(d.updated_at)}</td>
                    <td style={{ ...td, textAlign: "right" }}>
                      <button
                        style={{ ...primaryBtn, padding: "6px 14px" }}
                        onClick={() => navigate(`/reports/builder/${encodeURIComponent(d.id)}`)}
                      >
                        {t("bi_reports_open")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppShell>
  );
}
