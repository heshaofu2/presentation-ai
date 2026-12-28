"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { useSampleLocale } from "@/i18n/use-sample-locale";
import en from "@/i18n/messages/samples-en.json";
import zh from "@/i18n/messages/samples-zh-CN.json";
import { ColumnItemPlugin, ColumnPlugin } from "@platejs/layout/react";
import { KEYS, type TElement, type TText } from "platejs";

import {
  ANTV_INFOGRAPHIC,
  AREA_CHART_ELEMENT,
  ARROW_LIST,
  ARROW_LIST_ITEM,
  BAR_CHART_ELEMENT,
  BEFORE_AFTER_GROUP,
  BEFORE_AFTER_SIDE,
  BOX_GROUP,
  BOX_ITEM,
  BOX_PLOT_CHART_ELEMENT,
  BUBBLE_CHART_ELEMENT,
  BULLET_GROUP,
  BULLET_ITEM,
  BUTTON_ELEMENT,
  CANDLESTICK_CHART_ELEMENT,
  CHORD_CHART_ELEMENT,
  CIRCULAR_GRID_GROUP,
  CIRCULAR_GRID_ITEM,
  COMPARE_GROUP,
  COMPARE_SIDE,
  COMPOSED_CHART_ELEMENT,
  CONE_FUNNEL_CHART_ELEMENT,
  CONNECTED_CIRCLES_GROUP,
  CONNECTED_CIRCLES_ITEM,
  CONS_ITEM,
  CONTRIBUTOR_ELEMENT,
  CYCLE_GROUP,
  CYCLE_ITEM,
  DEFAULT_CHART_DATA,
  DONUT_CHART_ELEMENT,
  FUNNEL_CHART_ELEMENT,
  HEATMAP_CHART_ELEMENT,
  HISTOGRAM_CHART_ELEMENT,
  ICON_LIST,
  ICON_LIST_ITEM,
  LABEL_ELEMENT,
  LINE_CHART_ELEMENT,
  LINEAR_GAUGE_ELEMENT,
  NIGHTINGALE_CHART_ELEMENT,
  OHLC_CHART_ELEMENT,
  PIE_CHART_ELEMENT,
  PRESENTATION_TITLE_ELEMENT,
  PROS_CONS_GROUP,
  PROS_ITEM,
  PYRAMID_CHART_ELEMENT,
  PYRAMID_GROUP,
  PYRAMID_ITEM,
  QUOTE_ELEMENT,
  RADAR_CHART_ELEMENT,
  RADIAL_BAR_CHART_ELEMENT,
  RADIAL_COLUMN_CHART_ELEMENT,
  RADIAL_GAUGE_ELEMENT,
  RANGE_AREA_CHART_ELEMENT,
  RANGE_BAR_CHART_ELEMENT,
  SANKEY_CHART_ELEMENT,
  SCATTER_CHART_ELEMENT,
  SEQUENCE_ARROW_GROUP,
  SEQUENCE_ARROW_ITEM,
  SLOPE_GROUP,
  SLOPE_ITEM,
  SNAKE_GROUP,
  SNAKE_ITEM,
  STAIR_ITEM,
  STAIRCASE_GROUP,
  STATS_GROUP,
  STATS_ITEM,
  STEPS_GROUP,
  STEPS_ITEM,
  SUNBURST_CHART_ELEMENT,
  TIMELINE_GROUP,
  TIMELINE_ITEM,
  TREEMAP_CHART_ELEMENT,
  WATERFALL_CHART_ELEMENT,
} from "@/components/notebook/presentation/editor/lib";
import { CALLOUT_VARIANTS } from "@/components/plate/ui/callout-variants";

export type PaletteItem = {
  category?: string;
  description?: string;
  key: string;
  label: string;
  node: TElement;
};

const text = (value: string): TText => ({ text: value }) as const;

const paragraph = (children: Array<TElement | TText> = [text("")]): TElement =>
  ({ type: KEYS.p, children }) as unknown as TElement;

const h3 = (content: string): TElement =>
  ({ type: "h3", children: [text(content)] }) as unknown as TElement;

const h4 = (content: string): TElement =>
  ({ type: "h4", children: [text(content)] }) as unknown as TElement;

const heading = (
  type: "h1" | "h2" | "h3" | "h4" | "h5" | "h6",
  content: string,
): TElement => ({ type, children: [text(content)] }) as unknown as TElement;

const codeBlock = (code: string, language = "tsx"): TElement => {
  const lines = code
    .split("\n")
    .map((l) => ({ type: KEYS.codeLine, children: [text(l)] }));
  return {
    type: KEYS.codeBlock,
    lang: language,
    children: lines as unknown as TElement["children"],
  } as unknown as TElement;
};

const callout = (
  icon: string,
  bg: string,
  content: string,
  variant: string,
): TElement =>
  ({
    type: KEYS.callout,
    alignment: "left",
    icon,
    backgroundColor: bg,
    variant,
    children: [paragraph([text(content)])],
  }) as unknown as TElement;

const _table = (headers: string[], rows: string[][]): TElement =>
  ({
    type: KEYS.table,
    children: [
      {
        type: KEYS.tr,
        children: headers.map((h) => ({
          type: KEYS.td,
          header: true,
          children: [paragraph([text(h)])],
        })),
      },
      ...rows.map((r) => ({
        type: KEYS.tr,
        children: r.map((c) => ({
          type: KEYS.td,
          children: [paragraph([text(c)])],
        })),
      })),
    ],
  }) as unknown as TElement;

