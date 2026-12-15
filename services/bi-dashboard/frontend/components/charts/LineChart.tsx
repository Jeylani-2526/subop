// services/bi-dashboard/frontend/components/charts/LineChart.tsx
import ReactEChartsCore from "echarts-for-react/lib/core";
import { echarts } from "./echartsSetup";
import { useT } from "../../src/i18n/LanguageProvider";
import { cssVar, chartColors, extractDimMeasure, makeFormatter } from "./chartUtils";
import TruncatedNote from "./TruncatedNote";
import type { QueryResult } from "./chartTypes";

interface LineChartProps {
  result: QueryResult;
  measureLabel?: string;
}

export default function LineChart({ result, measureLabel }: LineChartProps) {
  const { t, language } = useT();
  const fmt = makeFormatter(language);
  const { labels, values } = extractDimMeasure(result, t("bi_value_unknown"));
  const color = cssVar("--color-primary") || "#1b3a6b";

  return (
    <>
      <ReactEChartsCore
        echarts={echarts}
        style={{ height: 280 }}
        option={{
          color: chartColors(),
          xAxis: {
            type: "category",
            data: labels,
            axisLabel: {
              color: cssVar("--color-text-muted") || "#6b7280",
              fontSize: 12,
            },
            axisLine: { lineStyle: { color: cssVar("--color-border") || "#dde4ee" } },
          },
          yAxis: {
            type: "value",
            axisLabel: {
              formatter: (val: number) => fmt.format(val),
              color: cssVar("--color-text-muted") || "#6b7280",
              fontSize: 12,
            },
            splitLine: {
              lineStyle: { color: cssVar("--color-border") || "#dde4ee" },
            },
          },
          series: [
            {
              type: "line",
              data: values,
              name: measureLabel ?? "",
              smooth: true,
              lineStyle: { color, width: 2 },
              itemStyle: { color },
              areaStyle: { color: "rgba(27,58,107,0.08)" },
              symbol: "circle",
              symbolSize: 6,
            },
          ],
          tooltip: {
            trigger: "axis",
            formatter: (params: { name: string; value: number }[]) =>
              `${params[0].name}: <b>${fmt.format(params[0].value)}</b>`,
          },
          grid: { left: 48, right: 16, top: 16, bottom: 32, containLabel: false },
        }}
      />
      <TruncatedNote result={result} />
    </>
  );
}
