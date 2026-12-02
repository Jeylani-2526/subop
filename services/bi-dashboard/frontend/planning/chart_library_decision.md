# Chart Library Decision — M9W30T6

| Library        | Version installed | React wrapper         |
| -------------- | ----------------- | --------------------- |
| Chart.js       | 4.x               | react-chartjs-2 4.x   |
| Apache ECharts | 6.1.0             | echarts-for-react 3.x |

Both were spiked with the same bar, line and pie charts using `demo_orders_star` data shape (city × amount, month × order count). Token values read from `index.css` via `getComputedStyle`.

---

## Scoring (1 = poor, 3 = good)

| Criterion                                        | Chart.js | ECharts | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------ | -------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Theming from index.css tokens**             | 2        | 3       | Chart.js accepts colour strings per-dataset; every component must call `cssVar()` manually and re-pass values on each render. ECharts accepts a global `color[]` array and a `theme` object at instance level — one call themes all charts, including axis and grid lines.                                                                                                                                                                                                      |
| **2. Turkish number format (Intl.NumberFormat)** | 2        | 3       | Chart.js tick `callback` and tooltip `callback` both work but require a formatter function on every axis and tooltip block. ECharts `axisLabel.formatter` and `tooltip.formatter` accept a function too — same effort. Turkish `1.234,5` format comes from `Intl.NumberFormat("tr-TR")` in `makeFormatter()` — this is where the formatting actually happens. ECharts `registerLocale` translates interface text (month names, weekday abbreviations etc.), not number formats. |
| **3. PNG export for PDF**                        | 2        | 3       | Chart.js: `canvas.toDataURL()` via a DOM ref — works, but needs a `ref` on each chart and a manual DOM lookup. ECharts: `instance.getDataURL({ type: "png", pixelRatio: 2 })` on the ECharts instance — a first-class browser API, no DOM access needed, and `pixelRatio: 2` gives retina output. Note: `getDataURL()` is browser-only; the Week 32 export contract will decide how the Python backend obtains chart images.                                                    |
| **4. Bundle size (npm run build)**               | 3        | 2       | Chart.js (tree-shakeable since v3) added ~65 KB gzip to the bundle with only Bar/Line/Pie registered. ECharts added ~185 KB gzip for the same charts (even with `echarts/core` import). Chart.js wins clearly here.                                                                                                                                                                                                                                                             |
| **5. TypeScript types**                          | 2        | 3       | `react-chartjs-2` types are good but `ChartOptions` generics are verbose and `callback` parameter types require casts (`ctx.parsed.y as number`). ECharts types in `echarts-for-react` are simpler: the `option` prop is typed as `EChartsOption`, formatter functions receive typed parameters, and there are no register calls to type.                                                                                                                                       |

**Totals: Chart.js 11 / 15 — ECharts 14 / 15**

---

## Decision: Apache ECharts ✅

**Rationale:**

ECharts wins on 4 of 5 criteria. The only loss is bundle size (+120 KB gzip over Chart.js), but SUBOP's dashboard is an internal tool, not a public page — a one-time load cost is acceptable. The gains are concrete:

- **Theming:** one `color[]` array and a theme object styles every chart; no per-component `cssVar()` calls.
- **Turkish format:** `Intl.NumberFormat("tr-TR")` in `makeFormatter()` handles `1.234,5` formatting; `echarts.registerLocale("TR", trLocale)` additionally translates interface text (month names etc.).
- **PNG export:** `instance.getDataURL()` is a first-class browser API; the Week 32 export contract will decide how the Python backend obtains chart images.
- **TypeScript:** `EChartsOption` is a single, well-typed prop; no register boilerplate, no cast-heavy callbacks.

Chart.js was not ruled out on principle — if bundle size becomes a concern in M10+, switching costs one folder (`components/charts/`) because pages never import the library directly.

---

## Action

1. Keep `echarts` and `echarts-for-react` in `package.json`.
2. Remove `chart.js` and `react-chartjs-2`: `npm uninstall chart.js react-chartjs-2`
3. Delete spike branch after this file is committed to `docs/planning/` (or `frontend/planning/`).
4. Register locale once in `src/main.tsx`:
   ```ts
   import * as echarts from "echarts/core";
   import trLocale from "echarts/lib/i18n/langTR";
   echarts.registerLocale("TR", trLocale);
   ```
5. T7 wraps every chart in `components/charts/` — pages never import `echarts` directly.