const blankTable = (rows: number, cols: number): TElement =>
  ({
    type: KEYS.table,
    children: Array.from({ length: rows }, () => ({
      type: KEYS.tr,
      children: Array.from({ length: cols }, () => ({
        type: KEYS.td,
        children: [paragraph()],
      })),
    })),
  }) as unknown as TElement;

const columns = (cols: Array<{ title: string; body: string[] }>): TElement =>
  ({
    type: ColumnPlugin.key,
    children: cols.map((c) => ({
      type: ColumnItemPlugin.key,
      width: "M",
      children: [h3(c.title), ...c.body.map((b) => paragraph([text(b)]))],
    })),
  }) as unknown as TElement;

const simple = {
  hr: (): TElement =>
    ({ type: KEYS.hr, children: [{ text: "" }] }) as unknown as TElement,
  toc: (): TElement =>
    ({ type: KEYS.toc, children: [{ text: "" }] }) as unknown as TElement,
  blockquote: (content: string): TElement =>
    ({
      type: KEYS.blockquote,
      children: [paragraph([text(content)])],
    }) as unknown as TElement,
};

const listBlock = (
  listStyleType: typeof KEYS.ul | typeof KEYS.ol | typeof KEYS.listTodo,
  content: string,
): TElement =>
  ({
    type: KEYS.p,
    indent: 1,
    listStyleType,
    children: [text(content)],
  }) as unknown as TElement;

// ============================================================================
// HELPER FUNCTIONS - List & Group Builders
// ============================================================================

const createList = (
  type: string,
  itemType: string,
  items: Array<{ heading?: string; content: string }>,
): TElement =>
  ({
    type,
    ...(type === BULLET_GROUP && { columnSize: "md" }), // Add default columnSize for bullet groups
    children: items.map((item) => ({
      type: itemType,
      children: item.heading
        ? [h4(item.heading), paragraph([text(item.content)])]
        : [paragraph([text(item.content)])],
    })),
  }) as unknown as TElement;

const createIconListItem = (iconName: string, content: string) => ({
  type: ICON_LIST_ITEM,
  icon: iconName,
  children: [paragraph([text(content)])],
});

const createBoxItem = (title: string, content: string) => ({
  type: BOX_ITEM,
  children: [h3(title), paragraph([text(content)])],
});

const createCompareSide = (
  title: string,
  items: string[],
  type: typeof COMPARE_SIDE | typeof BEFORE_AFTER_SIDE = COMPARE_SIDE,
) => ({
  type,
  children: [h3(title), ...items.map((item) => paragraph([text(item)]))],
});

const createDiagramItem = (type: string, title: string, content: string) => ({
  type,
  children: [h3(title), paragraph([text(content)])],
});

const createDiagramTitleItem = (type: string, title: string) => ({
  type,
  children: [h3(title)],
});

const createStatsItem = (stat: string, label: string) => ({
  type: STATS_ITEM,
  stat,
  children: [paragraph([text(label)])],
});

// ============================================================================
// CHART BUILDERS
// ============================================================================

// Helper to create a chart node with disableAnimation
const createChartNode = (
  type: string,
  data: unknown,
  options?: Record<string, unknown>,
): TElement =>
  ({
    type,
    data,
    disableAnimation: false,
    ...options,
    children: [{ text: "" }],
  }) as unknown as TElement;

type Translate = (key: string) => string;

export function usePaletteItems(build: (t: Translate, sample: typeof en) => PaletteItem[]) {
  const t = useTranslations("palette");
  const sample = useSampleLocale() === "zh-CN" ? zh : en;
  return useMemo(() => build(t, sample), [build, t, sample]);
}

