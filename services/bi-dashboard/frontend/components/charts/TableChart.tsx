// services/bi-dashboard/frontend/components/charts/TableChart.tsx
// Any valid query result as a table. Measures use the active-language number
// format; a missing (null) value shows "Unknown". Headers are plain phrases
// (contract Section 10): the measure column takes the caller's label, a
// dimension column drops its table prefix.
import { useT } from "../../src/i18n/LanguageProvider";
import { makeFormatter } from "./chartUtils";
import TruncatedNote from "./TruncatedNote";
import type { QueryColumn, QueryResult, QueryRow } from "./chartTypes";

interface TableChartProps {
  result: QueryResult;
  label?: string; // header of the measure column, e.g. "Total of amount"
}

const shortName = (name: string) => name.replace(/^.*\./, "");

export default function TableChart({ result, label }: TableChartProps) {
  const { t, language } = useT();
  const fmt = makeFormatter(language);
  const unknown = t("bi_value_unknown");

  const firstMeasure = result.columns.find((c) => c.role === "measure");

  function headerText(c: QueryColumn): string {
    if (c.role === "measure") return label && c === firstMeasure ? label : c.name;
    if (c.role === "date") return c.name;
    const short = shortName(c.name);
    const clash =
      result.columns.filter(
        (x) => x.role !== "measure" && x.role !== "date" && shortName(x.name) === short,
      ).length > 1;
    return clash ? c.name : short;
  }

  function cellText(col: QueryColumn, row: QueryRow): string {
    const v = row[col.name];
    if (v === null || v === undefined) return unknown;
    if (col.role === "measure" && typeof v === "number") return fmt.format(v);
    return String(v);
  }

  const cellStyle = {
    padding: "8px 12px",
    borderBottom: "1px solid var(--color-border)",
    fontSize: 13,
  } as const;

  return (
    <div>
      <div style={{ maxHeight: 280, overflow: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              {result.columns.map((c) => (
                <th
                  key={c.name}
                  style={{
                    ...cellStyle,
                    textAlign: c.role === "measure" ? "right" : "left",
                    color: "var(--color-text-muted)",
                    fontWeight: 600,
                    position: "sticky",
                    top: 0,
                    background: "var(--color-surface, #fff)",
                  }}
                >
                  {headerText(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {result.rows.map((row, i) => (
              <tr key={i}>
                {result.columns.map((c) => (
                  <td
                    key={c.name}
                    style={{
                      ...cellStyle,
                      textAlign: c.role === "measure" ? "right" : "left",
                    }}
                  >
                    {cellText(c, row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <TruncatedNote result={result} />
    </div>
  );
}
