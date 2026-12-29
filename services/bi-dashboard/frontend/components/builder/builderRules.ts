// services/bi-dashboard/frontend/components/builder/builderRules.ts
// Which columns the builder offers (bi_api_contract.md Section 3) and which
// chart types accept which breakdowns (Section 7). Pure functions, no React.

import type {
  Aggregate,
  BiFilter,
  BiQuery,
  ChartType,
  DateGrain,
  FilterOp,
  Scalar,
  Widget,
  WidgetLayout,
} from "../../api/biTypes";
import type { CanonicalType, WarehouseSchema } from "../../api/warehouseTypes";

export const MAX_WIDGETS = 20;
export const MAX_TITLE = 100;
export const MAX_FILTERS = 20; // contract Section 3: 0 to 20 per query
export const MAX_IN_VALUES = 1000; // contract: "in" takes 1 to 1000 values

export interface MeasureOption {
  id: string; // "sum(fact_orders.amount)"
  column: string; // "fact_orders.amount"
  agg: Aggregate;
  orders: boolean; // count of the fact's business key: "Number of orders"
}

export interface DimensionOption {
  column: string; // "dim_customer.city"
  table: string; // "dim_customer"
  name: string; // "city"
  key: boolean; // a business key (an id, not a label people read)
}

export interface FilterColumn {
  column: string; // "dim_customer.city"
  table: string;
  name: string;
  type: CanonicalType;
}

export interface WidgetDraft {
  id: string;
  title: string;
  chart_type: ChartType;
  measure: string; // MeasureOption.id
  dimension: string; // "" or a table-qualified column
  date_grain: DateGrain | "";
  filters: BiFilter[]; // always complete: the panel only adds a finished filter
  layout: WidgetLayout;
}

export interface Options {
  measures: MeasureOption[];
  dimensions: DimensionOption[];
  canGrain: boolean;
}

const MEASURE_AGGS: Aggregate[] = ["sum", "avg", "min", "max"];
const DIMENSION_ROLES = [
  "business_key",
  "attribute",
  "tracked_attribute",
  "date_part",
];

// Section 3, "As a measure": a fact measure takes sum, avg, min and max; the
// fact's business key takes count only. Nothing else is offered.
export function listMeasures(schema: WarehouseSchema): MeasureOption[] {
  const aggregates: MeasureOption[] = [];
  const counts: MeasureOption[] = [];
  for (const tbl of schema.tables) {
    if (tbl.role !== "fact") continue;
    for (const c of tbl.columns) {
      const column = `${tbl.name}.${c.name}`;
      if (c.role === "measure") {
        for (const agg of MEASURE_AGGS) {
          aggregates.push({ id: `${agg}(${column})`, column, agg, orders: false });
        }
      } else if (c.role === "business_key") {
        counts.push({ id: `count(${column})`, column, agg: "count", orders: true });
      }
    }
  }
  return [...aggregates, ...counts];
}

// Section 3, "As a dimension": business keys (fact and dimensions), attributes,
// tracked attributes and date parts. Keys that only join tables are never offered.
export function listDimensions(schema: WarehouseSchema): DimensionOption[] {
  const out: DimensionOption[] = [];
  for (const tbl of schema.tables) {
    for (const c of tbl.columns) {
      if (!DIMENSION_ROLES.includes(c.role)) continue;
      out.push({
        column: `${tbl.name}.${c.name}`,
        table: tbl.name,
        name: c.name,
        key: c.role === "business_key",
      });
    }
  }
  return out;
}

// Section 4: date_grain needs exactly one derived date dimension.
export function hasDateGrain(schema: WarehouseSchema): boolean {
  return (
    schema.tables.filter((t) => t.derived_from?.kind === "date").length === 1
  );
}

export function optionsFor(schema: WarehouseSchema | undefined): Options {
  if (!schema) return { measures: [], dimensions: [], canGrain: false };
  return {
    measures: listMeasures(schema),
    dimensions: listDimensions(schema),
    canGrain: hasDateGrain(schema),
  };
}

// ─── Filters (M9W32T7) ───────────────────────────────────────────────────────