export const chartItems = (t: Translate, sample: typeof en): PaletteItem[] => [
  {
    key: "chart-pie",
    label: t("pieChart"),
    node: createChartNode(PIE_CHART_ELEMENT, [
      { label: sample.enterprise, value: 42 },
      { label: sample.smallBusiness, value: 28 },
      { label: sample.midMarket, value: 18 },
      { label: sample.consumer, value: 8 },
      { label: sample.government, value: 4 },
    ]),
  },
  // Donut Chart - dedicated donut type
  {
    key: "chart-donut",
    label: t("donutChart"),
    node: createChartNode(DONUT_CHART_ELEMENT, [
      { label: sample.completed, value: 65 },
      { label: sample.inProgress, value: 20 },
      { label: sample.pending, value: 10 },
      { label: sample.cancelled, value: 5 },
    ]),
  },
  // Bar Chart - with more data points
  {
    key: "chart-bar",
    label: t("barChart"),
    node: createChartNode(BAR_CHART_ELEMENT, [
      { label: "Q1 2023", value: 320 },
      { label: "Q2 2023", value: 410 },
      { label: "Q3 2023", value: 570 },
      { label: "Q4 2023", value: 680 },
      { label: "Q1 2024", value: 720 },
      { label: "Q2 2024", value: 850 },
      { label: "Q3 2024", value: 920 },
      { label: "Q4 2024", value: 1050 },
    ]),
  },
  // Line Chart - with more data points
  {
    key: "chart-line",
    label: t("lineChart"),
    node: createChartNode(LINE_CHART_ELEMENT, [
      { name: sample.jan, value: 120 },
      { name: sample.feb, value: 190 },
      { name: sample.mar, value: 170 },
      { name: sample.apr, value: 230 },
      { name: sample.may, value: 290 },
      { name: sample.jun, value: 310 },
      { name: sample.jul, value: 280 },
      { name: sample.aug, value: 350 },
      { name: sample.sep, value: 420 },
      { name: sample.oct, value: 390 },
      { name: sample.nov, value: 450 },
      { name: sample.dec, value: 520 },
    ]),
  },
  // Area Chart - with gradient fill
  {
    key: "chart-area",
    label: t("areaChart"),
    node: createChartNode(AREA_CHART_ELEMENT, [
      { name: sample.week1, value: 1200 },
      { name: sample.week2, value: 1900 },
      { name: sample.week3, value: 1700 },
      { name: sample.week4, value: 2300 },
      { name: sample.week5, value: 2900 },
      { name: sample.week6, value: 3100 },
      { name: sample.week7, value: 2800 },
      { name: sample.week8, value: 3500 },
    ]),
  },
  // Scatter Chart - with X/Y coordinates
  {
    key: "chart-scatter",
    label: t("scatterChart"),
    node: createChartNode(SCATTER_CHART_ELEMENT, [
      { x: 10, y: 30 },
      { x: 25, y: 45 },
      { x: 35, y: 20 },
      { x: 45, y: 55 },
      { x: 55, y: 40 },
      { x: 65, y: 70 },
      { x: 75, y: 50 },
      { x: 85, y: 85 },
      { x: 95, y: 60 },
      { x: 40, y: 35 },
      { x: 60, y: 48 },
      { x: 80, y: 72 },
    ]),
  },
  // Bubble Chart - 3D scatter with z-axis for size
  {
    key: "chart-bubble",
    label: t("bubbleChart"),
    node: createChartNode(BUBBLE_CHART_ELEMENT, [
      { x: 10, y: 30, z: 200 },
      { x: 25, y: 45, z: 350 },
      { x: 35, y: 20, z: 150 },
      { x: 45, y: 55, z: 400 },
      { x: 55, y: 40, z: 280 },
      { x: 65, y: 70, z: 520 },
      { x: 75, y: 50, z: 180 },
      { x: 85, y: 85, z: 600 },
    ]),
  },
  // Radar Chart - skills/attributes comparison
  {
    key: "chart-radar",
    label: t("radarChart"),
    node: createChartNode(RADAR_CHART_ELEMENT, [
      { name: sample.speed, value: 85 },
      { name: sample.reliability, value: 90 },
      { name: sample.usability, value: 78 },
      { name: sample.performance, value: 92 },
      { name: sample.security, value: 88 },
      { name: sample.scalability, value: 75 },
    ]),
  },
  // Radial Bar Chart - progress indicators
  {
    key: "chart-radial-bar",
    label: t("radialBar"),
    node: createChartNode(RADIAL_BAR_CHART_ELEMENT, [
      { label: sample.marketing, value: 85 },
      { label: sample.sales, value: 72 },
      { label: sample.engineering, value: 94 },
      { label: sample.design, value: 68 },
      { label: sample.support, value: 81 },
    ]),
  },
  // Radial Column - circular columns
  {
    key: "chart-radial-column",
    label: t("radialColumn"),
    node: createChartNode(RADIAL_COLUMN_CHART_ELEMENT, [
      { label: sample.jan, value: 45 },
      { label: sample.feb, value: 52 },
      { label: sample.mar, value: 48 },
      { label: sample.apr, value: 61 },
      { label: sample.may, value: 55 },
      { label: sample.jun, value: 67 },
    ]),
  },
  // Composed Chart - multi-series with bar, line, area
  {
    key: "chart-composed",
    label: t("composedChart"),
    node: createChartNode(COMPOSED_CHART_ELEMENT, [
      { label: sample.jan, revenue: 4500, expenses: 3200, profit: 1300 },
      { label: sample.feb, revenue: 5200, expenses: 3400, profit: 1800 },
      { label: sample.mar, revenue: 4800, expenses: 3100, profit: 1700 },
      { label: sample.apr, revenue: 6100, expenses: 3800, profit: 2300 },
      { label: sample.may, revenue: 5900, expenses: 3500, profit: 2400 },
      { label: sample.jun, revenue: 6800, expenses: 4000, profit: 2800 },
    ]),
  },
  // Treemap Chart - hierarchical data
  {
    key: "chart-treemap",
    label: t("treemap"),
    node: createChartNode(TREEMAP_CHART_ELEMENT, [
      { label: sample.northAmerica, value: 45000 },
      { label: sample.europe, value: 32000 },
      { label: sample.asiaPacific, value: 28000 },
      { label: sample.latinAmerica, value: 12000 },
      { label: sample.middleEast, value: 8000 },
      { label: sample.africa, value: 5000 },
    ]),
  },
  // Histogram - frequency distribution
  {
    key: "chart-histogram",
    label: t("histogram"),
    node: createChartNode(HISTOGRAM_CHART_ELEMENT, [
      { label: "15-25", value: 3 },
      { label: "25-35", value: 7 },
      { label: "35-45", value: 15 },
      { label: "45-55", value: 25 },
      { label: "55-65", value: 20 },
      { label: "65-75", value: 12 },
      { label: "75-85", value: 5 },
    ]),
  },
  // Heatmap - matrix data
  {
    key: "chart-heatmap",
    label: t("heatmap"),
    node: createChartNode(HEATMAP_CHART_ELEMENT, [
      { x: sample.mon, y: sample.morning, value: 75 },
      { x: sample.mon, y: sample.afternoon, value: 85 },
      { x: sample.mon, y: sample.evening, value: 45 },
      { x: sample.tue, y: sample.morning, value: 65 },
      { x: sample.tue, y: sample.afternoon, value: 92 },
      { x: sample.tue, y: sample.evening, value: 55 },
      { x: sample.wed, y: sample.morning, value: 80 },
      { x: sample.wed, y: sample.afternoon, value: 78 },
      { x: sample.wed, y: sample.evening, value: 40 },
    ]),
  },
  // Range Bar - value ranges
  {
    key: "chart-range-bar",
    label: t("rangeBar"),
    node: createChartNode(RANGE_BAR_CHART_ELEMENT, [
      { category: sample.projectA, low: 10, high: 45 },
      { category: sample.projectB, low: 20, high: 65 },
      { category: sample.projectC, low: 15, high: 55 },
      { category: sample.projectD, low: 30, high: 80 },
      { category: sample.projectE, low: 5, high: 35 },
    ]),
  },
  // Range Area - area with ranges
  {
    key: "chart-range-area",
    label: t("rangeArea"),
    node: createChartNode(RANGE_AREA_CHART_ELEMENT, [
      { date: sample.jan, low: 20, high: 45 },
      { date: sample.feb, low: 25, high: 52 },
      { date: sample.mar, low: 22, high: 48 },
      { date: sample.apr, low: 28, high: 58 },
      { date: sample.may, low: 32, high: 65 },
      { date: sample.jun, low: 35, high: 70 },
    ]),
  },
  // Waterfall - cumulative effects
  {
    key: "chart-waterfall",
    label: t("waterfall"),
    node: createChartNode(WATERFALL_CHART_ELEMENT, [
      { category: sample.start, amount: 100 },
      { category: sample.revenue, amount: 50 },
      { category: sample.costs, amount: -30 },
      { category: sample.marketing, amount: -15 },
      { category: sample.tax, amount: -10 },
      { category: sample.net, amount: 95 },
    ]),
  },
  // Box Plot - statistical distribution
  {
    key: "chart-box-plot",
    label: t("boxPlot"),
    node: createChartNode(BOX_PLOT_CHART_ELEMENT, [
      { category: "Q1", min: 10, q1: 25, median: 35, q3: 48, max: 65 },
      { category: "Q2", min: 15, q1: 30, median: 42, q3: 55, max: 72 },
      { category: "Q3", min: 12, q1: 28, median: 38, q3: 52, max: 68 },
      { category: "Q4", min: 18, q1: 35, median: 48, q3: 62, max: 78 },
    ]),
  },
  // Candlestick - financial OHLC
  {
    key: "chart-candlestick",
    label: t("candlestick"),
    node: createChartNode(CANDLESTICK_CHART_ELEMENT, [
      { date: sample.mon, open: 100, high: 115, low: 95, close: 110 },
      { date: sample.tue, open: 110, high: 125, low: 105, close: 120 },
      { date: sample.wed, open: 120, high: 130, low: 112, close: 115 },
      { date: sample.thu, open: 115, high: 128, low: 108, close: 125 },
      { date: sample.fri, open: 125, high: 140, low: 118, close: 135 },
    ]),
  },
  // OHLC - Open-High-Low-Close
  {
    key: "chart-ohlc",
    label: "OHLC",
    node: createChartNode(OHLC_CHART_ELEMENT, [
      { date: sample.week1, open: 50, high: 58, low: 48, close: 55 },
      { date: sample.week2, open: 55, high: 62, low: 52, close: 60 },
      { date: sample.week3, open: 60, high: 68, low: 55, close: 58 },
      { date: sample.week4, open: 58, high: 72, low: 56, close: 70 },
    ]),
  },
  // Nightingale - rose/wind chart
  {
    key: "chart-nightingale",
    label: t("nightingale"),
    node: createChartNode(NIGHTINGALE_CHART_ELEMENT, [
      { label: sample.north, value: 85 },
      { label: sample.northeast, value: 65 },
      { label: sample.east, value: 45 },
      { label: sample.southeast, value: 35 },
      { label: sample.south, value: 55 },
      { label: sample.southwest, value: 75 },
      { label: sample.west, value: 90 },
      { label: sample.northwest, value: 70 },
    ]),
  },
  // Sunburst - hierarchical radial
  {
    key: "chart-sunburst",
    label: t("sunburst"),
    node: createChartNode(SUNBURST_CHART_ELEMENT, DEFAULT_CHART_DATA.hierarchy),
  },
  // Sankey - flow visualization
  {
    key: "chart-sankey",
    label: t("sankey"),
    node: createChartNode(SANKEY_CHART_ELEMENT, [
      { from: sample.website, to: sample.signup, size: 100 },
      { from: sample.referral, to: sample.signup, size: 40 },
      { from: sample.signup, to: sample.trial, size: 80 },
      { from: sample.trial, to: sample.paid, size: 50 },
      { from: sample.trial, to: sample.churn, size: 30 },
    ]),
  },
  // Chord - relationship visualization
  {
    key: "chart-chord",
    label: t("chord"),
    node: createChartNode(CHORD_CHART_ELEMENT, [
      { from: sample.sales, to: sample.marketing, size: 30 },
      { from: sample.marketing, to: sample.engineering, size: 20 },
      { from: sample.engineering, to: sample.sales, size: 25 },
      { from: sample.sales, to: sample.support, size: 15 },
      { from: sample.support, to: sample.engineering, size: 10 },
    ]),
  },
  // Funnel - pipeline visualization
  {
    key: "chart-funnel",
    label: t("funnel"),
    node: createChartNode(FUNNEL_CHART_ELEMENT, [
      { label: sample.visitors, value: 10000 },
      { label: sample.prospects, value: 5000 },
      { label: sample.leads, value: 2500 },
      { label: sample.opportunities, value: 1000 },
      { label: sample.customers, value: 500 },
    ]),
  },
  // Cone Funnel - funnel variant
  {
    key: "chart-cone-funnel",
    label: t("coneFunnel"),
    node: createChartNode(CONE_FUNNEL_CHART_ELEMENT, [
      { label: sample.awareness, value: 8000 },
      { label: sample.interest, value: 4500 },
      { label: sample.consideration, value: 2200 },
      { label: sample.intent, value: 1100 },
      { label: sample.purchase, value: 600 },
    ]),
  },
  // Pyramid Chart - triangular visualization
  {
    key: "chart-pyramid",
    label: t("pyramidChart"),
    node: createChartNode(PYRAMID_CHART_ELEMENT, [
      { label: sample.executive, value: 5 },
      { label: sample.management, value: 20 },
      { label: sample.specialists, value: 50 },
      { label: sample.staff, value: 100 },
    ]),
  },
  // Radial Gauge - circular gauge
  {
    key: "chart-radial-gauge",
    label: t("radialGauge"),
    node: createChartNode(RADIAL_GAUGE_ELEMENT, 75),
  },
  // Linear Gauge - linear gauge
  {
    key: "chart-linear-gauge",
    label: t("linearGauge"),
    node: createChartNode(LINEAR_GAUGE_ELEMENT, 65),
  },
];

