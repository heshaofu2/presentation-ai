"use client";

import { useOptionLabel } from "@/i18n/use-option-label";
import { useTranslations } from "next-intl";
import { Check, Edit3, Trash2 } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";

import {
  ChartDataEditorDialog,
  type ChartDataMode,
  type ChartDataType,
  type SeriesChartType,
} from "@/components/notebook/presentation/editor/custom-elements/chart-data-editor-dialog";
import {
  sanitizeSankeyCycleData,
  type RemovedSankeyCycleLink,
} from "@/components/notebook/presentation/editor/custom-elements/chart-utils";
import {
  AREA_CHART_ELEMENT,
  areChartTypesCompatible,
  BAR_CHART_ELEMENT,
  BOX_PLOT_CHART_ELEMENT,
  BUBBLE_CHART_ELEMENT,
  CANDLESTICK_CHART_ELEMENT,
  CHORD_CHART_ELEMENT,
  COMPOSED_CHART_ELEMENT,
  CONE_FUNNEL_CHART_ELEMENT,
  DONUT_CHART_ELEMENT,
  FUNNEL_CHART_ELEMENT,
  getChartDataCategory,
  HEATMAP_CHART_ELEMENT,
  HISTOGRAM_CHART_ELEMENT,
  LINE_CHART_ELEMENT,
  LINEAR_GAUGE_ELEMENT,
  NIGHTINGALE_CHART_ELEMENT,
  OHLC_CHART_ELEMENT,
  PIE_CHART_ELEMENT,
  PYRAMID_CHART_ELEMENT,
  RADAR_CHART_ELEMENT,
  RADIAL_BAR_CHART_ELEMENT,
  RADIAL_COLUMN_CHART_ELEMENT,
  RADIAL_GAUGE_ELEMENT,
  RANGE_AREA_CHART_ELEMENT,
  RANGE_BAR_CHART_ELEMENT,
  SANKEY_CHART_ELEMENT,
  SCATTER_CHART_ELEMENT,
  SUNBURST_CHART_ELEMENT,
  TREEMAP_CHART_ELEMENT,
  WATERFALL_CHART_ELEMENT,
} from "@/components/notebook/presentation/editor/lib";
import { PALETTE_DROP_MUTABLE_KEY } from "@/components/notebook/presentation/editor/utils/paletteDrop";
import { BlurInput } from "@/components/ui/blur-input";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useDebouncedSave } from "@/hooks/presentation/useDebouncedSave";
import { cn } from "@/lib/utils";
import { usePresentationState } from "@/states/presentation-state";
import { InteractiveChartPreview } from "./InteractiveChartPreview";
import { matchesPanelSearch, PanelSearchFilter } from "./PanelSearchFilter";

const KEYBOARD_APPLY_DELAY_MS = 250;

// Chart type display names
const CHART_TYPE_NAMES: Record<string, string> = {
  "chart-pie": "Pie Chart",
  "chart-donut": "Donut Chart",
  "chart-bar": "Bar Chart",
  "chart-line": "Line Chart",
  "chart-area": "Area Chart",
  "chart-scatter": "Scatter Chart",
  "chart-bubble": "Bubble Chart",
  "chart-radar": "Radar Chart",
  "chart-radial-bar": "Radial Bar",
  "chart-composed": "Composed Chart",
  "chart-treemap": "Treemap",
  "chart-radial-gauge": "Radial Gauge",
  "chart-linear-gauge": "Linear Gauge",
  "chart-funnel": "Funnel Chart",
  "chart-cone-funnel": "Cone Funnel",
  "chart-pyramid": "Pyramid Chart",
  "chart-waterfall": "Waterfall Chart",
  "chart-range-bar": "Range Bar Chart",
  "chart-range-area": "Range Area Chart",
  "chart-box-plot": "Box Plot",
  "chart-candlestick": "Candlestick",
  "chart-ohlc": "OHLC",
  "chart-nightingale": "Nightingale",
  "chart-radial-column": "Radial Column",
  "chart-heatmap": "Heatmap",
  "chart-histogram": "Histogram",
  "chart-sunburst": "Sunburst",
  "chart-sankey": "Sankey",
  "chart-chord": "Chord",
};

const ALL_CHART_TYPES = [
  // Polar-categorical charts (label + value in polar form)
  { type: PIE_CHART_ELEMENT, name: "Pie Chart" },
  { type: DONUT_CHART_ELEMENT, name: "Donut Chart" },
  { type: RADAR_CHART_ELEMENT, name: "Radar Chart" },
  { type: RADIAL_BAR_CHART_ELEMENT, name: "Radial Bar" },
  { type: RADIAL_COLUMN_CHART_ELEMENT, name: "Radial Column" },
  { type: NIGHTINGALE_CHART_ELEMENT, name: "Nightingale" },
  // Cartesian charts (label + values on x/y axes)
  { type: BAR_CHART_ELEMENT, name: "Bar Chart" },
  { type: LINE_CHART_ELEMENT, name: "Line Chart" },
  { type: AREA_CHART_ELEMENT, name: "Area Chart" },
  { type: COMPOSED_CHART_ELEMENT, name: "Composed Chart" },
  { type: WATERFALL_CHART_ELEMENT, name: "Waterfall Chart" },
  // XY/XYZ coordinate charts
  { type: SCATTER_CHART_ELEMENT, name: "Scatter Chart" },
  { type: BUBBLE_CHART_ELEMENT, name: "Bubble Chart" },
  // Range charts
  { type: RANGE_BAR_CHART_ELEMENT, name: "Range Bar Chart" },
  { type: RANGE_AREA_CHART_ELEMENT, name: "Range Area Chart" },
  // Financial charts
  { type: CANDLESTICK_CHART_ELEMENT, name: "Candlestick" },
  { type: OHLC_CHART_ELEMENT, name: "OHLC" },
  // Statistical charts
  { type: BOX_PLOT_CHART_ELEMENT, name: "Box Plot" },
  { type: HISTOGRAM_CHART_ELEMENT, name: "Histogram" },
  // Hierarchical charts
  { type: TREEMAP_CHART_ELEMENT, name: "Treemap" },
  { type: SUNBURST_CHART_ELEMENT, name: "Sunburst" },
  // Flow charts
  { type: SANKEY_CHART_ELEMENT, name: "Sankey" },
  { type: CHORD_CHART_ELEMENT, name: "Chord" },
  // Funnel charts
  { type: FUNNEL_CHART_ELEMENT, name: "Funnel Chart" },
  { type: CONE_FUNNEL_CHART_ELEMENT, name: "Cone Funnel" },
  { type: PYRAMID_CHART_ELEMENT, name: "Pyramid Chart" },
  // Gauge charts
  { type: RADIAL_GAUGE_ELEMENT, name: "Radial Gauge" },
  { type: LINEAR_GAUGE_ELEMENT, name: "Linear Gauge" },
  // Other
  { type: HEATMAP_CHART_ELEMENT, name: "Heatmap" },
];

// Charts that support orientation (vertical/horizontal)
const ORIENTATION_SUPPORTED_TYPES = [
  "chart-bar",
  "chart-range-bar",
  "chart-funnel",
  "chart-cone-funnel",
  "chart-pyramid",
  "chart-linear-gauge",
  "chart-box-plot",
  "chart-waterfall",
];

