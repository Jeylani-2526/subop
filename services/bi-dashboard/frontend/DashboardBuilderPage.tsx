// services/bi-dashboard/frontend/DashboardBuilderPage.tsx
// M9W31T11 — Dashboard builder on the live query API (carried from M9W30T9).
// M9W31T12 adds save, list and reopen (/reports/builder/:id); M9W32T7 adds filters.

import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import AppShell from "./components/AppShell";
import { useT } from "./src/i18n/LanguageProvider";
import { getWarehouseSchemas } from "./api/warehouseClient";
import {
  BiApiError,
  createDashboard,
  getDashboard,
  updateDashboard,
} from "./api/biClient";
import { ChartFrame } from "./components/charts";
import LiveWidget from "./components/builder/LiveWidget";
import FilterPanel, { FilterChips } from "./components/builder/FilterPanel";
import {
  MAX_TITLE,
  MAX_WIDGETS,
  buildQuery,
  draftToWidget,
  isIncomplete,
  listFilterColumns,
  newDraft,
  optionsFor,
  shortLabels,
  widgetToDraft,
  withChartType,
  withDimension,
  withGrain,
} from "./components/builder/builderRules";
import type { MeasureOption, WidgetDraft } from "./components/builder/builderRules";
import type { WarehouseSchema } from "./api/warehouseTypes";
import type { ChartType, DashboardInput, DateGrain, Widget } from "./api/biTypes";

const CHART_TYPES: ChartType[] = ["bar", "line", "pie", "kpi", "table"];
const DATE_GRAINS: DateGrain[] = ["day", "month", "year"];

