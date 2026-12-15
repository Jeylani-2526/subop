import { useEffect, useState } from "react";
import AppShell from "./components/AppShell";
import KPISummaryCard from "./components/KPISummaryCard";
import { getKPISummary, KPISummary } from "./api/pipelinesClient";
import { useT } from "./src/i18n/LanguageProvider";

export default function HomePage() {
  const { t } = useT();
  const [kpi, setKpi] = useState<KPISummary | null>(null);

  useEffect(() => {
    getKPISummary()
      .then(setKpi)
      .catch(() => {});
  }, []);

  // Time since the last finished run, from the API timestamp. A timestamp
  // without a time zone is read as UTC. Missing or unreadable -> null (a dash).
  function timeSince(iso: string | null | undefined): string | null {
    if (!iso) return null;
    const hasZone = /[zZ]$|[+-]\d\d:?\d\d$/.test(iso);
    const ms = Date.parse(hasZone ? iso : `${iso}Z`);
    if (Number.isNaN(ms)) return null;
    const secs = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    if (secs < 60) return t("kpi_ago_seconds").replace("{n}", String(secs));
    const mins = Math.floor(secs / 60);
    if (mins < 60) return t("kpi_ago_minutes").replace("{n}", String(mins));
    const hours = Math.floor(mins / 60);
    if (hours < 24) return t("kpi_ago_hours").replace("{n}", String(hours));
    return t("kpi_ago_days").replace("{n}", String(Math.floor(hours / 24)));
  }

  // Active Pipelines: how many were created today; the arrow follows the value.
  const createdToday = kpi?.pipelines_created_today;
  const createdTrend: "up" | "neutral" =
    createdToday != null && createdToday > 0 ? "up" : "neutral";
  const createdText =
    createdToday != null
      ? t("kpi_created_today").replace("{n}", String(createdToday))
      : "—";

  // Records Processed Today: time since the last finished run.
  const since = timeSince(kpi?.last_run_finished_at);
  const sinceText = since != null ? t("kpi_last_run").replace("{t}", since) : "—";

  return (
    <AppShell pageTitle={t("nav_overview")} userRole="admin">
      <div
        className="subop-kpi-grid"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(5, 1fr)",
          gap: "20px",
          padding: "24px",
          alignItems: "start",
        }}
      >
        <KPISummaryCard
          label={t("kpi_active_pipelines")}
          value={kpi?.pipeline_count ?? "—"}
          trend={createdTrend}
          trendValue={createdText}
          status="healthy"
        />
        <KPISummaryCard
          label={t("kpi_data_quality")}
          value={
            kpi?.average_quality_score != null
              ? `${(kpi.average_quality_score * 100).toFixed(0)}`
              : "—"
          }
          unit="%"
          trend="neutral"
          trendValue={
            kpi?.average_quality_score == null ? t("kpi_data_quality_null") : "—"
          }
          status={kpi?.average_quality_score == null ? "warning" : "healthy"}
        />
        <KPISummaryCard
          label={t("kpi_records_today")}
          value={
            kpi ? `${(kpi.rows_processed_today / 1_000_000).toFixed(1)}M` : "—"
          }
          trend="neutral"
          trendValue={sinceText}
          status="healthy"
        />
        <KPISummaryCard
          label={t("kpi_cdc_latency")}
          value={kpi?.cdc_latency_ms ?? "—"}
          unit={t("kpi_cdc_latency_unit")}
          trend="down"
          trendValue={t("kpi_cdc_latency_target")}
          status={
            kpi?.cdc_latency_ms == null
              ? "warning"
              : kpi.cdc_latency_ms < 30_000
                ? "healthy"
                : "critical"
          }
        />
        <KPISummaryCard
          label={t("kpi_connectors")}
          value={kpi?.connector_count ?? "—"}
          trend="neutral"
          trendValue={t("kpi_connectors_trend")}
          status="healthy"
        />
      </div>
    </AppShell>
  );
}