// Chart types that support variants
const VARIANT_SUPPORTED_TYPES = [
  "chart-bar",
  "chart-area",
  "chart-pie",
  "chart-radar",
];

// Chart types that support curve type
const CURVE_TYPE_SUPPORTED = ["chart-line", "chart-area"];

// Scatter shape supported types
const SCATTER_SHAPE_SUPPORTED = ["chart-scatter"];

// Chart variant type for transformation options
type ChartVariant = {
  type: string;
  name: string;
  options?: Record<string, unknown>;
};

// Generate chart variants from compatible chart types
function generateChartVariants(
  compatibleTypes: { type: string; name: string }[],
): ChartVariant[] {
  const variants: ChartVariant[] = [];

  for (const chart of compatibleTypes) {
    // Bar chart - orientation and stacked variants
    if (chart.type === BAR_CHART_ELEMENT) {
      variants.push({
        type: chart.type,
        name: "Bar (Vertical)",
        options: { orientation: "vertical", variant: "default" },
      });
      variants.push({
        type: chart.type,
        name: "Bar (Horizontal)",
        options: { orientation: "horizontal", variant: "default" },
      });
      variants.push({
        type: chart.type,
        name: "Bar (Stacked Vertical)",
        options: { orientation: "vertical", variant: "stacked" },
      });
      variants.push({
        type: chart.type,
        name: "Bar (Stacked Horizontal)",
        options: { orientation: "horizontal", variant: "stacked" },
      });
      continue;
    }

    // Pie chart - just base type (Donut is a separate chart type)
    if (chart.type === PIE_CHART_ELEMENT) {
      variants.push({
        type: chart.type,
        name: "Pie",
        options: {},
      });
      continue;
    }

    // Radar chart - default and outline variants
    if (chart.type === RADAR_CHART_ELEMENT) {
      variants.push({
        type: chart.type,
        name: "Radar",
        options: { variant: "default" },
      });
      variants.push({
        type: chart.type,
        name: "Radar (Outline)",
        options: { variant: "outline" },
      });
      continue;
    }

    // Line chart - interpolation variants
    if (chart.type === LINE_CHART_ELEMENT) {
      variants.push({
        type: chart.type,
        name: "Line (Linear)",
        options: { interpolation: "linear" },
      });
      variants.push({
        type: chart.type,
        name: "Line (Smooth)",
        options: { interpolation: "smooth" },
      });
      variants.push({
        type: chart.type,
        name: "Line (Step)",
        options: { interpolation: "step" },
      });
      variants.push({
        type: chart.type,
        name: "Line (Step Start)",
        options: { interpolation: "step-start" },
      });
      variants.push({
        type: chart.type,
        name: "Line (Step End)",
        options: { interpolation: "step-end" },
      });
      continue;
    }

    // Area chart - interpolation variants
    if (chart.type === AREA_CHART_ELEMENT) {
      variants.push({
        type: chart.type,
        name: "Area (Linear)",
        options: { interpolation: "linear" },
      });
      variants.push({
        type: chart.type,
        name: "Area (Smooth)",
        options: { interpolation: "smooth" },
      });
      variants.push({
        type: chart.type,
        name: "Area (Step)",
        options: { interpolation: "step" },
      });
      variants.push({
        type: chart.type,
        name: "Area (Step Start)",
        options: { interpolation: "step-start" },
      });
      variants.push({
        type: chart.type,
        name: "Area (Step End)",
        options: { interpolation: "step-end" },
      });
      variants.push({
        type: chart.type,
        name: "Area (Stacked)",
        options: { interpolation: "smooth", variant: "stacked" },
      });
      continue;
    }

    // Range bar - orientation variants
    if (chart.type === RANGE_BAR_CHART_ELEMENT) {
      variants.push({
        type: chart.type,
        name: "Range Bar (Vertical)",
        options: { orientation: "vertical" },
      });
      variants.push({
        type: chart.type,
        name: "Range Bar (Horizontal)",
        options: { orientation: "horizontal" },
      });
      continue;
    }

    // Funnel variants
    if (chart.type === FUNNEL_CHART_ELEMENT) {
      variants.push({
        type: chart.type,
        name: "Funnel (Vertical)",
        options: { orientation: "vertical" },
      });
      variants.push({
        type: chart.type,
        name: "Funnel (Horizontal)",
        options: { orientation: "horizontal" },
      });
      continue;
    }

    // Gauge variants
    if (chart.type === RADIAL_GAUGE_ELEMENT) {
      variants.push({
        type: chart.type,
        name: "Radial Gauge (Needle)",
        options: { needle: { enabled: true }, bar: { enabled: false } },
      });
      variants.push({
        type: chart.type,
        name: "Radial Gauge (Bar)",
        options: { needle: { enabled: false }, bar: { enabled: true } },
      });
      variants.push({
        type: chart.type,
        name: "Radial Gauge (Both)",
        options: { needle: { enabled: true }, bar: { enabled: true } },
      });
      continue;
    }
    if (chart.type === LINEAR_GAUGE_ELEMENT) {
      variants.push({
        type: chart.type,
        name: "Linear Gauge (Horizontal)",
        options: { orientation: "horizontal" },
      });
      variants.push({
        type: chart.type,
        name: "Linear Gauge (Vertical)",
        options: { orientation: "vertical" },
      });
      continue;
    }

    // Cone Funnel variants
    if (chart.type === CONE_FUNNEL_CHART_ELEMENT) {
      variants.push({
        type: chart.type,
        name: "Cone Funnel (Vertical)",
        options: { orientation: "vertical" },
      });
      variants.push({
        type: chart.type,
        name: "Cone Funnel (Horizontal)",
        options: { orientation: "horizontal" },
      });
      continue;
    }

    // Pyramid Chart variants
    if (chart.type === PYRAMID_CHART_ELEMENT) {
      variants.push({
        type: chart.type,
        name: "Pyramid (Vertical)",
        options: { orientation: "vertical" },
      });
      variants.push({
        type: chart.type,
        name: "Pyramid (Horizontal)",
        options: { orientation: "horizontal" },
      });
      continue;
    }

    // Waterfall variants
    if (chart.type === WATERFALL_CHART_ELEMENT) {
      variants.push({
        type: chart.type,
        name: "Waterfall (Vertical)",
        options: { orientation: "vertical" },
      });
      variants.push({
        type: chart.type,
        name: "Waterfall (Horizontal)",
        options: { orientation: "horizontal" },
      });
      continue;
    }

    // Range Area variants (just base type, no variants yet)
    if (chart.type === RANGE_AREA_CHART_ELEMENT) {
      variants.push({
        type: chart.type,
        name: "Range Area",
        options: {},
      });
      continue;
    }

    // Default - just add the base chart type
    variants.push({
      type: chart.type,
      name: chart.name,
      options: {},
    });
  }

  return variants;
}

type AxisConfig = {
  title?: string | { text?: string; enabled?: boolean };
  label?: { enabled?: boolean };
  gridLine?: { enabled?: boolean };
};

interface ChartEditorControlsProps {
  slideId: string;
}