function useViewportWidth(): number {
  const [w, setW] = useState(() => window.innerWidth);
  useEffect(() => {
    const onResize = () => setW(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return w;
}

export default function DashboardBuilderPage() {
  const { t } = useT();
  const width = useViewportWidth();
  const readOnly = width <= 767;
  const stacked = width < 900;

  const [schemas, setSchemas] = useState<WarehouseSchema[]>([]);
  const [schemaId, setSchemaId] = useState("");
  const [schemaStatus, setSchemaStatus] = useState<"loading" | "ready" | "error">("loading");
  const [widgets, setWidgets] = useState<WidgetDraft[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Saved dashboards (T12): /reports/builder is new, /reports/builder/:id is a saved one.
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const justSaved = (location.state as { justSaved?: boolean } | null)?.justSaved === true;
  const [name, setName] = useState("");
  const [description, setDescription] = useState<string | null>(null);
  const [loadState, setLoadState] = useState<"idle" | "loading" | "error" | "notfound">(
    id ? "loading" : "idle",
  );
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">(
    justSaved ? "saved" : "idle",
  );
  const [saveHint, setSaveHint] = useState<"" | "need_name" | "need_chart">("");

  useEffect(() => {
    getWarehouseSchemas()
      .then((list) => {
        setSchemas(list);
        setSchemaStatus("ready");
        // A reopened dashboard has already chosen its data model.
        if (list.length > 0) setSchemaId((cur) => cur || list[0].schema_id);
      })
      .catch(() => {
        setSchemas([]);
        setSchemaStatus("error");
      });
  }, []);

  useEffect(() => {
    if (!id) return;
    getDashboard(id)
      .then((d) => {
        setSchemaId(d.schema);
        setName(d.name);
        setDescription(d.description ?? null);
        setWidgets(d.widgets.map(widgetToDraft));
        setSelectedId(null);
        setLoadState("idle");
      })
      .catch((err) =>
        setLoadState(err instanceof BiApiError && err.status === 404 ? "notfound" : "error"),
      );
  }, [id]);

  useEffect(() => {
    if (saveState !== "saved") return;
    const timer = window.setTimeout(() => setSaveState("idle"), 3000);
    return () => window.clearTimeout(timer);
  }, [saveState]);

  const schema = schemas.find((s) => s.schema_id === schemaId);
  const opts = useMemo(() => optionsFor(schema), [schema]);
  const dimLabels = useMemo(
    () => shortLabels(opts.dimensions.map((d) => d.column)),
    [opts.dimensions],
  );
  const measureLabels = useMemo(
    () => shortLabels(Array.from(new Set(opts.measures.map((m) => m.column)))),
    [opts.measures],
  );

  const filterColumns = useMemo(() => listFilterColumns(schema), [schema]);
  const filterLabels = useMemo(
    () => shortLabels(filterColumns.map((c) => c.column)),
    [filterColumns],
  );

  const selected = widgets.find((w) => w.id === selectedId) ?? null;
  const atLimit = widgets.length >= MAX_WIDGETS;

  // Plain phrases (contract Section 10): never "SUM(amount)".
  function measurePhrase(m: MeasureOption): string {
    if (m.orders) return t("bi_phrase_orders");
    const col = measureLabels[m.column] ?? m.column;
    switch (m.agg) {
      case "avg":
        return t("bi_phrase_avg").replace("{col}", col);
      case "min":
        return t("bi_phrase_min").replace("{col}", col);
      case "max":
        return t("bi_phrase_max").replace("{col}", col);
      default:
        return t("bi_phrase_total").replace("{col}", col);
    }
  }

  function byPhrase(column: string): string {
    return t("bi_phrase_by").replace("{col}", dimLabels[column] ?? column);
  }

  function measureOf(d: WidgetDraft): MeasureOption | undefined {
    return opts.measures.find((m) => m.id === d.measure);
  }

  function autoTitle(d: WidgetDraft): string {
    const m = measureOf(d);
    if (!m) return t("bi_builder_untitled");
    const parts = [measurePhrase(m)];
    if (d.chart_type !== "kpi") {
      if (d.dimension) parts.push(byPhrase(d.dimension));
      if (d.date_grain) parts.push(t(`bi_grain_${d.date_grain}`));
    }
    return parts.join(" · ");
  }

  function addWidget(measureId?: string) {
    const measure = measureId ?? opts.measures[0]?.id;
    if (!measure || atLimit) return;
    const id = `w${Date.now()}`;
    setWidgets((prev) => [...prev, newDraft(id, prev.length, measure, opts)]);
    setSelectedId(id);
  }

  function updateWidget(id: string, change: (d: WidgetDraft) => WidgetDraft) {
    setWidgets((prev) => prev.map((w) => (w.id === id ? change(w) : w)));
  }

  function removeWidget(id: string) {
    setWidgets((prev) => prev.filter((w) => w.id !== id));
    setSelectedId((cur) => (cur === id ? null : cur));
  }

  function changeSchema(id: string) {
    setSchemaId(id);
    setWidgets([]); // charts belong to one data model
    setSelectedId(null);
  }

  // A failed save keeps everything on the screen; only a message appears.
  async function save() {
    if (readOnly || saveState === "saving") return;
    if (name.trim() === "") {
      setSaveHint("need_name");
      return;
    }
    if (widgets.length === 0 || widgets.some((d) => isIncomplete(d, opts))) {
      setSaveHint("need_chart");
      return;
    }
    setSaveHint("");
    const out: Widget[] = [];
    for (const d of widgets) {
      const q = buildQuery(schemaId, d, opts);
      if (!q) {
        setSaveHint("need_chart");
        return;
      }
      out.push(draftToWidget(d, q, d.title.trim() || autoTitle(d)));
    }
    const input: DashboardInput = {
      name: name.trim().slice(0, MAX_TITLE),
      schema: schemaId,
      description,
      widgets: out,
    };
    setSaveState("saving");
    try {
      if (id) {
        await updateDashboard(id, input);
        setSaveState("saved");
      } else {
        const created = await createDashboard(input);
        navigate(`/reports/builder/${created.id}`, { replace: true, state: { justSaved: true } });
      }
    } catch {
      setSaveState("error");
    }
  }

  // ─── Styles (index.css tokens only) ───────────────────────────────────────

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
    padding: "5px 10px",
    marginBottom: 4,
    border: "1px solid var(--color-border)",
    borderRadius: 6,
    background: "var(--color-surface)",
    color: "var(--color-text)",
    fontSize: 12,
    cursor: "pointer",
  };
  const muted: React.CSSProperties = {
    fontSize: 13,
    color: "var(--color-text-muted)",
    margin: "0 0 12px",
  };
  const notice: React.CSSProperties = {
    border: "1px solid var(--color-border)",
    borderRadius: 8,
    padding: "10px 14px",
    marginBottom: 16,
    fontSize: 13,
    color: "var(--color-text)",
  };

  const layoutStyle: React.CSSProperties = stacked
    ? { display: "flex", flexDirection: "column", gap: 16 }
    : {
        display: "grid",
        gridTemplateColumns: "240px 1fr 280px",
        gap: 16,
        alignItems: "stretch",
        height: "calc(100vh - 150px)",
        minHeight: 460,
      };
  // Wide screens: the panels share one screen height and scroll inside themselves.
  const panel: React.CSSProperties = stacked ? card : { ...card, overflowY: "auto", minHeight: 0 };

  // Dimension chips, grouped by table so "id" of two tables never looks the same.
  const dimensionTables = Array.from(new Set(opts.dimensions.map((d) => d.table)));
  const dimensionsLocked = readOnly || !selected || selected.chart_type === "kpi";

  if (id && loadState !== "idle") {
    const key =
      loadState === "loading"
        ? "bi_dashboard_loading"
        : loadState === "notfound"
          ? "bi_dashboard_not_found"
          : "bi_dashboard_load_error";
    return (
      <AppShell pageTitle={t("nav_dashboard_builder")} userRole="admin">
        <div style={{ padding: stacked ? 16 : 24 }}>
          <p style={{ ...muted, color: loadState === "loading" ? undefined : "var(--color-error)" }}>{t(key)}</p>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell pageTitle={t("nav_dashboard_builder")} userRole="admin">
      <div style={{ padding: stacked ? 16 : 24 }}>
        <div style={{ display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap", marginBottom: 12 }}>
          <h2 style={{ margin: "0 12px 4px 0", fontSize: 20, fontWeight: 600 }}>
            {id && name ? name : t("bi_builder_title")}
          </h2>
          <div style={{ flex: "1 1 260px", maxWidth: 420 }}>
            <label style={label} htmlFor="bi-dname">{t("bi_builder_name_label")}</label>
            <input
              id="bi-dname"
              style={field}
              value={name}
              maxLength={MAX_TITLE}
              placeholder={t("bi_builder_name_placeholder")}
              onChange={(e) => setName(e.target.value)}
              readOnly={readOnly}
            />
          </div>
          {!readOnly && (
            <button
              style={{ ...primaryBtn, opacity: saveState === "saving" ? 0.6 : 1 }}
              disabled={saveState === "saving"}
              onClick={save}
            >
              {saveState === "saving" ? t("bi_builder_saving") : t("bi_builder_save")}
            </button>
          )}
          {saveState === "saved" && (
            <span role="status" style={{ fontSize: 13, color: "var(--color-text)" }}>
              {t("bi_builder_save_success")}
            </span>
          )}
          {saveState === "error" && (
            <span role="alert" style={{ fontSize: 13, color: "var(--color-error)" }}>
              {t("bi_builder_save_error")}
            </span>
          )}
          {saveHint !== "" && saveState !== "error" && (
            <span role="alert" style={{ fontSize: 13, color: "var(--color-error)" }}>
              {t(saveHint === "need_name" ? "bi_builder_save_need_name" : "bi_builder_save_need_chart")}
            </span>
          )}
        </div>

        {readOnly && (
          <div role="status" style={notice}>
            {t("bi_builder_readonly_notice")}
          </div>
        )}

        <div style={layoutStyle}>
          {/* 1 — Data panel: only the columns contract Section 3 allows */}
          <section style={panel}>
            <div style={zoneTitle}>{t("bi_zone_data")}</div>
            <label style={label} htmlFor="bi-schema">{t("bi_builder_schema_label")}</label>
            <select
              id="bi-schema"
              style={{ ...field, marginBottom: 12 }}
              value={schemaId}
              onChange={(e) => changeSchema(e.target.value)}
              disabled={readOnly || schemas.length === 0}
            >
              {schemas.map((s) => (
                <option key={s.schema_id} value={s.schema_id}>{s.name}</option>
              ))}
            </select>

            {schemaStatus === "loading" && <p style={muted}>{t("bi_schema_loading")}</p>}
            {schemaStatus === "error" && (
              <p style={{ ...muted, color: "var(--color-error)" }}>{t("bi_schema_error")}</p>
            )}
            {schemaStatus === "ready" && schemas.length === 0 && <p style={muted}>{t("bi_schema_empty")}</p>}

            {schema && (
              <>
                <p style={muted}>{t("bi_data_hint")}</p>

                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>{t("bi_data_measures")}</div>
                {opts.measures.length === 0 ? (
                  <p style={muted}>—</p>
                ) : (
                  opts.measures.map((m) => (
                    <button
                      key={m.id}
                      style={{ ...chip, opacity: atLimit ? 0.6 : 1 }}
                      disabled={readOnly || atLimit}
                      onClick={() => addWidget(m.id)}
                    >
                      {measurePhrase(m)}
                    </button>
                  ))
                )}

                <div style={{ fontSize: 13, fontWeight: 600, margin: "12px 0 6px" }}>{t("bi_data_dimensions")}</div>
                {dimensionTables.length === 0 ? (
                  <p style={muted}>—</p>
                ) : (
                  dimensionTables.map((table) => (
                    <div key={table}>
                      <div style={{ fontSize: 11, color: "var(--color-text-muted)", margin: "6px 0 4px" }}>{table}</div>
                      {opts.dimensions
                        .filter((d) => d.table === table)
                        .map((d) => (
                          <button
                            key={d.column}
                            style={{ ...chip, opacity: dimensionsLocked ? 0.6 : 1 }}
                            disabled={dimensionsLocked}
                            onClick={() =>
                              selected &&
                              updateWidget(selected.id, (w) => withDimension(w, d.column))
                            }
                          >
                            {byPhrase(d.column)}
                          </button>
                        ))}
                    </div>
                  ))
                )}
              </>
            )}
          </section>

          {/* 2 — Canvas: every chart runs its query on the live API */}
          <section style={panel}>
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
                <p style={{ margin: "0 0 16px", fontSize: 15 }}>{t("bi_builder_no_widgets")}</p>
                {!readOnly && (
                  <button
                    style={{ ...primaryBtn, opacity: opts.measures.length === 0 ? 0.5 : 1 }}
                    disabled={opts.measures.length === 0}
                    onClick={() => addWidget()}
                  >
                    {t("bi_builder_add_widget")}
                  </button>
                )}
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {widgets.map((w) => {
                  const query = buildQuery(schemaId, w, opts);
                  const m = measureOf(w);
                  return (
                    <div
                      key={w.id}
                      onClick={() => setSelectedId(w.id)}
                      style={{
                        cursor: "pointer",
                        borderRadius: 8,
                        outline: w.id === selectedId ? "2px solid var(--color-secondary)" : "none",
                      }}
                    >
                      <ChartFrame title={w.title || autoTitle(w)}>
                        <FilterChips
                          filters={w.filters}
                          labels={filterLabels}
                          onRemove={
                            readOnly
                              ? undefined
                              : (i) =>
                                  updateWidget(w.id, (d) => ({
                                    ...d,
                                    filters: d.filters.filter((_, j) => j !== i),
                                  }))
                          }
                        />
                        {query && m ? (
                          <LiveWidget chartType={w.chart_type} query={query} label={measurePhrase(m)} />
                        ) : (
                          <p style={{ ...muted, margin: 0 }}>{t("bi_widget_incomplete")}</p>
                        )}
                      </ChartFrame>
                    </div>
                  );
                })}
              </div>
            )}

            {!readOnly && widgets.length > 0 && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 16 }}>
                <button
                  style={{ ...primaryBtn, opacity: atLimit ? 0.5 : 1 }}
                  disabled={atLimit}
                  onClick={() => addWidget()}
                >
                  {t("bi_builder_add_widget")}
                </button>
                {atLimit && <span style={{ fontSize: 13, color: "var(--color-text-muted)" }}>{t("bi_widget_limit")}</span>}
              </div>
            )}
          </section>

          {/* 3 — Settings */}
          <section style={panel}>
            <div style={zoneTitle}>{t("bi_zone_settings")}</div>
            {!selected ? (
              <p style={{ fontSize: 13, color: "var(--color-text-muted)", margin: 0 }}>{t("bi_settings_select")}</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div>
                  <label style={label} htmlFor="bi-wtitle">{t("bi_builder_widget_title")}</label>
                  <input
                    id="bi-wtitle"
                    style={field}
                    value={selected.title}
                    maxLength={MAX_TITLE}
                    placeholder={autoTitle(selected)}
                    onChange={(e) => updateWidget(selected.id, (w) => ({ ...w, title: e.target.value }))}
                    readOnly={readOnly}
                  />
                </div>
                <div>
                  <label style={label} htmlFor="bi-wtype">{t("bi_builder_chart_type")}</label>
                  <select
                    id="bi-wtype"
                    style={field}
                    value={selected.chart_type}
                    onChange={(e) =>
                      updateWidget(selected.id, (w) => withChartType(w, e.target.value as ChartType, opts))
                    }
                    disabled={readOnly}
                  >
                    {CHART_TYPES.map((ct) => (
                      <option key={ct} value={ct}>{t(`bi_chart_${ct}`)}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={label} htmlFor="bi-wmeasure">{t("bi_builder_measure")}</label>
                  <select
                    id="bi-wmeasure"
                    style={field}
                    value={selected.measure}
                    onChange={(e) => updateWidget(selected.id, (w) => ({ ...w, measure: e.target.value }))}
                    disabled={readOnly}
                  >
                    {opts.measures.map((m) => (
                      <option key={m.id} value={m.id}>{measurePhrase(m)}</option>
                    ))}
                  </select>
                </div>
                {selected.chart_type !== "kpi" && (
                  <div>
                    <label style={label} htmlFor="bi-wdim">{t("bi_builder_dimension")}</label>
                    <select
                      id="bi-wdim"
                      style={field}
                      value={selected.dimension}
                      onChange={(e) => updateWidget(selected.id, (w) => withDimension(w, e.target.value))}
                      disabled={readOnly}
                    >
                      <option value="">—</option>
                      {opts.dimensions.map((d) => (
                        <option key={d.column} value={d.column}>{byPhrase(d.column)}</option>
                      ))}
                    </select>
                  </div>
                )}
                {selected.chart_type !== "kpi" && opts.canGrain && (
                  <div>
                    <label style={label} htmlFor="bi-wgrain">{t("bi_builder_date_grain")}</label>
                    <select
                      id="bi-wgrain"
                      style={field}
                      value={selected.date_grain}
                      onChange={(e) =>
                        updateWidget(selected.id, (w) => withGrain(w, e.target.value as DateGrain | ""))
                      }
                      disabled={readOnly}
                    >
                      <option value="">—</option>
                      {DATE_GRAINS.map((g) => (
                        <option key={g} value={g}>{t(`bi_grain_${g}`)}</option>
                      ))}
                    </select>
                  </div>
                )}
                {!readOnly && (
                  <FilterPanel
                    key={selected.id}
                    schemaId={schemaId}
                    columns={filterColumns}
                    labels={filterLabels}
                    filters={selected.filters}
                    baseQuery={buildQuery(schemaId, selected, opts)}
                    valueMeasure={
                      opts.measures[0]
                        ? { column: opts.measures[0].column, agg: opts.measures[0].agg }
                        : null
                    }
                    onChange={(next) => updateWidget(selected.id, (d) => ({ ...d, filters: next }))}
                  />
                )}
                {isIncomplete(selected, opts) && (
                  <p style={{ ...muted, margin: 0 }}>{t("bi_widget_incomplete")}</p>
                )}
                {!readOnly && (
                  <button
                    style={{ background: "none", border: "none", color: "var(--color-error)", cursor: "pointer", fontSize: 13, textAlign: "left", padding: 0 }}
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
