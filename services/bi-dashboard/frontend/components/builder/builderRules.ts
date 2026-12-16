// services/bi-dashboard/frontend/components/builder/builderRules.ts
// Which columns the builder offers (bi_api_contract.md Section 3) and which
// chart types accept which breakdowns (Section 7). Pure functions, no React.

import type {
  Aggregate,
  BiQuery,
  ChartType,
  DateGrain,
  WidgetLayout,
} from "../../api/biTypes";
import type { WarehouseSchema } from "../../api/warehouseTypes";

export const MAX_WIDGETS = 20;
export const MAX_TITLE = 100;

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

export interface WidgetDraft {
  id: string;
  title: string;
  chart_type: ChartType;
  measure: string; // MeasureOption.id
  dimension: string; // "" or a table-qualified column
  date_grain: DateGrain | "";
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
  return q;
}
