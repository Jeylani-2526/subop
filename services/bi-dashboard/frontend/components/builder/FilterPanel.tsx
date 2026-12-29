// services/bi-dashboard/frontend/components/builder/FilterPanel.tsx
// M9W32T7 — filters in the builder. A guided, three-step form (what, condition,
// value) with a live preview, and the chips that show active filters on a chart.
// Text values come from POST /bi/query grouped by the column; no new endpoint.

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useT } from "../../src/i18n/LanguageProvider";
import { BiApiError, runQuery } from "../../api/biClient";
import { MAX_FILTERS, makeFilter, opsForType, valueKind } from "./builderRules";
import type { FilterColumn } from "./builderRules";
import type { BiFilter, BiMeasure, BiQuery, FilterOp, Scalar } from "../../api/biTypes";

// ─── Styles (index.css tokens only) ──────────────────────────────────────────

const TINT = "color-mix(in srgb, var(--color-primary) 10%, var(--color-surface))";

const ANIMATION_CSS = `
@keyframes bi-fade-in { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
.bi-fade { animation: bi-fade-in 160ms ease-out; }
@media (prefers-reduced-motion: reduce) { .bi-fade { animation: none; } }
`;

const stepLabel: React.CSSProperties = {
  display: "block",
  fontSize: 12,
  fontWeight: 600,
  marginBottom: 5,
  color: "var(--color-text-muted)",
};
const field: React.CSSProperties = {
  width: "100%",
  padding: "6px 8px",
  border: "1px solid var(--color-border)",
  borderRadius: 6,
  fontSize: 13,
  background: "var(--color-surface)",
  color: "var(--color-text)",
  boxSizing: "border-box",
};
const mutedText: React.CSSProperties = { margin: 0, fontSize: 12, color: "var(--color-text-muted)" };

// The add-filter form is a dialog: it has its own scroll, so it fits any screen height.
const dialogBackdrop: React.CSSProperties = {
  position: "fixed",
  inset: 0,
  zIndex: 1000,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 16,
  background: "rgba(0, 0, 0, 0.45)",
};
const dialogBox: React.CSSProperties = {
  width: "min(520px, 100%)",
  maxHeight: "calc(100vh - 32px)",
  display: "flex",
  flexDirection: "column",
  background: "var(--color-surface)",
  color: "var(--color-text)",
  border: "1px solid var(--color-border)",
  borderRadius: 12,
  boxShadow: "0 12px 40px rgba(0, 0, 0, 0.35)",
  outline: "none",
};
const dialogHeader: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  padding: "12px 16px",
  borderBottom: "1px solid var(--color-border)",
};
const dialogBody: React.CSSProperties = {
  flex: "1 1 auto",
  minHeight: 0,
  overflowY: "auto",
  padding: 16,
  display: "flex",
  flexDirection: "column",
  gap: 14,
};
const dialogFooter: React.CSSProperties = {
  padding: "12px 16px",
  borderTop: "1px solid var(--color-border)",
  display: "flex",
  flexDirection: "column",
  gap: 8,
};

function pill(active: boolean): React.CSSProperties {
  return {
    padding: "3px 10px",
    fontSize: 12,
    borderRadius: 999,
    border: `1px solid ${active ? "var(--color-primary)" : "var(--color-border)"}`,
    background: active ? "var(--color-primary)" : "var(--color-surface)",
    color: active ? "#fff" : "var(--color-text)",
    cursor: "pointer",
  };
}

// ─── Chips ───────────────────────────────────────────────────────────────────

interface FilterChipsProps {
  filters: BiFilter[];
  labels: Record<string, string>;
  onRemove?: (index: number) => void; // undefined: read-only
}

