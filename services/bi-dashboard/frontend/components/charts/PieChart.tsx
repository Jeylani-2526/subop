// services/bi-dashboard/frontend/components/charts/PieChart.tsx
import ReactECharts from "echarts-for-react";
import { useT } from "../../src/i18n/LanguageProvider";
import { chartColors, extractDimMeasure, makeFormatter } from "./chartUtils";
import type { QueryResult } from "./chartTypes";

interface PieChartProps {
  result: QueryResult;
}

export default function PieChart({ result }: PieChartProps) {
  const { language } = useT();
  const fmt = makeFormatter(language);
  const { labels, values } = extractDimMeasure(result);

  const data = labels.map((name, i) => ({ name, value: values[i] }));

  return (
    <ReactECharts
      style={{ height: 280 }}
      option={{
        color: chartColors(),
        series: [
          {
            type: "pie",
            data,
            radius: ["35%", "65%"], // donut görünümü
            label: {
              formatter: ({ name, percent }: { name: string; percent: number }) =>
                `${name}\n${percent.toFixed(1)}%`,
              fontSize: 12,
            },
          },
        ],
        tooltip: {
          formatter: ({ name, value }: { name: string; value: number }) =>
            `${name}: <b>${fmt.format(value)}</b>`,
        },
        legend: {
          orient: "horizontal",
          bottom: 0,
          textStyle: { fontSize: 12 },
        },
      }}
    />
  );
}