export const basicBlockItems = (t: Translate, sample: typeof en): PaletteItem[] => [
  {
    category: t("text"),
    key: "title",
    label: t("title"),
    description: t("title2"),
    node: {
      type: PRESENTATION_TITLE_ELEMENT,
      alignment: "left",
      variant: "title",
      children: [text(sample.title)],
    } as unknown as TElement,
  },
  {
    category: t("text"),
    key: "heading-1",
    label: t("heading1"),
    description: t("heading12"),
    node: heading("h1", sample.heading1),
  },
  {
    category: t("text"),
    key: "heading-2",
    label: t("heading2"),
    description: t("heading22"),
    node: heading("h2", sample.heading2),
  },
  {
    category: t("text"),
    key: "heading-3",
    label: t("heading3"),
    description: t("heading32"),
    node: heading("h3", sample.heading3),
  },
  {
    category: t("text"),
    key: "heading-4",
    label: t("heading4"),
    description: t("heading42"),
    node: heading("h4", sample.heading4),
  },
  {
    category: t("text"),
    key: "paragraph",
    label: t("text"),
    description: t("paragraph"),
    node: paragraph([text(sample.addAParagraphHere)]),
  },
  {
    category: t("text"),
    key: "blockquote",
    label: t("blockquote"),
    description: t("quote"),
    node: simple.blockquote(sample.addAQuoteHere),
  },
  {
    category: t("text"),
    key: "label",
    label: t("label"),
    description: t("label"),
    node: {
      type: LABEL_ELEMENT,
      alignment: "left",
      children: [text(sample.label)],
    } as unknown as TElement,
  },
  {
    category: t("tables"),
    key: "table-2x2",
    label: t("n2x2Table"),
    description: "/table",
    node: blankTable(2, 2),
  },
  {
    category: t("tables"),
    key: "table-3x3",
    label: t("n3x3Table"),
    node: blankTable(3, 3),
  },
  {
    category: t("tables"),
    key: "table-4x4",
    label: t("n4x4Table"),
    node: blankTable(4, 4),
  },
  {
    category: t("lists"),
    key: "bulleted-list",
    label: t("bulletedList"),
    description: t("item"),
    node: listBlock(KEYS.ul, sample.item),
  },
  {
    category: t("lists"),
    key: "numbered-list",
    label: t("numberedList"),
    description: t("n1Item"),
    node: listBlock(KEYS.ol, sample.item),
  },
  {
    category: t("lists"),
    key: "todo-list",
    label: t("todoList"),
    description: t("item2"),
    node: listBlock(KEYS.listTodo, sample.item),
  },
  {
    category: t("calloutBoxes"),
    key: "callout-note",
    label: t("noteBox"),
    description: "/note",
    node: callout(
      "FiFileText",
      CALLOUT_VARIANTS.note.backgroundColor,
      sample.addANoteHere,
      "note",
    ),
  },
  {
    category: t("calloutBoxes"),
    key: "callout-info",
    label: t("infoBox"),
    description: "/info",
    node: callout(
      "FiInfo",
      CALLOUT_VARIANTS.info.backgroundColor,
      sample.addUsefulInformationHere,
      "info",
    ),
  },
  {
    category: t("calloutBoxes"),
    key: "callout-warning",
    label: t("warningBox"),
    description: "/warning",
    node: callout(
      "FiAlertTriangle",
      "#FFF7ED",
      sample.addAWarningHere,
      "warning",
    ),
  },
  {
    category: t("calloutBoxes"),
    key: "callout-caution",
    label: t("cautionBox"),
    description: "/caution",
    node: callout("FiXCircle", "#FEF2F2", sample.addACautionHere, "caution"),
  },
  {
    category: t("calloutBoxes"),
    key: "callout-success",
    label: t("successBox"),
    description: "/success",
    node: callout(
      "FiCheckCircle",
      "#F0FDF4",
      sample.addASuccessNoteHere,
      "success",
    ),
  },
  {
    category: t("calloutBoxes"),
    key: "callout-question",
    label: t("questionBox"),
    description: "/question",
    node: callout(
      "FiHelpCircle",
      CALLOUT_VARIANTS.question.backgroundColor,
      sample.addAQuestionHere,
      "question",
    ),
  },
  {
    category: t("interactive"),
    key: "button",
    label: t("button"),
    node: {
      type: BUTTON_ELEMENT,
      alignment: "left",
      variant: "filled",
      size: "md",
      children: [paragraph([text(sample.getStarted)])],
    } as unknown as TElement,
  },
  {
    category: t("interactive"),
    key: "toggle",
    label: t("toggle"),
    node: {
      type: KEYS.toggle,
      children: [text(sample.toggleContent)],
    } as unknown as TElement,
  },
  {
    category: t("other"),
    key: "code",
    label: t("codeBlock"),
    description: "```",
    node: codeBlock(`// Your code here\nconst hello = "world";`, "typescript"),
  },
  {
    category: t("other"),
    key: "math",
    label: t("mathBlock"),
    node: {
      type: KEYS.equation,
      texExpression: "f(x)=x^2",
      children: [{ text: "" }],
    } as unknown as TElement,
  },
  {
    category: t("other"),
    key: "contributors",
    label: t("contributors"),
    node: {
      type: CONTRIBUTOR_ELEMENT,
      alignment: "left",
      children: [text("")],
    } as unknown as TElement,
  },
  {
    category: t("other"),
    key: "toc",
    label: t("tableOfContents"),
    node: simple.toc(),
  },
];

