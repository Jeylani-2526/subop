// services/bi-dashboard/frontend/components/builder/DataPanel.tsx
// M9W32 — the builder's left "Data" panel: pick a data model, then add a chart from a
// measure or group the selected chart by a column. Search, collapsible sections, and
// a highlight on what the selected chart already uses.

import { useState } from "react";
import { useT } from "../../src/i18n/LanguageProvider";

export type MeasureKind = "sum" | "avg" | "min" | "max" | "orders";

export interface DataPanelSchema {
  id: string;
  name: string;
}
export interface DataPanelMeasure {
  id: string;
  phrase: string;
  kind: MeasureKind;
}
export interface DataPanelDimension {
  column: string;
  table: string;
  phrase: string;
}

interface DataPanelProps {
  schemas: DataPanelSchema[];
  schemaId: string;
  onSchema: (id: string) => void;
  status: "loading" | "error" | "empty" | "ready";
  measures: DataPanelMeasure[];
  dimensions: DataPanelDimension[];
  readOnly: boolean;
  atLimit: boolean;
  compact: boolean; // stacked layout: start with the lists closed so the charts stay near the top
  groupHint: "" | "pick_chart" | "kpi"; // why grouping is unavailable right now
  activeMeasure: string; // the selected chart's measure id
  activeDimension: string; // the selected chart's dimension column
  onAddMeasure: (id: string) => void;
  onPickDimension: (column: string) => void;
}

const GLYPH: Record<MeasureKind, string> = { sum: "Σ", avg: "μ", min: "↓", max: "↑", orders: "#" };
const SEARCH_FROM = 8; // show the search box when there are more rows than this

// Class-based so hover and focus work; colours come from index.css tokens only.
const PANEL_CSS = `
.bi-dp-row { display: flex; align-items: center; gap: 10px; width: 100%; box-sizing: border-box; text-align: left;
  padding: 6px 8px; margin: 0 0 2px; border: 1px solid transparent; border-radius: 8px; background: transparent;
  color: var(--color-text); font-size: 13px; line-height: 1.3; cursor: pointer; transition: background 120ms, border-color 120ms; }
.bi-dp-row:hover:not(:disabled) { background: color-mix(in srgb, var(--color-primary) 8%, var(--color-surface)); border-color: var(--color-border); }
.bi-dp-row:focus-visible, .bi-dp-head:focus-visible, .bi-dp-group:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 1px; }
.bi-dp-row:disabled { opacity: 0.5; cursor: not-allowed; }
.bi-dp-row[data-active="true"] { background: color-mix(in srgb, var(--color-primary) 12%, var(--color-surface)); border-color: var(--color-primary); }
.bi-dp-ico { flex: none; width: 24px; height: 24px; border-radius: 6px; display: inline-flex; align-items: center; justify-content: center;
  font-size: 12px; font-weight: 700; color: var(--color-primary); background: color-mix(in srgb, var(--color-primary) 12%, var(--color-surface)); }
.bi-dp-label { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.bi-dp-add { flex: none; font-size: 16px; line-height: 1; color: var(--color-primary); opacity: 0; transition: opacity 120ms; }
.bi-dp-row:hover:not(:disabled) .bi-dp-add, .bi-dp-row:focus-visible .bi-dp-add { opacity: 1; }
@media (hover: none) { .bi-dp-add { opacity: 0.7; } }
.bi-dp-head { display: flex; align-items: center; gap: 6px; width: 100%; box-sizing: border-box; padding: 4px 2px; border: none; background: transparent;
  color: var(--color-text); font-size: 13px; font-weight: 600; cursor: pointer; border-radius: 6px; }
.bi-dp-group { display: flex; align-items: center; gap: 6px; width: 100%; box-sizing: border-box; padding: 4px 2px; margin-top: 2px; border: none;
  background: transparent; color: var(--color-text-muted); font-size: 11px; font-weight: 500; cursor: pointer; border-radius: 6px; }
.bi-dp-group:hover { color: var(--color-text); }
.bi-dp-gname { flex: 1; min-width: 0; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bi-dp-dot { flex: none; width: 6px; height: 6px; border-radius: 999px; background: var(--color-primary); }
.bi-dp-chev { display: inline-block; font-size: 10px; color: var(--color-text-muted); transition: transform 120ms; }
.bi-dp-chev.open { transform: rotate(90deg); }
.bi-dp-count { min-width: 18px; padding: 0 6px; text-align: center; font-size: 11px; line-height: 18px; border-radius: 999px;
  color: var(--color-text-muted); background: color-mix(in srgb, var(--color-text-muted) 14%, var(--color-surface)); }
.bi-dp-skel { height: 30px; margin-bottom: 6px; border-radius: 8px; background: color-mix(in srgb, var(--color-text-muted) 14%, var(--color-surface)); animation: bi-dp-pulse 1.2s ease-in-out infinite; }
@keyframes bi-dp-pulse { 0%, 100% { opacity: 0.55; } 50% { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .bi-dp-row, .bi-dp-add, .bi-dp-chev { transition: none; } .bi-dp-skel { animation: none; } }
`;