// Section 3, "In a filter": fact measures, business keys, attributes, tracked
// attributes and date parts. Binary and JSON columns cannot be compared in plain words.
const FILTER_ROLES = [...DIMENSION_ROLES, "measure"];

export function listFilterColumns(schema: WarehouseSchema | undefined): FilterColumn[] {
  if (!schema) return [];
  const out: FilterColumn[] = [];
  for (const tbl of schema.tables) {
    for (const c of tbl.columns) {
      if (!FILTER_ROLES.includes(c.role)) continue;
      if (c.canonical_type === "JSON" || c.canonical_type === "BINARY") continue;
      out.push({
        column: `${tbl.name}.${c.name}`,
        table: tbl.name,
        name: c.name,
        type: c.canonical_type,
      });
    }
  }
  return out;
}

export type ValueKind = "text" | "bool" | "number" | "date";

export function valueKind(type: CanonicalType): ValueKind {
  switch (type) {
    case "INTEGER":
    case "BIGINT":
    case "DECIMAL":
      return "number";
    case "BOOLEAN":
      return "bool";
    case "DATE":
    case "TIMESTAMP":
      return "date";
    default:
      return "text";
  }
}

// Plain-word conditions per column type: "is", "is one of", "between",
// "at least", "at most". A timestamp is never matched with "is" (a whole day is
// not one instant), so it gets the range conditions only.
export function opsForType(type: CanonicalType): FilterOp[] {
  switch (valueKind(type)) {
    case "text":
      return ["eq", "in"];
    case "bool":
      return ["eq"];
    case "number":
      return ["eq", "between", "gte", "lte"];
    default:
      return type === "TIMESTAMP" ? ["between", "gte", "lte"] : ["eq", "between", "gte", "lte"];
  }
}

export type FilterResult =
  | { filter: BiFilter }
  | { error: "value" | "range" };

// Turns what the person typed or picked into a typed filter (contract:
// a number for numeric columns, "YYYY-MM-DD" for DATE, ISO 8601 for TIMESTAMP).
export function makeFilter(col: FilterColumn, op: FilterOp, raws: string[]): FilterResult {
  const cleaned = raws.map((s) => s.trim());
  if (cleaned.length === 0 || cleaned.some((s) => s === "")) return { error: "value" };
  const kind = valueKind(col.type);

  const parse = (s: string, endOfDay: boolean): Scalar | null => {
    if (kind === "number") {
      const n = Number(s);
      return Number.isFinite(n) ? n : null;
    }
    if (kind === "bool") return s === "true";
    if (col.type === "TIMESTAMP") return endOfDay ? `${s}T23:59:59` : `${s}T00:00:00`;
    return s;
  };

  if (op === "between") {
    if (cleaned.length !== 2) return { error: "value" };
    const lo = parse(cleaned[0], false);
    const hi = parse(cleaned[1], true);
    if (lo === null || hi === null) return { error: "value" };
    const inverted = kind === "number" ? Number(lo) > Number(hi) : String(lo) > String(hi);
    if (inverted) return { error: "range" };
    return { filter: { column: col.column, op, value: [lo, hi] } };
  }

  if (op === "in") {
    if (cleaned.length > MAX_IN_VALUES) return { error: "value" };
    const values: Scalar[] = [];
    for (const s of cleaned) {
      const v = parse(s, false);
      if (v === null) return { error: "value" };
      values.push(v);
    }
    return { filter: { column: col.column, op, value: values } };
  }

  const v = parse(cleaned[0], op === "lte");
  if (v === null) return { error: "value" };
  return { filter: { column: col.column, op, value: v } };
}

// Short labels: the column name, or "table.column" when two columns share a name
// (fact_orders.id and dim_customer.id).
export function shortLabels(columns: string[]): Record<string, string> {
  const name = (q: string) => q.replace(/^.*\./, "");
  const count: Record<string, number> = {};
  for (const c of columns) count[name(c)] = (count[name(c)] ?? 0) + 1;
  const out: Record<string, string> = {};
  for (const c of columns) out[c] = count[name(c)] > 1 ? c : name(c);
  return out;
}

export function defaultLayout(index: number): WidgetLayout {
  return { x: (index % 2) * 6, y: Math.floor(index / 2) * 4, w: 6, h: 4 };
}