type InlineChartEditorData = {
  chartType: string;
  chartData: unknown;
  chartOptions: Record<string, unknown>;
};

function getChartVariantGroupName(type: string) {
  if (type === BAR_CHART_ELEMENT) return "Bar Charts";
  if (type === LINE_CHART_ELEMENT) return "Line Charts";
  if (type === AREA_CHART_ELEMENT) return "Area Charts";
  if (type === FUNNEL_CHART_ELEMENT) return "Funnel Charts";
  if (type === RANGE_BAR_CHART_ELEMENT) return "Range Charts";
  if (type === LINEAR_GAUGE_ELEMENT) return "Gauge Charts";
  if (type === RADIAL_GAUGE_ELEMENT) return "Gauge Charts";
  if (
    type === RADIAL_BAR_CHART_ELEMENT ||
    type === NIGHTINGALE_CHART_ELEMENT ||
    type === RADIAL_COLUMN_CHART_ELEMENT
  ) {
    return "Polar Charts";
  }
  if (type === PIE_CHART_ELEMENT || type === DONUT_CHART_ELEMENT) {
    return "Pie Charts";
  }
  if (type === TREEMAP_CHART_ELEMENT || type === SUNBURST_CHART_ELEMENT) {
    return "Hierarchical Charts";
  }
  if (type === SCATTER_CHART_ELEMENT || type === BUBBLE_CHART_ELEMENT) {
    return "Coordinate Charts";
  }
  if (type === SANKEY_CHART_ELEMENT || type === CHORD_CHART_ELEMENT) {
    return "Flow Charts";
  }
  return CHART_TYPE_NAMES[type] || "Charts";
}

