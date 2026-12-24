// services/bi-dashboard/frontend/components/builder/LiveWidget.tsx
// Runs one widget's query on the live API (POST /bi/query) and draws the result.

import { useEffect, useState } from "react";
import { useT } from "../../src/i18n/LanguageProvider";
import { runQuery, BiApiError } from "../../api/biClient";
import {
  BarChart,
  LineChart,
  PieChart,
  KpiTile,
  TableChart,
} from "../charts";
import type { BiQuery, ChartType, QueryResult } from "../../api/biTypes";

interface LiveWidgetProps {
  chartType: ChartType;
  query: BiQuery;
  label: string;
}

// The key of the query a state belongs to, so a stale answer is never drawn.
type State =
  | { key: string; status: "ok"; result: QueryResult }
  | { key: string; status: "error"; timeout: boolean };

const message: React.CSSProperties = { margin: 0, fontSize: 13 };

export default function LiveWidget({ chartType, query, label }: LiveWidgetProps) {
  const { t } = useT();
  const key = JSON.stringify(query);
  const [state, setState] = useState<State | null>(null);

  useEffect(() => {
    let cancelled = false;
    runQuery(JSON.parse(key) as BiQuery)
      .then((result) => {
        if (!cancelled) setState({ key, status: "ok", result });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const timeout = err instanceof BiApiError && err.status === 504;
        setState({ key, status: "error", timeout });
      });
    return () => {
      cancelled = true;
    };
  }, [key]);

  if (!state || state.key !== key) {
    return <p style={{ ...message, color: "var(--color-text-muted)" }}>{t("chart_loading")}</p>;
  }

  if (state.status === "error") {
    return (
      <p role="alert" style={{ ...message, color: "var(--color-error)" }}>
        {state.timeout ? t("bi_error_timeout") : t("bi_error_generic")}
      </p>
    );
  }

  const { result } = state;
  if (result.rows.length === 0) {
    return <p style={{ ...message, color: "var(--color-text-muted)" }}>{t("chart_empty")}</p>;
  }

  switch (chartType) {
    case "bar":
      return <BarChart result={result} measureLabel={label} />;
    case "line":
      return <LineChart result={result} measureLabel={label} />;
    case "pie":
      return <PieChart result={result} />;
    case "kpi":
      return <KpiTile result={result} measureLabel={label} />;
    default:
      return <TableChart result={result} label={label} />;
  }
}