const statsItems = (t: Translate, sample: typeof en): PaletteItem[] => [
  {
    key: "stats-plain",
    label: t("stats"),
    node: {
      type: STATS_GROUP,
      statsType: "plain",
      columnSize: "md",
      children: [
        createStatsItem("64", sample.completionRate),
        createStatsItem("28", sample.activeTeams),
        createStatsItem("91", sample.satisfactionScore),
      ],
    } as unknown as TElement,
  },
  {
    key: "stats-circle",
    label: t("circleStats"),
    node: {
      type: STATS_GROUP,
      statsType: "circle",
      columnSize: "md",
      children: [
        createStatsItem("72", sample.progress),
        createStatsItem("48", sample.adoption),
        createStatsItem("88", sample.quality),
      ],
    } as unknown as TElement,
  },
  {
    key: "stats-star",
    label: t("starRating"),
    node: {
      type: STATS_GROUP,
      statsType: "star",
      columnSize: "md",
      children: [
        createStatsItem("4", sample.customerRating),
        createStatsItem("5", sample.productFit),
        createStatsItem("4", sample.teamConfidence),
      ],
    } as unknown as TElement,
  },
  {
    key: "stats-bar",
    label: t("barStats"),
    node: {
      type: STATS_GROUP,
      statsType: "bar",
      columnSize: "md",
      children: [
        createStatsItem("74", sample.pipeline),
        createStatsItem("52", sample.usage),
        createStatsItem("89", sample.retention),
      ],
    } as unknown as TElement,
  },
  {
    key: "stats-dot-grid",
    label: t("dotGridStats"),
    node: {
      type: STATS_GROUP,
      statsType: "dot-grid",
      columnSize: "md",
      children: [
        createStatsItem("68", sample.coverage),
        createStatsItem("41", sample.reach),
        createStatsItem("96", sample.reliability),
      ],
    } as unknown as TElement,
  },
  {
    key: "stats-dot-line",
    label: t("dotLineStats"),
    node: {
      type: STATS_GROUP,
      statsType: "dot-line",
      columnSize: "md",
      children: [
        createStatsItem("60", sample.baseline),
        createStatsItem("75", sample.target),
        createStatsItem("90", sample.stretch),
      ],
    } as unknown as TElement,
  },
];