const labelStyle: React.CSSProperties = {
  display: "block",
  fontSize: 13,
  fontWeight: 500,
  marginBottom: 4,
  color: "var(--color-text)",
};
const fieldStyle: React.CSSProperties = {
  width: "100%",
  padding: "8px 10px",
  border: "1px solid var(--color-border)",
  borderRadius: 8,
  fontSize: 14,
  background: "var(--color-surface)",
  color: "var(--color-text)",
  boxSizing: "border-box",
};
const mutedStyle: React.CSSProperties = { fontSize: 13, color: "var(--color-text-muted)", margin: "0 0 12px" };

interface SectionProps {
  title: string;
  count: number;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

function Section({ title, count, open, onToggle, children }: SectionProps) {
  return (
    <div style={{ marginTop: 14 }}>
      <button type="button" className="bi-dp-head" aria-expanded={open} onClick={onToggle}>
        <span className={open ? "bi-dp-chev open" : "bi-dp-chev"} aria-hidden="true">▶</span>
        <span style={{ flex: 1, textAlign: "left" }}>{title}</span>
        <span className="bi-dp-count">{count}</span>
      </button>
      {open && <div style={{ marginTop: 6 }}>{children}</div>}
    </div>
  );
}

export default function DataPanel({
  schemas,
  schemaId,
  onSchema,
  status,
  measures,
  dimensions,
  readOnly,
  atLimit,
  compact,
  groupHint,
  activeMeasure,
  activeDimension,
  onAddMeasure,
  onPickDimension,
}: DataPanelProps) {
  const { t, language } = useT();
  const [query, setQuery] = useState("");
  const [measuresOpen, setMeasuresOpen] = useState(!compact);
  const [dimensionsOpen, setDimensionsOpen] = useState(!compact);
  const [closedTables, setClosedTables] = useState<string[]>([]);

  function toggleTable(table: string) {
    setClosedTables((cur) => (cur.includes(table) ? cur.filter((x) => x !== table) : [...cur, table]));
  }
  // Under a table heading "fact.id by" reads better as "id by".
  const shortPhrase = (d: DataPanelDimension) => d.phrase.replace(`${d.table}.`, "");

  // Column names are English, so also compare without the Turkish "I" -> "ı" rule.
  const needle = query.trim().toLocaleLowerCase(language);
  const plain = query.trim().toLowerCase();
  const matches = (s: string) =>
    needle === "" || s.toLocaleLowerCase(language).includes(needle) || s.toLowerCase().includes(plain);
  const shownMeasures = measures.filter((m) => matches(m.phrase));
  const shownDimensions = dimensions.filter((d) => matches(d.phrase));
  const tables = Array.from(new Set(shownDimensions.map((d) => d.table)));
  const searching = needle !== "";
  const groupingLocked = readOnly || groupHint !== "";
  const nothingFound = searching && shownMeasures.length === 0 && shownDimensions.length === 0;

  return (
    <div>
      <style>{PANEL_CSS}</style>
      <label style={labelStyle} htmlFor="bi-schema">{t("bi_builder_schema_label")}</label>
      <select
        id="bi-schema"
        style={{ ...fieldStyle, marginBottom: 12 }}
        value={schemaId}
        onChange={(e) => {
          setQuery("");
          onSchema(e.target.value);
        }}
        disabled={readOnly || schemas.length === 0}
      >
        {schemas.map((s) => (
          <option key={s.id} value={s.id}>{s.name}</option>
        ))}
      </select>

      {status === "loading" && (
        <div role="status" aria-label={t("bi_schema_loading")}>
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="bi-dp-skel" />
          ))}
        </div>
      )}
      {status === "error" && <p style={{ ...mutedStyle, color: "var(--color-error)" }}>{t("bi_schema_error")}</p>}
      {status === "empty" && <p style={mutedStyle}>{t("bi_schema_empty")}</p>}

      {status === "ready" && (
        <>
          <p style={{ ...mutedStyle, marginBottom: 10 }}>{t("bi_data_hint")}</p>

          {measures.length + dimensions.length > SEARCH_FROM && (
            <input
              type="search"
              style={{ ...fieldStyle, padding: "6px 10px", fontSize: 13 }}
              value={query}
              aria-label={t("bi_data_search")}
              placeholder={t("bi_data_search")}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}

          {nothingFound && <p style={{ ...mutedStyle, marginTop: 12 }}>{t("bi_data_no_match")}</p>}

          {(!searching || shownMeasures.length > 0) && (
            <Section
              title={t("bi_data_measures")}
              count={shownMeasures.length}
              open={measuresOpen || searching}
              onToggle={() => setMeasuresOpen((o) => !o)}
            >
              {shownMeasures.length === 0 ? (
                <p style={mutedStyle}>—</p>
              ) : (
                shownMeasures.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className="bi-dp-row"
                    data-active={m.id === activeMeasure}
                    aria-current={m.id === activeMeasure ? "true" : undefined}
                    disabled={readOnly || atLimit}
                    onClick={() => onAddMeasure(m.id)}
                  >
                    <span className="bi-dp-ico" aria-hidden="true">{GLYPH[m.kind]}</span>
                    <span className="bi-dp-label">{m.phrase}</span>
                    <span className="bi-dp-add" aria-hidden="true">+</span>
                  </button>
                ))
              )}
            </Section>
          )}

          {(!searching || shownDimensions.length > 0) && (
            <Section
              title={t("bi_data_dimensions")}
              count={shownDimensions.length}
              open={dimensionsOpen || searching}
              onToggle={() => setDimensionsOpen((o) => !o)}
            >
              {groupHint !== "" && !readOnly && (
                <p style={{ ...mutedStyle, marginBottom: 8 }}>
                  {t(groupHint === "kpi" ? "bi_data_kpi_nogroup" : "bi_data_pick_chart")}
                </p>
              )}
              {shownDimensions.length === 0 ? (
                <p style={mutedStyle}>—</p>
              ) : (
                tables.map((table) => {
                  const rows = shownDimensions.filter((d) => d.table === table);
                  const open = searching || !closedTables.includes(table);
                  const hasActive = rows.some((d) => d.column === activeDimension);
                  return (
                    <div key={table}>
                      <button
                        type="button"
                        className="bi-dp-group"
                        aria-expanded={open}
                        onClick={() => toggleTable(table)}
                      >
                        <span className={open ? "bi-dp-chev open" : "bi-dp-chev"} aria-hidden="true">▶</span>
                        <span className="bi-dp-gname">{table}</span>
                        {!open && hasActive && <span className="bi-dp-dot" aria-hidden="true" />}
                        <span className="bi-dp-count">{rows.length}</span>
                      </button>
                      {open &&
                        rows.map((d) => {
                          const active = d.column === activeDimension;
                          return (
                            <button
                              key={d.column}
                              type="button"
                              className="bi-dp-row"
                              title={d.phrase}
                              data-active={active}
                              aria-current={active ? "true" : undefined}
                              disabled={groupingLocked}
                              onClick={() => onPickDimension(d.column)}
                            >
                              <span className="bi-dp-ico" aria-hidden="true">≡</span>
                              <span className="bi-dp-label">{shortPhrase(d)}</span>
                              <span className="bi-dp-add" aria-hidden="true" style={active ? { opacity: 1 } : undefined}>
                                {active ? "✓" : "+"}
                              </span>
                            </button>
                          );
                        })}
                    </div>
                  );
                })
              )}
            </Section>
          )}
        </>
      )}
    </div>
  );
}