export function FilterChips({ filters, labels, onRemove }: FilterChipsProps) {
  const { t } = useT();
  if (filters.length === 0) return null;

  function show(v: Scalar): string {
    if (typeof v === "boolean") return v ? t("bi_filter_yes") : t("bi_filter_no");
    // A timestamp bound is shown as the day it stands for.
    if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v)) return v.slice(0, 10);
    return String(v);
  }

  function text(f: BiFilter): string {
    const col = labels[f.column] ?? f.column;
    const vals = Array.isArray(f.value) ? f.value : [f.value];
    switch (f.op) {
      case "in":
        return `${col}: ${vals.map(show).join(", ")}`;
      case "between":
        return `${col}: ${show(vals[0])} – ${show(vals[1])}`;
      case "gte":
        return `${col}: ${t("bi_filter_op_gte")} ${show(vals[0])}`;
      case "lte":
        return `${col}: ${t("bi_filter_op_lte")} ${show(vals[0])}`;
      default:
        return `${col}: ${show(vals[0])}`;
    }
  }

  return (
    <div className="bi-fade" style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
      <style>{ANIMATION_CSS}</style>
      {filters.map((f, i) => (
        <span
          key={`${f.column}-${i}`}
          title={text(f)}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 2,
            padding: onRemove ? "2px 2px 2px 10px" : "2px 10px",
            border: "1px solid var(--color-border)",
            borderRadius: 999,
            fontSize: 12,
            color: "var(--color-text)",
            background: TINT,
            maxWidth: "100%",
          }}
        >
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {text(f)}
          </span>
          {onRemove && (
            <button
              type="button"
              aria-label={t("bi_filter_remove")}
              title={t("bi_filter_remove")}
              onClick={(e) => {
                e.stopPropagation();
                onRemove(i);
              }}
              style={{
                border: "none",
                background: "none",
                cursor: "pointer",
                color: "var(--color-text-muted)",
                fontSize: 15,
                lineHeight: 1,
                width: 20,
                height: 20,
                padding: 0,
                margin: 0,
                flexShrink: 0,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 999,
              }}
            >
              ×
            </button>
          )}
        </span>
      ))}
    </div>
  );
}

// ─── Value list (text columns) ───────────────────────────────────────────────

interface ValueListProps {
  list: string[];
  picked: string[];
  single: boolean; // "is": one value; "is one of": many
  cut: boolean; // the API cut the list at its limit
  onToggle: (v: string) => void;
  onClear: () => void;
}