const quoteItems = (t: Translate, sample: typeof en): PaletteItem[] => [
  {
    key: "quote-large",
    label: t("largeQuote"),
    node: {
      type: QUOTE_ELEMENT,
      variant: "large",
      author: sample.authorName,
      children: [text(sample.addAMemorableQuoteOrTestimonialHere)],
    } as unknown as TElement,
  },
  {
    key: "quote-side-icon",
    label: t("quoteWithIcon"),
    node: {
      type: QUOTE_ELEMENT,
      variant: "sidequote-icon",
      author: sample.authorName,
      children: [text(sample.addAShortSupportingQuoteHere)],
    } as unknown as TElement,
  },
  {
    key: "quote-side",
    label: t("sideQuote"),
    node: {
      type: QUOTE_ELEMENT,
      variant: "sidequote",
      author: sample.authorName,
      children: [text(sample.addAConciseQuoteHere)],
    } as unknown as TElement,
  },
];

const embedItems = (t: Translate): PaletteItem[] => [
  {
    key: "media-embed",
    label: t("mediaEmbed"),
    node: {
      type: KEYS.mediaEmbed,
      provider: "youtube",
      url: "",
      alignment: "center",
      width: "100%",
      children: [{ text: "" }],
    } as unknown as TElement,
  },
  {
    key: "infographic",
    label: t("aIInfographic"),
    node: {
      type: ANTV_INFOGRAPHIC,
      syntax: "",
      isLoading: false,
      align: "center",
      children: [{ text: "" }],
    } as unknown as TElement,
  },
];