export function ChartEditorControls({ slideId }: ChartEditorControlsProps) {
  const optionLabel = useOptionLabel();
  const t = useTranslations("charts");
  const { saveImmediately } = useDebouncedSave();
  const slides = usePresentationState((s) => s.slides);
  const setSlides = usePresentationState((s) => s.setSlides);
  const closeChartEditor = usePresentationState((s) => s.closeChartEditor);
  const [chartDataEditorOpen, setChartDataEditorOpen] = useState(false);

  // Get inline chart editor data from state (when editing inline chart elements)
  const chartEditorData = usePresentationState((s) => s.chartEditorData);
  const boundUpdateElement = usePresentationState((s) => s.boundUpdateElement);
  const setPaletteDropTarget = usePresentationState(
    (s) => s.setPaletteDropTarget,
  );
  const [inlineChartEditorData, setInlineChartEditorData] =
    useState<InlineChartEditorData | null>(chartEditorData);
  const [removedSankeyLinks, setRemovedSankeyLinks] = useState<
    RemovedSankeyCycleLink[]
  >([]);
  const [focusedChartVariantIndex, setFocusedChartVariantIndex] = useState(0);
  const [chartSearchQuery, setChartSearchQuery] = useState("");
  const chartVariantRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const applyChartVariantTimeoutRef = useRef<ReturnType<
    typeof setTimeout
  > | null>(null);

  useEffect(() => {
    setInlineChartEditorData(chartEditorData);
  }, [chartEditorData]);

  // Determine if we're editing an inline chart (via boundUpdateElement) or root image chart
  const isInlineChartEditing = !!boundUpdateElement && !!chartEditorData;
  const activeInlineChartData = isInlineChartEditing
    ? inlineChartEditorData
    : null;

  // Get current slide data for root image chart editing
  const currentSlide = slides.find((s) => s.id === slideId);
  const rootImage = currentSlide?.rootImage;

  // Chart properties - use chartEditorData for inline charts, rootImage for root image charts
  const chartType = isInlineChartEditing
    ? (activeInlineChartData?.chartType ?? "")
    : (rootImage?.chartType ?? "");
  const chartData = isInlineChartEditing
    ? (activeInlineChartData?.chartData as ChartDataType | undefined)
    : (rootImage?.chartData as ChartDataType | undefined);
  const chartOptions = isInlineChartEditing
    ? (activeInlineChartData?.chartOptions ?? {})
    : ((rootImage?.chartOptions ?? {}) as Record<string, unknown>);

  const normalizeTitle = (title?: AxisConfig["title"]) =>
    typeof title === "string" ? { text: title } : (title ?? {});
  const xAxisConfig = (chartOptions?.xAxis as AxisConfig) ?? {};
  const yAxisConfig = (chartOptions?.yAxis as AxisConfig) ?? {};

  // Get compatible chart types for conversion
  const compatibleChartTypes = useMemo(
    () =>
      ALL_CHART_TYPES.filter((chart) =>
        areChartTypesCompatible(chartType, chart.type),
      ),
    [chartType],
  );
  const chartVariants = useMemo(
    () => generateChartVariants(compatibleChartTypes),
    [compatibleChartTypes],
  );
  const filteredChartVariants = useMemo(
    () =>
      chartVariants.filter((variant) => {
        const groupName = getChartVariantGroupName(variant.type);

        return matchesPanelSearch(chartSearchQuery, [
          optionLabel(variant.name),
          optionLabel(groupName),
          variant.name,
          variant.type,
          groupName,
        ]);
      }),
    [chartSearchQuery, chartVariants, optionLabel],
  );
  const groupedChartVariants = useMemo(() => {
    return filteredChartVariants.reduce<Record<string, ChartVariant[]>>(
      (acc, variant) => {
        const groupName = getChartVariantGroupName(variant.type);
        const group = acc[groupName] ?? [];

        group.push(variant);
        acc[groupName] = group;
        return acc;
      },
      {},
    );
  }, [filteredChartVariants]);

  useEffect(() => {
    chartVariantRefs.current = chartVariantRefs.current.slice(
      0,
      filteredChartVariants.length,
    );
  }, [filteredChartVariants.length]);

  useEffect(() => {
    setFocusedChartVariantIndex(0);
  }, [chartSearchQuery]);

  useEffect(() => {
    window.requestAnimationFrame(() => {
      chartVariantRefs.current[focusedChartVariantIndex]?.focus();
    });
  }, [focusedChartVariantIndex]);

  useEffect(
    () => () => {
      if (applyChartVariantTimeoutRef.current) {
        clearTimeout(applyChartVariantTimeoutRef.current);
      }
    },
    [],
  );

  // Chart title and subtitle
  const chartTitle = (chartOptions?.title as { text?: string })?.text ?? "";
  const chartSubtitle =
    (chartOptions?.subtitle as { text?: string })?.text ?? "";

  const showLegend = (chartOptions?.showLegend as boolean) !== false;
  const legendPosition =
    (chartOptions?.legend as { position?: string })?.position ?? "bottom";
  const legacyShowGrid = (chartOptions?.showGrid as boolean) !== false;
  const showAxisLabels = (chartOptions?.showAxisLabels as boolean) ?? true;
  const xAxisLabelEnabled = xAxisConfig.label?.enabled ?? showAxisLabels;
  const yAxisLabelEnabled = yAxisConfig.label?.enabled ?? showAxisLabels;
  const xAxisGridEnabled = xAxisConfig.gridLine?.enabled ?? false;
  const yAxisGridEnabled = yAxisConfig.gridLine?.enabled ?? legacyShowGrid;
  const xAxisTitleConfig = normalizeTitle(xAxisConfig.title);
  const xAxisTitleText = xAxisTitleConfig.text ?? "";
  const yAxisTitleConfig = normalizeTitle(yAxisConfig.title);
  const yAxisTitleText = yAxisTitleConfig.text ?? "";
  const xAxisTitleEnabled =
    xAxisTitleConfig.enabled ?? Boolean(xAxisTitleConfig.text);
  const yAxisTitleEnabled =
    yAxisTitleConfig.enabled ?? Boolean(yAxisTitleConfig.text);
  const variant = (chartOptions?.variant as string) ?? "default";
  const interpolation = (chartOptions?.interpolation as string) ?? "smooth";
  const scatterShape = (chartOptions?.scatterShape as string) ?? "circle";
  const seriesChartTypes =
    (chartOptions?.seriesChartTypes as Record<string, SeriesChartType>) ?? {};

  // Animation settings
  const animationEnabled =
    (chartOptions?.disableAnimation as boolean) === false ||
    (chartOptions?.animation as { enabled?: boolean })?.enabled === true;
  const animationDuration =
    (chartOptions?.animation as { duration?: number })?.duration ?? 500;

  // Background settings
  const backgroundFill =
    (chartOptions?.background as { fill?: string })?.fill ?? "";
  const backgroundVisible =
    (chartOptions?.background as { visible?: boolean })?.visible ?? false;

  // Donut chart inner labels
  type InnerLabelConfig = {
    text: string;
    fontWeight?: "normal" | "bold";
    fontSize?: number;
    color?: string;
    spacing?: number;
  };
  const innerLabels = (chartOptions?.innerLabels as InnerLabelConfig[]) ?? [];
  const innerCircleFill =
    (chartOptions?.innerCircle as { fill?: string })?.fill ?? "";
  const innerRadiusRatio = (chartOptions?.innerRadiusRatio as number) ?? 0.7;
  const innerLabelTitle = innerLabels[0]?.text ?? "";
  const innerLabelValue = innerLabels[1]?.text ?? "";

  // Check if chart type supports axes
  const supportsAxes = ![
    "chart-pie",
    "chart-donut",
    "chart-radar",
    "chart-radial-bar",
    "chart-nightingale",
    "chart-radial-column",
    "chart-sunburst",
    "chart-sankey",
    "chart-chord",
    "chart-funnel",
    "chart-cone-funnel",
    "chart-pyramid",
    "chart-radial-gauge",
    "chart-linear-gauge",
    "chart-treemap",
  ].includes(chartType);

  // Check if this is a donut chart
  const isDonutChart = chartType === DONUT_CHART_ELEMENT;

  const isComposedChart = chartType === COMPOSED_CHART_ELEMENT;
  const supportsVariant = VARIANT_SUPPORTED_TYPES.includes(chartType);
  const supportsCurveType = CURVE_TYPE_SUPPORTED.includes(chartType);
  const supportsScatterShape = SCATTER_SHAPE_SUPPORTED.includes(chartType);
  const supportsOrientation = ORIENTATION_SUPPORTED_TYPES.includes(chartType);

  // Gauge chart detection
  const isRadialGauge = chartType === RADIAL_GAUGE_ELEMENT;
  const isLinearGauge = chartType === LINEAR_GAUGE_ELEMENT;
  const isGaugeChart = isRadialGauge || isLinearGauge;

  // Orientation value
  const orientation = (chartOptions?.orientation as string) ?? "vertical";

  // Gauge-specific options
  const needleEnabled =
    (chartOptions?.needle as { enabled?: boolean })?.enabled ?? false;
  const barEnabled =
    (chartOptions?.bar as { enabled?: boolean })?.enabled ?? true;

  // Get gauge value from chart data
  const getGaugeValue = (): number => {
    if (typeof chartData === "number") return chartData;
    if (
      typeof chartData === "object" &&
      chartData !== null &&
      "value" in chartData
    ) {
      return (chartData as { value: number }).value;
    }
    if (Array.isArray(chartData) && chartData.length > 0) {
      const firstItem = chartData[0] as Record<string, unknown>;
      const numericKey = Object.keys(firstItem).find(
        (key) => typeof firstItem[key] === "number",
      );
      if (numericKey) return firstItem[numericKey] as number;
    }
    return 50;
  };

  const handleGaugeValueChange = (newValue: number) => {
    if (!currentSlide) return;
    const clampedValue = Math.min(100, Math.max(0, newValue));
    handleChartDataUpdate([{ value: clampedValue }]);
  };

  // Determine chart data mode
  const chartDataMode: ChartDataMode =
    (getChartDataCategory(chartType) as ChartDataMode | null) ?? "categorical";

  const updateInlineChartEditorData = useCallback(
    (updates: Partial<InlineChartEditorData>) => {
      setInlineChartEditorData((current) =>
        current
          ? {
              ...current,
              ...updates,
              chartOptions: updates.chartOptions ?? current.chartOptions,
            }
          : current,
      );
    },
    [],
  );

  // Update chart options handler
  const updateChartOption = (key: string, value: unknown) => {
    // For inline charts, use boundUpdateElement
    setPaletteDropTarget(null);

    if (isInlineChartEditing && boundUpdateElement) {
      boundUpdateElement({ [key]: value, [PALETTE_DROP_MUTABLE_KEY]: false });
      updateInlineChartEditorData({
        chartOptions: {
          ...chartOptions,
          [key]: value,
        },
      });
      return;
    }

    // For root image charts, update via setSlides
    if (!currentSlide) return;

    setSlides(
      slides.map((slide) =>
        slide.id === slideId
          ? {
              ...slide,
              rootImage: {
                ...slide.rootImage!,
                chartOptions: {
                  ...slide.rootImage?.chartOptions,
                  [key]: value,
                },
                paletteDropMutable: false,
              },
            }
          : slide,
      ),
    );
    void saveImmediately();
  };

  // Update multiple chart options handler
  const updateChartOptions = (updates: Record<string, unknown>) => {
    // For inline charts, use boundUpdateElement
    setPaletteDropTarget(null);

    if (isInlineChartEditing && boundUpdateElement) {
      boundUpdateElement({ ...updates, [PALETTE_DROP_MUTABLE_KEY]: false });
      updateInlineChartEditorData({
        chartOptions: {
          ...chartOptions,
          ...updates,
        },
      });
      return;
    }

    // For root image charts, update via setSlides
    if (!currentSlide) return;

    setSlides(
      slides.map((slide) =>
        slide.id === slideId
          ? {
              ...slide,
              rootImage: {
                ...slide.rootImage!,
                chartOptions: {
                  ...slide.rootImage?.chartOptions,
                  ...updates,
                },
                paletteDropMutable: false,
              },
            }
          : slide,
      ),
    );
    void saveImmediately();
  };

  // Update chart data handler
  const handleChartDataUpdate = (newData: ChartDataType) => {
    // For inline charts, use boundUpdateElement
    setPaletteDropTarget(null);

    if (isInlineChartEditing && boundUpdateElement) {
      boundUpdateElement({
        data: newData,
        [PALETTE_DROP_MUTABLE_KEY]: false,
      });
      updateInlineChartEditorData({ chartData: newData });
      return;
    }

    // For root image charts, update via setSlides
    if (!currentSlide) return;

    setSlides(
      slides.map((slide) =>
        slide.id === slideId
          ? {
              ...slide,
              rootImage: {
                ...slide.rootImage!,
                chartData: newData,
                paletteDropMutable: false,
              },
            }
          : slide,
      ),
    );
    void saveImmediately();
  };

  // Update series chart types handler (for composed charts)
  const handleSeriesChartTypesUpdate = (
    types: Record<string, SeriesChartType>,
  ) => {
    updateChartOption("seriesChartTypes", types);
  };

  const updateAxisOption = (
    axisKey: "xAxis" | "yAxis",
    updates: Partial<AxisConfig>,
  ) => {
    const currentAxis = axisKey === "xAxis" ? xAxisConfig : yAxisConfig;
    const nextTitle = normalizeTitle(
      updates.title ?? currentAxis.title ?? undefined,
    );

    updateChartOption(axisKey, {
      ...currentAxis,
      ...updates,
      label: {
        ...currentAxis.label,
        ...updates.label,
      },
      gridLine: {
        ...currentAxis.gridLine,
        ...updates.gridLine,
      },
      title:
        updates.title !== undefined
          ? nextTitle
          : (currentAxis.title ?? nextTitle),
    });
  };

  // Remove chart handler
  const handleRemoveChart = () => {
    if (!currentSlide) return;
    setPaletteDropTarget(null);

    setSlides(
      slides.map((slide) =>
        slide.id === slideId
          ? {
              ...slide,
              rootImage: {
                ...slide.rootImage!,
                chartType: undefined,
                chartData: undefined,
                chartOptions: undefined,
                paletteDropMutable: false,
              },
            }
          : slide,
      ),
    );
    void saveImmediately();
    closeChartEditor();
  };

  const applyChartVariant = useCallback(
    (chartVariant: ChartVariant) => {
      if (applyChartVariantTimeoutRef.current) {
        clearTimeout(applyChartVariantTimeoutRef.current);
        applyChartVariantTimeoutRef.current = null;
      }

      const nextOptions = chartVariant.options ?? {};
      const sankeySanitization =
        chartVariant.type === SANKEY_CHART_ELEMENT
          ? sanitizeSankeyCycleData(chartData)
          : null;
      const nextChartData = sankeySanitization?.data ?? chartData;

      if (sankeySanitization && sankeySanitization.removedLinks.length > 0) {
        setRemovedSankeyLinks(sankeySanitization.removedLinks);
      }

      setPaletteDropTarget(null);

      if (isInlineChartEditing && boundUpdateElement) {
        boundUpdateElement(
          chartVariant.type !== chartType
            ? {
                type: chartVariant.type,
                data: nextChartData,
                ...nextOptions,
                [PALETTE_DROP_MUTABLE_KEY]: false,
              }
            : {
                data: nextChartData,
                ...nextOptions,
                [PALETTE_DROP_MUTABLE_KEY]: false,
              },
        );
        updateInlineChartEditorData({
          chartType: chartVariant.type,
          chartData: nextChartData,
          chartOptions: {
            ...chartOptions,
            ...nextOptions,
          },
        });
        return;
      }

      if (!currentSlide) return;

      setSlides(
        slides.map((slide) =>
          slide.id === slideId
            ? {
                ...slide,
                rootImage: {
                  ...slide.rootImage!,
                  ...(chartVariant.type !== chartType
                    ? { chartType: chartVariant.type }
                    : {}),
                  chartData: nextChartData,
                  chartOptions: {
                    ...slide.rootImage?.chartOptions,
                    ...nextOptions,
                  },
                  paletteDropMutable: false,
                },
              }
            : slide,
        ),
      );
      void saveImmediately();
    },
    [
      boundUpdateElement,
      chartData,
      chartOptions,
      chartType,
      currentSlide,
      isInlineChartEditing,
      saveImmediately,
      setSlides,
      setPaletteDropTarget,
      slideId,
      slides,
      updateInlineChartEditorData,
    ],
  );

  const scheduleChartVariantApply = useCallback(
    (chartVariant: ChartVariant, index: number) => {
      if (applyChartVariantTimeoutRef.current) {
        clearTimeout(applyChartVariantTimeoutRef.current);
      }

      applyChartVariantTimeoutRef.current = setTimeout(() => {
        applyChartVariantTimeoutRef.current = null;
        applyChartVariant(chartVariant);

        window.requestAnimationFrame(() => {
          chartVariantRefs.current[index]?.focus();
        });
      }, KEYBOARD_APPLY_DELAY_MS);
    },
    [applyChartVariant],
  );

  const focusChartVariant = useCallback(
    (nextIndex: number, shouldApply = false) => {
      if (filteredChartVariants.length === 0) return;

      const boundedIndex =
        (nextIndex + filteredChartVariants.length) %
        filteredChartVariants.length;
      const chartVariant = filteredChartVariants[boundedIndex];

      setFocusedChartVariantIndex(boundedIndex);

      if (shouldApply && chartVariant) {
        scheduleChartVariantApply(chartVariant, boundedIndex);
      }

      window.requestAnimationFrame(() => {
        chartVariantRefs.current[boundedIndex]?.scrollIntoView({
          block: "nearest",
          behavior: "smooth",
        });
        chartVariantRefs.current[boundedIndex]?.focus();
      });
    },
    [filteredChartVariants, scheduleChartVariantApply],
  );

  const handleChartVariantKeyDown = useCallback(
    (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
      switch (event.key) {
        case "ArrowLeft":
        case "ArrowUp":
          event.preventDefault();
          event.stopPropagation();
          focusChartVariant(index - 1, true);
          break;
        case "ArrowRight":
        case "ArrowDown":
          event.preventDefault();
          event.stopPropagation();
          focusChartVariant(index + 1, true);
          break;
        case "Home":
          event.preventDefault();
          event.stopPropagation();
          focusChartVariant(0, true);
          break;
        case "End":
          event.preventDefault();
          event.stopPropagation();
          focusChartVariant(filteredChartVariants.length - 1, true);
          break;
        case "Enter": {
          event.preventDefault();
          event.stopPropagation();
          const chartVariant = filteredChartVariants[index];
          if (chartVariant) {
            applyChartVariant(chartVariant);
          }
          break;
        }
      }
    },
    [applyChartVariant, filteredChartVariants, focusChartVariant],
  );

  // If no chart data, show empty state
  if (!chartType || !chartData) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center">
        <p className="text-sm text-muted-foreground">
          {t("noChartDataAvailableDropAChartElement")}
        </p>
      </div>
    );
  }

  const chartDisplayName = CHART_TYPE_NAMES[chartType] ?? t("chart");

  return (
    <>
      <Tabs defaultValue="conversion" className="flex h-full flex-col">
        <div className="border-b px-2 py-1">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="conversion">{t("conversion")}</TabsTrigger>
            <TabsTrigger value="data">{t("data")}</TabsTrigger>
            <TabsTrigger value="customize">{t("customize")}</TabsTrigger>
          </TabsList>
        </div>

        <ScrollArea className="flex-1">
          {/* CONVERSION TAB */}
          <TabsContent value="conversion" className="m-0">
            <div className="space-y-6 p-6">
              {/* Chart Conversion Options */}
              <div className="space-y-2">
                <Label className="text-sm font-medium">{t("transformChart")}</Label>
                <p className="text-xs text-muted-foreground">
                  {t("clickAChartVariantToTransformYourData")}
                </p>
              </div>

              <PanelSearchFilter
                className="-mx-6 border-y"
                onQueryChange={setChartSearchQuery}
                placeholder={t("searchChartTypes")}
                query={chartSearchQuery}
              />

              {filteredChartVariants.length > 0 ? (
                Object.entries(groupedChartVariants).map(
                  ([groupName, groupChartVariants]) => (
                    <div key={groupName} className="space-y-3">
                      {/* Show group header */}
                      <h3 className="text-xs font-medium text-muted-foreground">
                        {optionLabel(groupName)}
                      </h3>
                      <div className="grid grid-cols-2 gap-3">
                        {groupChartVariants.map((variant) => {
                          const absoluteIndex =
                            filteredChartVariants.indexOf(variant);
                          // Check if this variant matches current chart type AND options
                          const isCurrentVariant =
                            chartType === variant.type &&
                            (variant.options?.orientation === undefined ||
                              variant.options?.orientation ===
                                (chartOptions?.orientation ?? "vertical")) &&
                            (variant.options?.interpolation === undefined ||
                              variant.options?.interpolation ===
                                (chartOptions?.interpolation ?? "smooth")) &&
                            (variant.options?.variant === undefined ||
                              variant.options?.variant ===
                                (chartOptions?.variant ?? "default")) &&
                            (variant.options?.needle === undefined ||
                              JSON.stringify(variant.options?.needle) ===
                                JSON.stringify(chartOptions?.needle)) &&
                            (variant.options?.bar === undefined ||
                              JSON.stringify(variant.options?.bar) ===
                                JSON.stringify(chartOptions?.bar));

                          return (
                            <button
                              key={`${variant.type}-${optionLabel(variant.name)}-${absoluteIndex}`}
                              ref={(node) => {
                                if (absoluteIndex >= 0) {
                                  chartVariantRefs.current[absoluteIndex] =
                                    node;
                                }
                              }}
                              type="button"
                              aria-pressed={isCurrentVariant}
                              tabIndex={
                                absoluteIndex === focusedChartVariantIndex
                                  ? 0
                                  : -1
                              }
                              data-panel-arrow-target="true"
                              onClick={() => applyChartVariant(variant)}
                              onFocus={() =>
                                setFocusedChartVariantIndex(absoluteIndex)
                              }
                              onKeyDown={(event) =>
                                handleChartVariantKeyDown(event, absoluteIndex)
                              }
                              className={cn(
                                "group relative flex flex-col items-center justify-center gap-2 rounded-lg border-2 p-3 transition-all hover:border-primary/50 hover:bg-accent focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none",
                                isCurrentVariant
                                  ? "border-primary bg-primary/5"
                                  : "border-border",
                                absoluteIndex === focusedChartVariantIndex &&
                                  "ring-1 ring-primary",
                              )}
                            >
                              {isCurrentVariant && (
                                <div className="absolute top-2 right-2 z-10 rounded-full bg-primary p-1">
                                  <Check className="h-3 w-3 text-primary-foreground" />
                                </div>
                              )}
                              <div className="w-full overflow-hidden rounded-md bg-background/50">
                                <InteractiveChartPreview
                                  chartType={variant.type}
                                  variantOptions={variant.options}
                                  className="h-full w-full"
                                />
                              </div>
                              <span className="text-center text-xs font-medium">
                                {optionLabel(variant.name)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ),
                )
              ) : (
                <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
                  {t("noChartVariantsMatchYourSearch")}
                </div>
              )}
            </div>
          </TabsContent>

          {/* DATA TAB */}
          <TabsContent value="data" className="m-0">
            <div className="space-y-6 p-6">
              {/* Edit Data Button */}
              <div className="space-y-2">
                <Label className="text-sm font-medium">{t("editChartData")}</Label>
                <Button
                  onClick={() => setChartDataEditorOpen(true)}
                  className="w-full justify-start gap-2"
                  variant="outline"
                >
                  <Edit3 className="h-4 w-4" />
                  {t("editChartData")}
                </Button>
              </div>

              {/* Gauge Value Input (for gauge charts) */}
              {isGaugeChart && (
                <div className="space-y-2">
                  <Label className="text-xs text-muted-foreground">
                    {t("gaugeValue")}
                  </Label>
                  <BlurInput
                    type="number"
                    value={getGaugeValue()}
                    onChange={(value) =>
                      handleGaugeValueChange(Number(value) || 0)
                    }
                    min={0}
                    max={100}
                    className="[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                  <p className="text-xs text-muted-foreground">
                    {t("valueBetween0100")}
                  </p>
                </div>
              )}
            </div>
          </TabsContent>

          {/* CUSTOMIZE TAB */}
          <TabsContent value="customize" className="m-0">
            <div className="space-y-6 p-6">
              {/* Chart Variant (for supported types) */}
              {supportsVariant && (
                <div className="space-y-2">
                  <Label className="text-xs text-muted-foreground">
                    {t("variant")}
                  </Label>
                  <Select
                    value={variant}
                    onValueChange={(v) => updateChartOption("variant", v)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={t("selectVariant")} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="default">{t("default")}</SelectItem>
                      {chartType === "chart-bar" && (
                        <SelectItem value="stacked">{t("stacked")}</SelectItem>
                      )}
                      {chartType === "chart-area" && (
                        <SelectItem value="stacked">{t("stacked")}</SelectItem>
                      )}
                      {chartType === "chart-pie" && (
                        <SelectItem value="donut">{t("donut")}</SelectItem>
                      )}
                      {chartType === "chart-radar" && (
                        <SelectItem value="outline">{t("outline")}</SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {/* Interpolation (for line/area charts) */}
              {supportsCurveType && (
                <div className="space-y-2">
                  <Label className="text-xs text-muted-foreground">
                    {t("interpolation")}
                  </Label>
                  <Select
                    value={interpolation}
                    onValueChange={(v) => updateChartOption("interpolation", v)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={t("selectInterpolation")} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="linear">{t("linear")}</SelectItem>
                      <SelectItem value="smooth">{t("smooth")}</SelectItem>
                      <SelectItem value="step">{t("step")}</SelectItem>
                      <SelectItem value="step-start">{t("stepStart")}</SelectItem>
                      <SelectItem value="step-end">{t("stepEnd")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              {/* Scatter Shape (for scatter charts) */}
              {supportsScatterShape && (
                <div className="space-y-2">
                  <Label className="text-xs text-muted-foreground">
                    {t("pointShape")}
                  </Label>
                  <Select
                    value={scatterShape}
                    onValueChange={(v) => updateChartOption("scatterShape", v)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={t("selectShape")} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="circle">{t("circle")}</SelectItem>
                      <SelectItem value="cross">{t("cross")}</SelectItem>
                      <SelectItem value="diamond">{t("diamond")}</SelectItem>
                      <SelectItem value="heart">{t("heart")}</SelectItem>
                      <SelectItem value="pin">{t("pin")}</SelectItem>
                      <SelectItem value="plus">{t("plus")}</SelectItem>
                      <SelectItem value="square">{t("square")}</SelectItem>
                      <SelectItem value="star">{t("star")}</SelectItem>
                      <SelectItem value="triangle">{t("triangle")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              {/* Orientation (for supported chart types) */}
              {supportsOrientation && (
                <div className="space-y-2">
                  <Label className="text-xs text-muted-foreground">
                    {t("orientation")}
                  </Label>
                  <Select
                    value={orientation}
                    onValueChange={(v) => updateChartOption("orientation", v)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={t("selectOrientation")} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="vertical">{t("vertical")}</SelectItem>
                      <SelectItem value="horizontal">{t("horizontal")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              {/* Radial Gauge specific controls */}
              {isRadialGauge && (
                <div className="space-y-4 rounded-lg border p-4">
                  <Label className="text-sm font-medium">{t("gaugeOptions")}</Label>
                  <div className="flex items-center justify-between">
                    <Label htmlFor="needle-enabled" className="text-sm">
                      {t("showNeedle")}
                    </Label>
                    <Switch
                      id="needle-enabled"
                      checked={needleEnabled}
                      onCheckedChange={(checked) =>
                        updateChartOption("needle", { enabled: checked })
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <Label htmlFor="bar-enabled" className="text-sm">
                      {t("showBar")}
                    </Label>
                    <Switch
                      id="bar-enabled"
                      checked={barEnabled}
                      onCheckedChange={(checked) =>
                        updateChartOption("bar", { enabled: checked })
                      }
                    />
                  </div>
                </div>
              )}

              {/* Chart Title & Subtitle */}
              <div className="space-y-3">
                <Label className="text-xs text-muted-foreground">
                  {t("chartLabels")}
                </Label>
                <div className="space-y-2">
                  <BlurInput
                    id="chart-title"
                    placeholder={t("chartTitle")}
                    value={chartTitle}
                    onChange={(value) =>
                      updateChartOption("title", { text: String(value) })
                    }
                  />
                  <BlurInput
                    id="chart-subtitle"
                    placeholder={t("chartSubtitle")}
                    value={chartSubtitle}
                    onChange={(value) =>
                      updateChartOption("subtitle", { text: String(value) })
                    }
                  />
                </div>
              </div>

              {/* Legend Settings */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="legend-toggle">{t("legend")}</Label>
                  <Switch
                    id="legend-toggle"
                    checked={showLegend}
                    onCheckedChange={(checked) => {
                      updateChartOptions({
                        showLegend: checked,
                        legend: {
                          enabled: checked,
                          position: legendPosition,
                        },
                      });
                    }}
                  />
                </div>
                <div
                  className={cn(
                    "rounded-lg border p-3 transition-opacity",
                    !showLegend && "opacity-50",
                  )}
                >
                  <Label htmlFor="legend-position" className="text-xs">
                    {t("position")}
                  </Label>
                  <Select
                    value={legendPosition}
                    disabled={!showLegend}
                    onValueChange={(value) => {
                      updateChartOptions({
                        showLegend: showLegend,
                        legend: {
                          enabled: showLegend,
                          position: value,
                        },
                      });
                    }}
                  >
                    <SelectTrigger id="legend-position" className="mt-1.5">
                      <SelectValue placeholder={t("position")} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="top">{t("top")}</SelectItem>
                      <SelectItem value="right">{t("right")}</SelectItem>
                      <SelectItem value="bottom">{t("bottom")}</SelectItem>
                      <SelectItem value="left">{t("left")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Animation Settings */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="animation-toggle">{t("animation")}</Label>
                  <Switch
                    id="animation-toggle"
                    checked={animationEnabled}
                    onCheckedChange={(checked) => {
                      updateChartOptions({
                        disableAnimation: !checked,
                        animation: {
                          enabled: checked,
                          duration: animationDuration,
                        },
                      });
                    }}
                  />
                </div>
                <div
                  className={cn(
                    "rounded-lg border p-3 transition-opacity",
                    !animationEnabled && "opacity-50",
                  )}
                >
                  <div className="flex items-center justify-between">
                    <Label htmlFor="animation-duration" className="text-xs">
                      {t("duration")}
                    </Label>
                    <span className="text-xs text-muted-foreground">
                      {animationDuration}{t("ms")}
                    </span>
                  </div>
                  <Slider
                    id="animation-duration"
                    min={100}
                    max={2000}
                    step={100}
                    value={[animationDuration]}
                    disabled={!animationEnabled}
                    onValueChange={([value]) => {
                      updateChartOption("animation", {
                        enabled: animationEnabled,
                        duration: value,
                      });
                    }}
                    className="mt-2"
                  />
                </div>
              </div>

              {/* Background Settings */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="background-toggle">{t("background")}</Label>
                  <Switch
                    id="background-toggle"
                    checked={backgroundVisible}
                    onCheckedChange={(checked) => {
                      updateChartOptions({
                        background: {
                          fill: backgroundFill,
                          visible: checked,
                        },
                      });
                    }}
                  />
                </div>
                <div
                  className={cn(
                    "rounded-lg border p-3 transition-opacity",
                    !backgroundVisible && "opacity-50",
                  )}
                >
                  <Label htmlFor="background-fill" className="text-xs">
                    {t("color")}
                  </Label>
                  <div className="mt-1.5 flex gap-2">
                    <Input
                      id="background-fill"
                      type="color"
                      value={backgroundFill || "#ffffff"}
                      disabled={!backgroundVisible}
                      onChange={(e) => {
                        updateChartOption("background", {
                          fill: e.target.value,
                          visible: backgroundVisible,
                        });
                      }}
                      className="h-8 w-12 p-1"
                    />
                    <BlurInput
                      value={backgroundFill}
                      disabled={!backgroundVisible}
                      onChange={(value) => {
                        updateChartOption("background", {
                          fill: String(value),
                          visible: backgroundVisible,
                        });
                      }}
                      placeholder="#ffffff"
                      className="flex-1"
                    />
                  </div>
                </div>
              </div>

              {/* Donut Inner Labels - Only for Donut Charts */}
              {isDonutChart && (
                <div className="space-y-3 rounded-lg border p-4">
                  <h5 className="text-sm font-medium">{t("innerLabels")}</h5>
                  <div className="space-y-2">
                    <BlurInput
                      id="inner-label-title"
                      placeholder={t("titleEGTotal")}
                      value={innerLabelTitle}
                      onChange={(value) => {
                        const newLabels: InnerLabelConfig[] = [];
                        if (value) {
                          newLabels.push({
                            text: String(value),
                            fontWeight: "bold",
                          });
                        }
                        if (innerLabelValue) {
                          newLabels.push({
                            text: innerLabelValue,
                            spacing: 4,
                            fontSize: 32,
                          });
                        }
                        updateChartOption("innerLabels", newLabels);
                      }}
                    />
                    <BlurInput
                      id="inner-label-value"
                      placeholder={t("valueEG100000")}
                      value={innerLabelValue}
                      onChange={(value) => {
                        const newLabels: InnerLabelConfig[] = [];
                        if (innerLabelTitle) {
                          newLabels.push({
                            text: innerLabelTitle,
                            fontWeight: "bold",
                          });
                        }
                        if (value) {
                          newLabels.push({
                            text: String(value),
                            spacing: 4,
                            fontSize: 32,
                          });
                        }
                        updateChartOption("innerLabels", newLabels);
                      }}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="inner-circle-fill" className="text-xs">
                      {t("backgroundColor")}
                    </Label>
                    <div className="flex gap-2">
                      <Input
                        id="inner-circle-fill"
                        type="color"
                        value={innerCircleFill || "#f0f0f0"}
                        onChange={(e) =>
                          updateChartOption("innerCircle", {
                            fill: e.target.value,
                          })
                        }
                        className="h-8 w-12 p-1"
                      />
                      <BlurInput
                        value={innerCircleFill}
                        onChange={(value) =>
                          updateChartOption("innerCircle", {
                            fill: String(value),
                          })
                        }
                        placeholder="#f0f0f0"
                        className="flex-1"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="inner-radius-ratio" className="text-xs">
                        {t("innerRadius")} {Math.round(innerRadiusRatio * 100)}%
                      </Label>
                    </div>
                    <Slider
                      id="inner-radius-ratio"
                      min={0}
                      max={100}
                      step={5}
                      value={[Math.round(innerRadiusRatio * 100)]}
                      onValueChange={([value]) => {
                        if (value !== undefined) {
                          updateChartOption("innerRadiusRatio", value / 100);
                        }
                      }}
                    />
                  </div>
                </div>
              )}

              {/* Axis controls - only for charts with axes */}
              {supportsAxes && (
                <div className="space-y-4 rounded-lg border p-4">
                  <div className="flex items-center justify-between">
                    <Label className="text-sm font-medium">{t("xAxis")}</Label>
                    <div className="flex gap-3">
                      <div className="flex items-center gap-2">
                        <Label htmlFor="x-axis-labels" className="text-xs">
                          {t("labels")}
                        </Label>
                        <Switch
                          id="x-axis-labels"
                          checked={xAxisLabelEnabled}
                          onCheckedChange={(checked) =>
                            updateAxisOption("xAxis", {
                              label: { enabled: checked },
                            })
                          }
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <Label htmlFor="x-axis-grid" className="text-xs">
                          {t("grid")}
                        </Label>
                        <Switch
                          id="x-axis-grid"
                          checked={xAxisGridEnabled}
                          onCheckedChange={(checked) =>
                            updateAxisOption("xAxis", {
                              gridLine: { enabled: checked },
                            })
                          }
                        />
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <Label htmlFor="x-axis-title-toggle" className="text-xs">
                      {t("title")}
                    </Label>
                    <Switch
                      id="x-axis-title-toggle"
                      checked={xAxisTitleEnabled}
                      onCheckedChange={(checked) =>
                        updateAxisOption("xAxis", {
                          title: { ...xAxisTitleConfig, enabled: checked },
                        })
                      }
                    />
                  </div>
                  <BlurInput
                    id="x-axis-title"
                    placeholder={t("xAxisTitle")}
                    value={xAxisTitleText}
                    disabled={!xAxisTitleEnabled}
                    onChange={(value) =>
                      updateAxisOption("xAxis", {
                        title: { ...xAxisTitleConfig, text: String(value) },
                      })
                    }
                  />

                  <div className="h-px bg-border" />

                  <div className="flex items-center justify-between">
                    <Label className="text-sm font-medium">{t("yAxis")}</Label>
                    <div className="flex gap-3">
                      <div className="flex items-center gap-2">
                        <Label htmlFor="y-axis-labels" className="text-xs">
                          {t("labels")}
                        </Label>
                        <Switch
                          id="y-axis-labels"
                          checked={yAxisLabelEnabled}
                          onCheckedChange={(checked) =>
                            updateAxisOption("yAxis", {
                              label: { enabled: checked },
                            })
                          }
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <Label htmlFor="y-axis-grid" className="text-xs">
                          {t("grid")}
                        </Label>
                        <Switch
                          id="y-axis-grid"
                          checked={yAxisGridEnabled}
                          onCheckedChange={(checked) =>
                            updateAxisOption("yAxis", {
                              gridLine: { enabled: checked },
                            })
                          }
                        />
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <Label htmlFor="y-axis-title-toggle" className="text-xs">
                      {t("title")}
                    </Label>
                    <Switch
                      id="y-axis-title-toggle"
                      checked={yAxisTitleEnabled}
                      onCheckedChange={(checked) =>
                        updateAxisOption("yAxis", {
                          title: { ...yAxisTitleConfig, enabled: checked },
                        })
                      }
                    />
                  </div>
                  <BlurInput
                    id="y-axis-title"
                    placeholder={t("yAxisTitle")}
                    value={yAxisTitleText}
                    disabled={!yAxisTitleEnabled}
                    onChange={(value) =>
                      updateAxisOption("yAxis", {
                        title: { ...yAxisTitleConfig, text: String(value) },
                      })
                    }
                  />
                </div>
              )}

              {/* Remove Chart */}
              <div className="border-t pt-4">
                <Button
                  variant="destructive"
                  className="w-full gap-2"
                  onClick={handleRemoveChart}
                >
                  <Trash2 className="h-4 w-4" />
                  {t("removeChart")}
                </Button>
              </div>
            </div>
          </TabsContent>
        </ScrollArea>
      </Tabs>

      <Dialog
        open={removedSankeyLinks.length > 0}
        onOpenChange={(open) => {
          if (!open) {
            setRemovedSankeyLinks([]);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("sankeyCycleRemoved")}</DialogTitle>
            <DialogDescription>
              {t("sankeyChartsCannotContainCircularFlowPathsThe")}{" "}
              {removedSankeyLinks.length === 1
                ? "1 link"
                : `${removedSankeyLinks.length} links`}{" "}
              {t("thatWouldCreateACycle")}
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-md border bg-muted/30 p-3 text-sm">
            <div className="space-y-1">
              {removedSankeyLinks.slice(0, 4).map((link) => (
                <div
                  key={`${link.index}-${link.source}-${link.target}`}
                  className="text-muted-foreground"
                >
                  {link.source} {"->"} {link.target}
                </div>
              ))}
            </div>
            {removedSankeyLinks.length > 4 && (
              <p className="mt-2 text-xs text-muted-foreground">
                {removedSankeyLinks.length - 4} {t("moreRemoved")}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button onClick={() => setRemovedSankeyLinks([])}>
              {t("closeWarning")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Chart Data Editor Dialog */}
      <ChartDataEditorDialog
        open={chartDataEditorOpen}
        onOpenChange={setChartDataEditorOpen}
        data={chartData || []}
        onDataChange={handleChartDataUpdate}
        chartType={chartDataMode}
        title={t("editDataFor", { name: optionLabel(chartDisplayName) })}
        isComposedChart={isComposedChart}
        seriesChartTypes={seriesChartTypes}
        onSeriesChartTypesChange={handleSeriesChartTypesUpdate}
        previewChartType={chartType}
        chartOptions={chartOptions}
      />
    </>
  );
}
