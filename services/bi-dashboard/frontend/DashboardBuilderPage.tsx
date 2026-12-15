// services/bi-dashboard/frontend/DashboardBuilderPage.tsx
// M9W30T9 — Dashboard builder shell (fixture'dan çizer; W31'de canlı sorguya geçer)

import { useEffect, useState } from "react";
import AppShell from "./components/AppShell";
import { useT } from "./src/i18n/LanguageProvider";
import { getWarehouseSchemas } from "./api/warehouseClient";
import { createDashboard } from "./api/biClient";
import {
  RESULT_AMOUNT_BY_CITY,
  RESULT_ORDERS_BY_MONTH,
} from "./api/biFixtures";
import {
  ChartFrame,
  BarChart,
  LineChart,
  PieChart,
  KpiTile,
} from "./components/charts";
import type { WarehouseSchema } from "./api/warehouseTypes";
import type {
  ChartType,
  DashboardInput,
  DateGrain,
  QueryResult,
  Widget,
  WidgetLayout,
} from "./api/biTypes";

// ─── Tipler ve yardımcılar ────────────────────────────────────────────────────

interface WidgetDraft {
  id: string;
  title: string;
  chart_type: ChartType;
  measure_column: string;
  dimension_column: string;
  date_grain: DateGrain | "";
  layout: WidgetLayout;
}

const CHART_TYPES: ChartType[] = ["bar", "line", "pie", "kpi", "table"];
const DATE_GRAINS: DateGrain[] = ["day", "month", "year"];

function defaultLayout(index: number): WidgetLayout {
  return { x: (index % 2) * 6, y: Math.floor(index / 2) * 4, w: 6, h: 4 };
}

function colName(qualified: string): string {
  return qualified.replace(/^.*\./, "");
}

function draftToWidget(d: WidgetDraft, schema: string): Widget {
  return {
    id: d.id,
    title: d.title,
    chart_type: d.chart_type,
    layout: d.layout,
    query: {
      schema,
      measures: d.measure_column
        ? [{ column: d.measure_column, agg: "sum" }]
        : [],
      dimensions: d.dimension_column ? [d.dimension_column] : [],
      date_grain: d.date_grain || null,
    },
  };
}

// W31'de: POST /api/bi/query — şimdilik grafik tipine göre fixture seçilir
function fixtureFor(chart: ChartType, grain: DateGrain | ""): QueryResult {
  if (chart === "line" || grain) return RESULT_ORDERS_BY_MONTH;
  return RESULT_AMOUNT_BY_CITY;
}

