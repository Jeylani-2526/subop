// services/bi-dashboard/frontend/components/charts/BarChart.tsx
import ReactECharts from "echarts-for-react";
import { useT } from "../../src/i18n/LanguageProvider";
import { cssVar, chartColors, extractDimMeasure, makeFormatter } from "./chartUtils";
import type { QueryResult } from "./chartTypes";

interface BarChartProps {
  result: QueryResult;
  measureLabel?: string;
}

export default function BarChart({ result, measureLabel }: BarChartProps) {
  const { language } = useT();
  const fmt = makeFormatter(language);
  const { labels, values } = extractDimMeasure(result);
  const color = chartColors()[1]; // --color-secondary

  return (
    <ReactECharts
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
            type: "bar",
            data: values,
            name: measureLabel ?? "",
            itemStyle: {
              color,
              borderRadius: [4, 4, 0, 0],
            },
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
  );
}