function defaultDimension(opts: Options): string {
  const readable = opts.dimensions.find((d) => !d.key);
  return (readable ?? opts.dimensions[0])?.column ?? "";
}

// Section 7: bar, line and pie need exactly one dimension or a date grain.
function needsOneBreakdown(type: ChartType): boolean {
  return type === "bar" || type === "line" || type === "pie";
}

export function newDraft(
  id: string,
  index: number,
  measure: string,
  opts: Options,
): WidgetDraft {
  const dimension = defaultDimension(opts);
  return {
    id,
    title: "",
    chart_type: dimension ? "bar" : "kpi",
    measure,
    dimension,
    date_grain: "",
    filters: [],
    layout: defaultLayout(index),
  };
}

// Changing the chart type keeps the draft valid for the new type.
export function withChartType(
  d: WidgetDraft,
  type: ChartType,
  opts: Options,
): WidgetDraft {
  const next = { ...d, chart_type: type };
  if (type === "kpi") return { ...next, dimension: "", date_grain: "" };
  if (!needsOneBreakdown(type)) return next; // table: anything goes
  const hasDim = next.dimension !== "";
  const hasGrain = next.date_grain !== "";
  if (hasDim && hasGrain) {
    return type === "line"
      ? { ...next, dimension: "" }
      : { ...next, date_grain: "" };
  }
  if (!hasDim && !hasGrain) {
    if (type === "line" && opts.canGrain) return { ...next, date_grain: "month" };
    return { ...next, dimension: defaultDimension(opts) };
  }
  return next;
}

export function withDimension(d: WidgetDraft, column: string): WidgetDraft {
  if (needsOneBreakdown(d.chart_type) && column !== "") {
    return { ...d, dimension: column, date_grain: "" };
  }
  return { ...d, dimension: column };
}

export function withGrain(d: WidgetDraft, grain: DateGrain | ""): WidgetDraft {
  if (needsOneBreakdown(d.chart_type) && grain !== "") {
    return { ...d, date_grain: grain, dimension: "" };
  }
  return { ...d, date_grain: grain };
}

// A draft that cannot be sent as a valid query yet.
export function isIncomplete(d: WidgetDraft, opts: Options): boolean {
  if (!opts.measures.some((m) => m.id === d.measure)) return true;
  if (needsOneBreakdown(d.chart_type)) {
    return (d.dimension !== "") === (d.date_grain !== "");
  }
  return false;
}

export function buildQuery(
  schemaId: string,
  d: WidgetDraft,
  opts: Options,
): BiQuery | null {
  const m = opts.measures.find((x) => x.id === d.measure);
  if (!m || isIncomplete(d, opts)) return null;
  const q: BiQuery = {
    schema: schemaId,
    measures: [{ column: m.column, agg: m.agg }],
  };
  if (d.chart_type !== "kpi") {
    if (d.dimension) q.dimensions = [d.dimension];
    if (d.date_grain) q.date_grain = d.date_grain;
  }
  if (d.filters.length > 0) q.filters = d.filters;
  return q;
}

// ─── Saved dashboards (M9W31T12) ─────────────────────────────────────────────

// A saved chart becomes an editable draft again. The measure id has the same
// shape listMeasures() builds: "sum(fact_orders.amount)".
export function widgetToDraft(w: Widget): WidgetDraft {
  const m = w.query.measures[0];
  return {
    id: w.id,
    title: w.title,
    chart_type: w.chart_type,
    measure: m ? `${m.agg}(${m.column})` : "",
    dimension: w.query.dimensions?.[0] ?? "",
    date_grain: w.query.date_grain ?? "",
    filters: w.query.filters ?? [],
    layout: w.layout,
  };
}

// A complete draft becomes a chart to save. The title is never empty
// (contract Section 7: 1 to 100 characters).
export function draftToWidget(
  d: WidgetDraft,
  query: BiQuery,
  title: string,
): Widget {
  return {
    id: d.id,
    title: title.slice(0, MAX_TITLE),
    chart_type: d.chart_type,
    query,
    layout: d.layout,
  };
}
