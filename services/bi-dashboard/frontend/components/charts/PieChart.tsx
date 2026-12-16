// services/bi-dashboard/frontend/components/charts/PieChart.tsx
import ReactEChartsCore from "echarts-for-react/lib/core";
import { echarts } from "./echartsSetup";
import { useT } from "../../src/i18n/LanguageProvider";
import { chartColors, extractDimMeasure, makeFormatter } from "./chartUtils";
import TruncatedNote from "./TruncatedNote";
import type { QueryResult } from "./chartTypes";

interface PieChartProps {
  result: QueryResult;
}

export default function PieChart({ result }: PieChartProps) {
  const { t, language } = useT();
  const fmt = makeFormatter(language);
  const { labels, values } = extractDimMeasure(result, t("bi_value_unknown"));

  const data = labels.map((name, i) => ({ name, value: values[i] }));

  return (
    <>
      <ReactEChartsCore
        echarts={echarts}
        style={{ height: 280 }}
        option={{
          color: chartColors(),
          series: [
            {
              type: "pie",
              data,
              radius: ["35%", "65%"], // donut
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
      <TruncatedNote result={result} />
    </>
  );
}