const paletteItems = (t: Translate, sample: typeof en): PaletteItem[] => [
  {
    key: "bullets",
    label: t("bulletPoints"),
    node: createList(BULLET_GROUP, BULLET_ITEM, [
      { heading: sample.pointOne, content: sample.addYourFirstKeyPointHere },
      { heading: sample.pointTwo, content: sample.addYourSecondKeyPointHere },
      { heading: sample.pointThree, content: sample.addYourThirdKeyPointHere },
    ]),
  },

  {
    key: "timeline",
    label: t("timeline"),
    node: createList(TIMELINE_GROUP, TIMELINE_ITEM, [
      { heading: sample.stepOne, content: sample.describeWhatHappenedAtThisStage },
      { heading: sample.stepTwo, content: sample.describeWhatHappenedAtThisStage },
      {
        heading: sample.stepThree,
        content: sample.describeWhatHappenedAtThisStage,
      },
    ]),
  },
  {
    key: "steps",
    label: t("steps"),
    node: {
      type: STEPS_GROUP,
      variant: "arrow",
      columnSize: "md",
      children: [
        {
          type: STEPS_ITEM,
          children: [
            h4(sample.stepOne),
            paragraph([text(sample.describeTheFirstStepHere)]),
          ],
        },
        {
          type: STEPS_ITEM,
          children: [
            h4(sample.stepTwo),
            paragraph([text(sample.describeTheSecondStepHere)]),
          ],
        },
        {
          type: STEPS_ITEM,
          children: [
            h4(sample.stepThree),
            paragraph([text(sample.describeTheThirdStepHere)]),
          ],
        },
      ],
    } as unknown as TElement,
  },
  {
    key: "arrows",
    label: t("processArrows"),
    node: createList(ARROW_LIST, ARROW_LIST_ITEM, [
      { heading: sample.stepOne, content: sample.describeThisStep },
      { heading: sample.stepTwo, content: sample.describeThisStep },
      { heading: sample.stepThree, content: sample.describeThisStep },
    ]),
  },
  {
    key: "arrow-vertical",
    label: t("verticalSteps"),
    node: createList(SEQUENCE_ARROW_GROUP, SEQUENCE_ARROW_ITEM, [
      { heading: sample.stepOne, content: sample.describeThisStep },
      { heading: sample.stepTwo, content: sample.describeThisStep },
      { heading: sample.stepThree, content: sample.describeThisStep },
    ]),
  },
  {
    key: "slope",
    label: t("slope"),
    node: {
      type: SLOPE_GROUP,
      children: [
        {
          ...createDiagramTitleItem(SLOPE_ITEM, sample.ideate),
          icon: "FaLightbulb",
        },
        {
          ...createDiagramTitleItem(SLOPE_ITEM, sample.prototype),
          icon: "FaFlask",
        },
        {
          ...createDiagramTitleItem(SLOPE_ITEM, sample.validate),
          icon: "FaCheck",
        },
        {
          ...createDiagramTitleItem(SLOPE_ITEM, sample.scale),
          icon: "FaChartLine",
        },
      ],
    } as unknown as TElement,
  },
  {
    key: "snake",
    label: t("snakeFlow"),
    node: {
      type: SNAKE_GROUP,
      children: [
        createDiagramItem(SNAKE_ITEM, sample.assess, sample.evaluateTheCurrentState),
        createDiagramItem(SNAKE_ITEM, sample.plan, sample.defineTheRoadmap),
        createDiagramItem(SNAKE_ITEM, sample.build, sample.developTheSolution),
        createDiagramItem(SNAKE_ITEM, sample.validate, sample.testAndRefine),
        createDiagramItem(SNAKE_ITEM, sample.scale, sample.deployAndOptimize),
      ],
    } as unknown as TElement,
  },

  // HIERARCHIES
  {
    key: "pyramid",
    label: t("pyramid"),
    node: createList(PYRAMID_GROUP, PYRAMID_ITEM, [
      { content: sample.topLevel },
      { content: sample.middleLevel },
      { content: sample.baseLevel },
    ]),
  },
  {
    key: "staircase",
    label: t("staircase"),
    node: createList(STAIRCASE_GROUP, STAIR_ITEM, [
      { content: sample.levelOne },
      { content: sample.levelTwo },
      { content: sample.levelThree },
    ]),
  },
  {
    key: "cycle",
    label: t("cycle"),
    node: createList(CYCLE_GROUP, CYCLE_ITEM, [
      { heading: sample.discover, content: sample.identifyTheOpportunity },
      { heading: sample.plan, content: sample.defineTheNextMove },
      { heading: sample.build, content: sample.createTheFirstVersion },
      { heading: sample.improve, content: sample.refineFromFeedback },
    ]),
  },
  {
    key: "connected-circles",
    label: t("connectedCircles"),
    node: {
      type: CONNECTED_CIRCLES_GROUP,
      children: [
        createDiagramItem(
          CONNECTED_CIRCLES_ITEM,
          sample.sharedMoments,
          sample.centerTheMessageOnEmotionalOccasions,
        ),
        createDiagramItem(
          CONNECTED_CIRCLES_ITEM,
          sample.consistentVoice,
          sample.keepTheMessageStableAndRecognizable,
        ),
        createDiagramItem(
          CONNECTED_CIRCLES_ITEM,
          sample.emotionFirst,
          sample.connectTheBrandToFeelings,
        ),
        createDiagramItem(
          CONNECTED_CIRCLES_ITEM,
          sample.longMemory,
          sample.makeTheBrandEasyToRecognizeLater,
        ),
      ],
    } as unknown as TElement,
  },
  {
    key: "circular-grid",
    label: t("circularGrid"),
    node: {
      type: CIRCULAR_GRID_GROUP,
      centerText: sample.smartDiagram,
      children: [
        createDiagramItem(CIRCULAR_GRID_ITEM, sample.objective, sample.defineTheGoal),
        createDiagramItem(CIRCULAR_GRID_ITEM, sample.signals, sample.captureInputs),
        createDiagramItem(CIRCULAR_GRID_ITEM, sample.actions, sample.moveIntoWork),
        createDiagramItem(CIRCULAR_GRID_ITEM, sample.metrics, sample.trackProgress),
        createDiagramItem(CIRCULAR_GRID_ITEM, sample.risks, sample.surfaceAssumptions),
        createDiagramItem(CIRCULAR_GRID_ITEM, sample.learning, sample.feedResultsBack),
      ],
    } as unknown as TElement,
  },
  // COMPARISON & EVALUATION
  {
    key: "boxes",
    label: t("featureBoxes"),
    node: {
      type: BOX_GROUP,
      children: [
        createBoxItem(sample.featureOne, sample.describeThisFeature),
        createBoxItem(sample.featureTwo, sample.describeThisFeature),
        createBoxItem(sample.featureThree, sample.describeThisFeature),
      ],
    } as unknown as TElement,
  },
  {
    key: "compare",
    label: t("comparison"),
    node: {
      type: COMPARE_GROUP,
      children: [
        createCompareSide(sample.optionA, [
          sample.pointOne,
          sample.pointTwo,
          sample.pointThree,
        ]),
        createCompareSide(sample.optionB, [
          sample.pointOne,
          sample.pointTwo,
          sample.pointThree,
        ]),
      ],
    } as unknown as TElement,
  },
  {
    key: "before-after",
    label: t("beforeAfter"),
    node: {
      type: BEFORE_AFTER_GROUP,
      children: [
        createCompareSide(
          sample.before,
          [sample.pointOne, sample.pointTwo, sample.pointThree],
          BEFORE_AFTER_SIDE,
        ),
        createCompareSide(
          sample.after,
          [sample.pointOne, sample.pointTwo, sample.pointThree],
          BEFORE_AFTER_SIDE,
        ),
      ],
    } as unknown as TElement,
  },
  {
    key: "pros-cons",
    label: t("prosCons"),
    node: {
      type: PROS_CONS_GROUP,
      children: [
        {
          type: PROS_ITEM,
          children: [paragraph([text(sample.strengthOrAdvantage)])],
        },
        {
          type: PROS_ITEM,
          children: [paragraph([text(sample.strengthOrAdvantage)])],
        },
        {
          type: CONS_ITEM,
          children: [paragraph([text(sample.weaknessOrLimitation)])],
        },
        {
          type: CONS_ITEM,
          children: [paragraph([text(sample.weaknessOrLimitation)])],
        },
      ],
    } as unknown as TElement,
  },

  // ICONS
  {
    key: "icon-list",
    label: t("iconList"),
    node: {
      type: ICON_LIST,
      orientation: "side",
      variant: "icon",
      children: [
        createIconListItem("activity", sample.describeThisPoint),
        createIconListItem("shield", sample.describeThisPoint),
        createIconListItem("bolt", sample.describeThisPoint),
      ],
    } as unknown as TElement,
  },

  // INTERACTIVE & MEDIA
  {
    key: "excalidraw",
    label: t("freehandCanvas"),
    description: t("excalidrawFreehandDrawing"),
    node: { type: "excalidraw", children: [text("")] },
  },
  {
    key: "image",
    label: t("image"),
    node: {
      type: "img",
      url: "",
      query: "",
      children: [],
    } as unknown as TElement,
  },
  {
    key: "columns",
    label: t("columns"),
    node: columns([
      {
        title: sample.columnOne,
        body: [sample.addYourContentHere, sample.addMorePoints],
      },
      {
        title: sample.columnTwo,
        body: [sample.addYourContentHere, sample.addMorePoints],
      },
      {
        title: sample.columnThree,
        body: [sample.addYourContentHere, sample.addMorePoints],
      },
    ]),
  },

  ...statsItems(t, sample),
  ...quoteItems(t, sample),
  ...embedItems(t),
];

const HIDDEN_PALETTE_ITEM_KEYS = new Set<string>();

export const visiblePaletteItems = (t: Translate, sample: typeof en) => paletteItems(t, sample).filter(
  (item) => !HIDDEN_PALETTE_ITEM_KEYS.has(item.key),
);