function ValueList({ list, picked, single, cut, onToggle, onClear }: ValueListProps) {
  const { t, language } = useT();
  const [query, setQuery] = useState("");
  const needle = query.trim().toLocaleLowerCase(language);
  const shown = needle === "" ? list : list.filter((v) => v.toLocaleLowerCase(language).includes(needle));

  return (
    <div>
      {list.length > 8 && (
        <input
          style={{ ...field, marginBottom: 6 }}
          type="search"
          value={query}
          aria-label={t("bi_filter_search")}
          placeholder={t("bi_filter_search")}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      <div
        style={{
          maxHeight: 112,
          overflowY: "auto",
          border: "1px solid var(--color-border)",
          borderRadius: 8,
          padding: 4,
        }}
      >
        {shown.map((v) => {
          const on = picked.includes(v);
          return (
            <label
              key={v}
              style={{
                display: "flex",
                gap: 8,
                alignItems: "center",
                padding: "5px 8px",
                borderRadius: 6,
                fontSize: 13,
                cursor: "pointer",
                color: "var(--color-text)",
                fontWeight: on ? 600 : 400,
                background: on ? TINT : "transparent",
              }}
            >
              <input
                type={single ? "radio" : "checkbox"}
                name="bi-filter-value"
                checked={on}
                onChange={() => onToggle(v)}
              />
              {v}
            </label>
          );
        })}
      </div>
      {cut && <p style={{ ...mutedText, marginTop: 6 }}>{t("bi_filter_values_cut")}</p>}
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6, minHeight: 18 }}>
        <span style={mutedText}>
          {picked.length > 0 ? t("bi_filter_selected").replace("{n}", String(picked.length)) : ""}
        </span>
        {picked.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            style={{ border: "none", background: "none", cursor: "pointer", fontSize: 12, color: "var(--color-primary)", padding: 0 }}
          >
            {t("bi_filter_clear")}
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Add-filter form ─────────────────────────────────────────────────────────

type FormError = "" | "value" | "range" | "invalid" | "check";
type ValuesState =
  | { key: string; status: "ok"; list: string[]; cut: boolean }
  | { key: string; status: "error" };

const PRESETS = [
  { id: "this", key: "bi_filter_preset_this_year" },
  { id: "last", key: "bi_filter_preset_last_year" },
  { id: "d30", key: "bi_filter_preset_30" },
  { id: "d90", key: "bi_filter_preset_90" },
] as const;

function isoDay(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function presetRange(id: (typeof PRESETS)[number]["id"]): [string, string] {
  const now = new Date();
  const year = now.getFullYear();
  if (id === "this") return [`${year}-01-01`, `${year}-12-31`];
  if (id === "last") return [`${year - 1}-01-01`, `${year - 1}-12-31`];
  const back = new Date(now);
  back.setDate(back.getDate() - (id === "d30" ? 29 : 89));
  return [isoDay(back), isoDay(now)];
}

interface FilterPanelProps {
  schemaId: string;
  columns: FilterColumn[];
  labels: Record<string, string>;
  filters: BiFilter[];
  baseQuery: BiQuery | null; // the chart's current query, used to check a new filter
  valueMeasure: BiMeasure | null; // any valid measure, for the "list of values" query
  onChange: (filters: BiFilter[]) => void;
}

export default function FilterPanel({
  schemaId,
  columns,
  labels,
  filters,
  baseQuery,
  valueMeasure,
  onChange,
}: FilterPanelProps) {
  const { t, language } = useT();
  const [open, setOpen] = useState(false);
  const [col, setCol] = useState("");
  const [op, setOp] = useState<FilterOp>("eq");
  const [v1, setV1] = useState("");
  const [v2, setV2] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState<FormError>("");
  const [busy, setBusy] = useState(false);
  const [values, setValues] = useState<ValuesState | null>(null);
  const valueRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  // The newest filters and callback, read after the check finishes: a filter removed
  // meanwhile must not come back.
  const filtersRef = useRef(filters);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    filtersRef.current = filters;
    onChangeRef.current = onChange;
  });

  const column = columns.find((c) => c.column === col);
  const kind = column ? valueKind(column.type) : null;
  const ops = column ? opsForType(column.type) : [];
  const needsList = open && kind === "text" && valueMeasure !== null;
  const valuesKey = needsList ? `${schemaId}|${col}` : "";
  const vmColumn = valueMeasure?.column ?? "";
  const vmAgg = valueMeasure?.agg ?? "sum";

  // The values a person can pick for a text column: one grouped query.
  useEffect(() => {
    if (valuesKey === "") return;
    let cancelled = false;
    runQuery({
      schema: schemaId,
      measures: [{ column: vmColumn, agg: vmAgg }],
      dimensions: [col],
      limit: 1000,
    })
      .then((res) => {
        if (cancelled) return;
        const dim = res.columns.find((c) => c.role === "dimension");
        if (!dim) {
          setValues({ key: valuesKey, status: "error" });
          return;
        }
        const seen = new Set<string>();
        for (const r of res.rows) {
          const v = r[dim.name];
          if (v !== null && v !== undefined && v !== "") seen.add(String(v));
        }
        const list = Array.from(seen).sort((a, b) => a.localeCompare(b, language));
        setValues({ key: valuesKey, status: "ok", list, cut: res.truncated });
      })
      .catch(() => {
        if (!cancelled) setValues({ key: valuesKey, status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [valuesKey, schemaId, col, vmColumn, vmAgg, language]);

  const ready = values !== null && values.key === valuesKey ? values : null;
  const readyStatus = ready ? ready.status : "";

  useEffect(() => {
    if (open) dialogRef.current?.focus();
  }, [open]);

  // In a long form the value box can sit below the visible part of the dialog.
  useEffect(() => {
    if (!open || col === "") return;
    valueRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [open, col, op, readyStatus]);

  function clearValues() {
    setV1("");
    setV2("");
    setPicked([]);
    setError("");
  }

  function close() {
    setOpen(false);
    setCol("");
    setOp("eq");
    clearValues();
    setBusy(false);
  }

  function pickColumn(next: string) {
    setCol(next);
    const c = columns.find((x) => x.column === next);
    setOp(c ? opsForType(c.type)[0] : "eq");
    clearValues();
  }

  function pickOp(next: FilterOp) {
    setOp(next);
    clearValues();
  }

  function applyPreset(id: (typeof PRESETS)[number]["id"]) {
    const [from, to] = presetRange(id);
    setOp("between");
    setV1(from);
    setV2(to);
    setPicked([]);
    setError("");
  }

  const raws = op === "in" ? picked : op === "between" ? [v1, v2] : [v1];
  const filled = raws.length > 0 && raws.every((s) => s.trim() !== "");
  const made = column && filled ? makeFilter(column, op, raws) : null;
  const preview = made && "filter" in made ? made.filter : null;

  async function add() {
    if (!column || busy) return;
    const result = makeFilter(column, op, raws);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    const next = [...filters, result.filter];
    // The server has the last word on a value; a refusal shows one plain line here.
    if (baseQuery) {
      setBusy(true);
      try {
        await runQuery({ ...baseQuery, filters: next, limit: 1 });
      } catch (err) {
        setBusy(false);
        setError(err instanceof BiApiError && err.status === 422 ? "invalid" : "check");
        return;
      }
      setBusy(false);
    }
    onChangeRef.current([...filtersRef.current, result.filter]);
    close();
  }

  const atLimit = filters.length >= MAX_FILTERS;
  const tables = Array.from(new Set(columns.map((c) => c.table)));

  const errorKey =
    error === "value"
      ? "bi_filter_need_value"
      : error === "range"
        ? "bi_filter_range"
        : error === "invalid"
          ? "bi_filter_invalid"
          : "bi_filter_error";

  function valueInput(id: string, value: string, set: (v: string) => void, label?: string) {
    const update = (v: string) => {
      set(v);
      setError("");
    };
    if (kind === "bool") {
      return (
        <div role="group" aria-label={label} style={{ display: "flex", gap: 6 }}>
          <button type="button" style={pill(value === "true")} onClick={() => update("true")}>{t("bi_filter_yes")}</button>
          <button type="button" style={pill(value === "false")} onClick={() => update("false")}>{t("bi_filter_no")}</button>
        </div>
      );
    }
    return (
      <input
        id={id}
        aria-label={label}
        style={field}
        type={kind === "date" ? "date" : "number"}
        step={kind === "number" ? "any" : undefined}
        value={value}
        onChange={(e) => update(e.target.value)}
      />
    );
  }

  const showPresets = kind === "date" && ops.includes("between");

  return (
    <div>
      <style>{ANIMATION_CSS}</style>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <span style={{ fontSize: 13, fontWeight: 600 }}>{t("bi_filter_title")}</span>
        {filters.length > 0 && (
          <span
            style={{
              minWidth: 18,
              padding: "0 6px",
              textAlign: "center",
              fontSize: 11,
              lineHeight: "18px",
              borderRadius: 999,
              background: "var(--color-primary)",
              color: "#fff",
            }}
          >
            {filters.length}
          </span>
        )}
      </div>

      <button
        type="button"
        disabled={atLimit || columns.length === 0}
        onClick={() => setOpen(true)}
        style={{
          width: "100%",
          padding: "8px 10px",
          border: "1px dashed var(--color-border)",
          borderRadius: 8,
          background: "transparent",
          color: "var(--color-primary)",
          fontSize: 13,
          cursor: "pointer",
          opacity: atLimit || columns.length === 0 ? 0.5 : 1,
        }}
      >
        + {t("bi_filter_add")}
      </button>
      {atLimit && <p style={{ ...mutedText, marginTop: 6 }}>{t("bi_filter_limit")}</p>}

      {open &&
        createPortal(
          <div
            style={dialogBackdrop}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget && !busy) close();
            }}
          >
            <style>{ANIMATION_CSS}</style>
            <div
              ref={dialogRef}
              className="bi-fade"
              role="dialog"
              aria-modal="true"
              aria-labelledby="bi-filter-dialog-title"
              tabIndex={-1}
              style={dialogBox}
              onKeyDown={(e) => {
                if (e.key === "Escape" && !busy) close();
              }}
            >
              <div style={dialogHeader}>
                <span id="bi-filter-dialog-title" style={{ fontSize: 15, fontWeight: 600 }}>
                  {t("bi_filter_add")}
                </span>
                <button
                  type="button"
                  aria-label={t("bi_filter_cancel")}
                  title={t("bi_filter_cancel")}
                  onClick={close}
                  style={{
                    border: "none",
                    background: "none",
                    cursor: "pointer",
                    color: "var(--color-text-muted)",
                    fontSize: 20,
                    lineHeight: 1,
                    width: 28,
                    height: 28,
                    padding: 0,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  ×
                </button>
              </div>
              <div style={dialogBody}>
              {/* 1 — What */}
              <div>
                <span style={stepLabel}>{t("bi_filter_column")}</span>
                {tables.map((table) => (
                  <div key={table} style={{ marginBottom: 4 }}>
                    <div style={{ fontSize: 11, color: "var(--color-text-muted)", marginBottom: 4 }}>{table}</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {columns
                        .filter((c) => c.table === table)
                        .map((c) => (
                          <button
                            key={c.column}
                            type="button"
                            style={pill(c.column === col)}
                            aria-pressed={c.column === col}
                            onClick={() => pickColumn(c.column)}
                          >
                            {labels[c.column] ?? c.column}
                          </button>
                        ))}
                    </div>
                  </div>
                ))}
              </div>

              {column && (
                <>
                  {/* 2 — Condition */}
                  {ops.length > 1 && (
                    <div className="bi-fade">
                      <span style={stepLabel}>{t("bi_filter_condition")}</span>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                        {ops.map((o) => (
                          <button key={o} type="button" style={pill(o === op)} aria-pressed={o === op} onClick={() => pickOp(o)}>
                            {t(`bi_filter_op_${o}`)}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 3 — Value */}
                  <div className="bi-fade" ref={valueRef}>
                    <span style={stepLabel}>{t("bi_filter_value")}</span>

                    {showPresets && (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
                        {PRESETS.map((p) => (
                          <button key={p.id} type="button" style={pill(false)} onClick={() => applyPreset(p.id)}>
                            {t(p.key)}
                          </button>
                        ))}
                      </div>
                    )}

                    {kind === "text" ? (
                      !ready ? (
                        <p style={mutedText}>{t("bi_filter_values_loading")}</p>
                      ) : ready.status === "error" ? (
                        <p role="alert" style={{ ...mutedText, color: "var(--color-error)" }}>{t("bi_filter_values_error")}</p>
                      ) : (
                        <ValueList
                          key={`${col}-${op}`}
                          list={ready.list}
                          picked={op === "in" ? picked : v1 === "" ? [] : [v1]}
                          single={op !== "in"}
                          cut={ready.cut}
                          onToggle={(v) => {
                            setError("");
                            if (op === "in") {
                              setPicked((cur) => (cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]));
                            } else {
                              setV1(v);
                            }
                          }}
                          onClear={() => {
                            setPicked([]);
                            setV1("");
                          }}
                        />
                      )
                    ) : op === "between" ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        <div>
                          <label style={{ ...mutedText, display: "block", marginBottom: 3 }} htmlFor="bi-fv1">{t("bi_filter_from")}</label>
                          {valueInput("bi-fv1", v1, setV1)}
                        </div>
                        <div>
                          <label style={{ ...mutedText, display: "block", marginBottom: 3 }} htmlFor="bi-fv2">{t("bi_filter_to")}</label>
                          {valueInput("bi-fv2", v2, setV2)}
                        </div>
                      </div>
                    ) : (
                      valueInput("bi-fv1", v1, setV1, t("bi_filter_value"))
                    )}
                  </div>

                  {/* Preview */}
                  {preview && (
                    <div className="bi-fade">
                      <span style={stepLabel}>{t("bi_filter_preview")}</span>
                      <FilterChips filters={[preview]} labels={labels} />
                    </div>
                  )}
                </>
              )}

              </div>
              <div style={dialogFooter}>
                {error !== "" && (
                  <p role="alert" style={{ ...mutedText, fontSize: 13, color: "var(--color-error)" }}>{t(errorKey)}</p>
                )}
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <button
                    type="button"
                    onClick={add}
                    disabled={!column || !filled || busy}
                    style={{
                      padding: "8px 16px",
                      border: "none",
                      borderRadius: 6,
                      background: "var(--color-primary)",
                      color: "#fff",
                      fontSize: 13,
                      cursor: "pointer",
                      opacity: !column || !filled || busy ? 0.45 : 1,
                    }}
                  >
                    {t("bi_filter_confirm")}
                  </button>
                  <button
                    type="button"
                    onClick={close}
                    style={{ border: "none", background: "none", cursor: "pointer", fontSize: 13, color: "var(--color-text-muted)", padding: "8px 4px" }}
                  >
                    {t("bi_filter_cancel")}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