function useViewportWidth(): number {
  const [w, setW] = useState(() => window.innerWidth);
  useEffect(() => {
    const onResize = () => setW(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return w;
}

function ResultTable({ result }: { result: QueryResult }) {
  return (
    <div style={{ overflowX: "auto" }}>
      <table
        style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}
      >
        <thead>
          <tr>
            {result.columns.map((c) => (
              <th
                key={c.name}
                style={{
                  textAlign: "left",
                  padding: "6px 8px",
                  borderBottom: "1px solid var(--color-border)",
                  color: "var(--color-text-muted)",
                }}
              >
                {colName(c.name)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {result.rows.map((r, i) => (
            <tr key={i}>
              {result.columns.map((c) => (
                <td
                  key={c.name}
                  style={{
                    padding: "6px 8px",
                    borderBottom: "1px solid var(--color-border)",
                  }}
                >
                  {String(r[c.name] ?? "")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function WidgetPreview({
  draft,
  label,
}: {
  draft: WidgetDraft;
  label: string;
}) {
  const result = fixtureFor(draft.chart_type, draft.date_grain);
  switch (draft.chart_type) {
    case "bar":
      return <BarChart result={result} measureLabel={label} />;
    case "line":
      return <LineChart result={result} measureLabel={label} />;
    case "pie":
      return <PieChart result={result} />;
    case "kpi":
      return <KpiTile result={result} measureLabel={label} />;
    default:
      return <ResultTable result={result} />;
  }
}

// ─── Sayfa ────────────────────────────────────────────────────────────────────

export default function DashboardBuilderPage() {
  const { t } = useT();
  const width = useViewportWidth();
  const readOnly = width < 767;
  const stacked = width < 900;

  const [schemas, setSchemas] = useState<WarehouseSchema[]>([]);
  const [schemaId, setSchemaId] = useState("");
  const [name, setName] = useState("");
  const [widgets, setWidgets] = useState<WidgetDraft[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [schemaStatus, setSchemaStatus] = useState<
    "loading" | "ready" | "error"
  >("loading");

  useEffect(() => {
    getWarehouseSchemas()
      .then((list) => {
        setSchemas(list);
        setSchemaStatus("ready");
        if (list.length > 0) setSchemaId(list[0].schema_id);
      })
      .catch(() => {
        setSchemas([]);
        setSchemaStatus("error");
      });
  }, []);

  const schema = schemas.find((s) => s.schema_id === schemaId);

  const measureColumns =
    schema?.tables.flatMap((tbl) =>
      tbl.columns
        .filter((c) => c.role === "measure")
        .map((c) => `${tbl.name}.${c.name}`),
    ) ?? [];

  const dimensionColumns =
    schema?.tables.flatMap((tbl) =>
      tbl.columns
        .filter((c) =>
          ["attribute", "tracked_attribute", "date_part"].includes(c.role),
        )
        .map((c) => `${tbl.name}.${c.name}`),
    ) ?? [];

  const selected = widgets.find((w) => w.id === selectedId) ?? null;

  function addWidget(measure?: string) {
    const id = `w${Date.now()}`;
    setWidgets((prev) => [
      ...prev,
      {
        id,
        title: "",
        chart_type: "bar",
        measure_column: measure ?? measureColumns[0] ?? "",
        dimension_column: dimensionColumns[0] ?? "",
        date_grain: "",
        layout: defaultLayout(prev.length),
      },
    ]);
    setSelectedId(id);
  }

  function updateWidget(id: string, patch: Partial<WidgetDraft>) {
    setWidgets((prev) =>
      prev.map((w) => (w.id === id ? { ...w, ...patch } : w)),
    );
  }

  function removeWidget(id: string) {
    setWidgets((prev) => prev.filter((w) => w.id !== id));
    setSelectedId((cur) => (cur === id ? null : cur));
  }

  // Sade ifade: "Total of amount" / "by city"
  function measurePhrase(col: string): string {
    return col ? t("bi_phrase_total").replace("{col}", colName(col)) : "";
  }

  function byPhrase(col: string): string {
    return t("bi_phrase_by").replace("{col}", colName(col));
  }

  async function handleSave() {
    if (!name.trim() || !schemaId) return;
    setSaving(true);
    setSaveError(null);
    setSaved(false);
    try {
      const payload: DashboardInput = {
        name: name.trim(),
        schema: schemaId,
        description: null,
        widgets: widgets.map((d) => draftToWidget(d, schemaId)),
      };
      await createDashboard(payload);
      setSaved(true);
    } catch {
      // W31'e kadar createDashboard stub — hata beklenen davranış
      setSaveError(t("bi_builder_save_error"));
    } finally {
      setSaving(false);
    }
  }

  // ─── Stiller (yalnızca index.css token'ları) ────────────────────────────────

  const card: React.CSSProperties = {
    background: "var(--color-surface)",
    border: "1px solid var(--color-border)",
    borderRadius: 8,
    padding: 16,
  };
  const label: React.CSSProperties = {
    display: "block",
    fontSize: 13,
    fontWeight: 500,
    marginBottom: 4,
    color: "var(--color-text)",
  };
  const field: React.CSSProperties = {
    width: "100%",
    padding: "8px 10px",
    border: "1px solid var(--color-border)",
    borderRadius: 6,
    fontSize: 14,
    background: "var(--color-surface)",
    color: "var(--color-text)",
    boxSizing: "border-box",
  };
  const zoneTitle: React.CSSProperties = {
    fontSize: 12,
    fontWeight: 600,
    textTransform: "uppercase",
    letterSpacing: "0.05em",
    color: "var(--color-text-muted)",
    marginBottom: 12,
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

  const chip: React.CSSProperties = {
    display: "block",
    width: "100%",
    textAlign: "left",
    padding: "7px 10px",
    marginBottom: 6,
    border: "1px solid var(--color-border)",
    borderRadius: 6,
    background: "var(--color-surface)",
    color: "var(--color-text)",
    fontSize: 13,
    cursor: "pointer",
  };
  const muted: React.CSSProperties = {
    fontSize: 13,
    color: "var(--color-text-muted)",
    margin: "0 0 12px",
  };

  const layoutStyle: React.CSSProperties = stacked
    ? { display: "flex", flexDirection: "column", gap: 16 }
    : {
        display: "grid",
        gridTemplateColumns: "240px 1fr 260px",
        gap: 16,
        alignItems: "start",
      };

  return (
    <AppShell pageTitle={t("nav_dashboard_builder")} userRole="admin">
      <div style={{ padding: stacked ? 16 : 24 }}>
        <h2 style={{ margin: "0 0 16px", fontSize: 20, fontWeight: 600 }}>
          {t("bi_builder_title")}
        </h2>

        <div
          role="status"
          style={{
            background: "var(--color-info-bg, var(--color-surface))",
            border: "1px solid var(--color-border)",
            borderRadius: 8,
            padding: "10px 14px",
            marginBottom: 16,
            fontSize: 13,
            color: "var(--color-text)",
          }}
        >
          {t("bi_pending_notice")}
        </div>

        {readOnly && (
          <div
            role="status"
            style={{
              background: "var(--color-warning-bg, var(--color-surface))",
              border: "1px solid var(--color-border)",
              borderRadius: 8,
              padding: "10px 14px",
              marginBottom: 16,
              fontSize: 13,
            }}
          >
            {t("bi_builder_readonly_notice")}
          </div>
        )}

        <div style={{ ...card, marginBottom: 16, maxWidth: 520 }}>
          <label style={label} htmlFor="bi-name">
            {t("bi_builder_name_label")}
          </label>
          <input
            id="bi-name"
            style={field}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("bi_builder_name_placeholder")}
            readOnly={readOnly}
          />
        </div>

        <div style={layoutStyle}>
          {/* 1 — Veri paneli (canlı şema listesi) */}
          <section style={card}>
            <div style={zoneTitle}>{t("bi_zone_data")}</div>
            <label style={label} htmlFor="bi-schema">
              {t("bi_builder_schema_label")}
            </label>
            <select
              id="bi-schema"
              style={{ ...field, marginBottom: 12 }}
              value={schemaId}
              onChange={(e) => setSchemaId(e.target.value)}
              disabled={readOnly || schemas.length === 0}
            >
              {schemas.map((s) => (
                <option key={s.schema_id} value={s.schema_id}>
                  {s.name}
                </option>
              ))}
            </select>

            {schemaStatus === "loading" && (
              <p style={muted}>{t("bi_schema_loading")}</p>
            )}
            {schemaStatus === "error" && (
              <p style={{ ...muted, color: "var(--color-error)" }}>
                {t("bi_schema_error")}
              </p>
            )}
            {schemaStatus === "ready" && schemas.length === 0 && (
              <p style={muted}>{t("bi_schema_empty")}</p>
            )}

            {schema && (
              <>
                <p style={muted}>{t("bi_data_hint")}</p>

                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                  {t("bi_data_measures")}
                </div>
                {measureColumns.length === 0 ? (
                  <p style={muted}>—</p>
                ) : (
                  measureColumns.map((c) => (
                    <button
                      key={c}
                      style={chip}
                      disabled={readOnly}
                      onClick={() => addWidget(c)}
                    >
                      {measurePhrase(c)}
                    </button>
                  ))
                )}

                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 600,
                    margin: "12px 0 6px",
                  }}
                >
                  {t("bi_data_dimensions")}
                </div>
                {dimensionColumns.length === 0 ? (
                  <p style={muted}>—</p>
                ) : (
                  dimensionColumns.map((c) => (
                    <button
                      key={c}
                      style={{ ...chip, opacity: selected ? 1 : 0.6 }}
                      disabled={readOnly || !selected}
                      onClick={() =>
                        selected &&
                        updateWidget(selected.id, { dimension_column: c })
                      }
                    >
                      {byPhrase(c)}
                    </button>
                  ))
                )}
              </>
            )}
          </section>

          {/* 2 — Grafik tuvali (fixture) */}
          <section style={card}>
            <div style={zoneTitle}>{t("bi_zone_canvas")}</div>

            {widgets.length === 0 ? (
              <div
                style={{
                  border: "2px dashed var(--color-border)",
                  borderRadius: 8,
                  padding: "56px 16px",
                  textAlign: "center",
                  color: "var(--color-text-muted)",
                }}
              >
                <p style={{ margin: "0 0 16px", fontSize: 15 }}>
                  {t("bi_builder_no_widgets")}
                </p>
                {!readOnly && (
                  <button style={primaryBtn} onClick={() => addWidget()}>
                    {t("bi_builder_add_widget")}
                  </button>
                )}
              </div>
            ) : (
              <div
                style={{ display: "flex", flexDirection: "column", gap: 12 }}
              >
                {widgets.map((w) => (
                  <div
                    key={w.id}
                    onClick={() => setSelectedId(w.id)}
                    style={{
                      cursor: "pointer",
                      borderRadius: 8,
                      outline:
                        w.id === selectedId
                          ? "2px solid var(--color-secondary)"
                          : "none",
                    }}
                  >
                    <ChartFrame title={w.title || t("bi_builder_untitled")}>
                      <WidgetPreview
                        draft={w}
                        label={measurePhrase(w.measure_column)}
                      />
                    </ChartFrame>
                  </div>
                ))}
              </div>
            )}

            {!readOnly && (
              <div
                style={{
                  display: "flex",
                  gap: 8,
                  flexWrap: "wrap",
                  alignItems: "center",
                  marginTop: 16,
                }}
              >
                {widgets.length > 0 && (
                  <button style={primaryBtn} onClick={() => addWidget()}>
                    {t("bi_builder_add_widget")}
                  </button>
                )}
                <button
                  style={{
                    ...primaryBtn,
                    opacity: saving || !name.trim() ? 0.5 : 1,
                  }}
                  onClick={() => void handleSave()}
                  disabled={saving || !name.trim() || !schemaId}
                >
                  {saving ? t("bi_builder_saving") : t("bi_builder_save")}
                </button>
                {saveError && (
                  <span style={{ color: "var(--color-error)", fontSize: 13 }}>
                    {saveError}
                  </span>
                )}
                {saved && (
                  <span style={{ color: "var(--color-success)", fontSize: 13 }}>
                    {t("bi_builder_save_success")}
                  </span>
                )}
              </div>
            )}
          </section>

          {/* 3 — Ayarlar */}
          <section style={card}>
            <div style={zoneTitle}>{t("bi_zone_settings")}</div>
            {!selected ? (
              <p
                style={{
                  fontSize: 13,
                  color: "var(--color-text-muted)",
                  margin: 0,
                }}
              >
                {t("bi_settings_select")}
              </p>
            ) : (
              <div
                style={{ display: "flex", flexDirection: "column", gap: 12 }}
              >
                <div>
                  <label style={label} htmlFor="bi-wtitle">
                    {t("bi_builder_widget_title")}
                  </label>
                  <input
                    id="bi-wtitle"
                    style={field}
                    value={selected.title}
                    onChange={(e) =>
                      updateWidget(selected.id, { title: e.target.value })
                    }
                    readOnly={readOnly}
                  />
                </div>
                <div>
                  <label style={label} htmlFor="bi-wtype">
                    {t("bi_builder_chart_type")}
                  </label>
                  <select
                    id="bi-wtype"
                    style={field}
                    value={selected.chart_type}
                    onChange={(e) =>
                      updateWidget(selected.id, {
                        chart_type: e.target.value as ChartType,
                      })
                    }
                    disabled={readOnly}
                  >
                    {CHART_TYPES.map((ct) => (
                      <option key={ct} value={ct}>
                        {t(`bi_chart_${ct}`)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={label} htmlFor="bi-wmeasure">
                    {t("bi_builder_measure")}
                  </label>
                  <select
                    id="bi-wmeasure"
                    style={field}
                    value={selected.measure_column}
                    onChange={(e) =>
                      updateWidget(selected.id, {
                        measure_column: e.target.value,
                      })
                    }
                    disabled={readOnly}
                  >
                    {measureColumns.map((c) => (
                      <option key={c} value={c}>
                        {measurePhrase(c)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={label} htmlFor="bi-wdim">
                    {t("bi_builder_dimension")}
                  </label>
                  <select
                    id="bi-wdim"
                    style={field}
                    value={selected.dimension_column}
                    onChange={(e) =>
                      updateWidget(selected.id, {
                        dimension_column: e.target.value,
                      })
                    }
                    disabled={readOnly}
                  >
                    <option value="">—</option>
                    {dimensionColumns.map((c) => (
                      <option key={c} value={c}>
                        {byPhrase(c)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={label} htmlFor="bi-wgrain">
                    {t("bi_builder_date_grain")}
                  </label>
                  <select
                    id="bi-wgrain"
                    style={field}
                    value={selected.date_grain}
                    onChange={(e) =>
                      updateWidget(selected.id, {
                        date_grain: e.target.value as DateGrain | "",
                      })
                    }
                    disabled={readOnly}
                  >
                    <option value="">—</option>
                    {DATE_GRAINS.map((g) => (
                      <option key={g} value={g}>
                        {t(`bi_grain_${g}`)}
                      </option>
                    ))}
                  </select>
                </div>
                {!readOnly && (
                  <button
                    style={{
                      background: "none",
                      border: "none",
                      color: "var(--color-error)",
                      cursor: "pointer",
                      fontSize: 13,
                      textAlign: "left",
                      padding: 0,
                    }}
                    onClick={() => removeWidget(selected.id)}
                  >
                    {t("bi_builder_remove")}
                  </button>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}
