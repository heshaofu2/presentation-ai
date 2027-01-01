import { slideImageId } from "@/lib/presentation/slide-image";
import { MIN_COLUMN_WIDTH_PERCENT } from "../utils/normalizePresentationSlate";
import {
  alignments,
  calloutVariants,
  directions,
  iconDirections,
  pageLayouts,
  sides,
  stepVariants,
} from "./component-options";

// A component may have more toolbar options than can round-trip through XML.
// The importer and both authoring clients consume this same portable subset.
type Attributes = Record<string, readonly string[] | { pattern: string }>;
type Rule = {
  children: readonly string[] | "text";
  attributes?: Attributes;
  itemAttributes?: Attributes;
  itemChildren?: readonly string[];
  maxChildren?: number;
  childCount?: number;
  usage?: string;
  example?: string;
};
const headings = ["H1", "H2", "H3", "H4", "H5", "H6"];
const body = [...headings, "P", "LI"];
const text: Rule = { children: "text" };
const items = { children: ["DIV"], itemChildren: body };
const icon = { icon: { pattern: "^[a-z][a-z0-9-]{1,49}$" } };
const flag = ["true", "false"];
const blocks: Record<string, Rule> = {
  TITLE: { ...text, attributes: { alignment: alignments } },
  ...Object.fromEntries(headings.map((tag) => [tag, text])),
  P: text,
  LABEL: { ...text, attributes: { alignment: alignments } },
  QUOTE: {
    ...text,
    attributes: {
      variant: ["large", "sidequote", "sidequote-icon"],
      author: { pattern: "^.{1,120}$" },
    },
  },
  BLOCKQUOTE: text,
  CALLOUT: {
    ...text,
    attributes: { variant: calloutVariants },
    usage: "提示或风险",
    example: '<CALLOUT variant="warning">核实后再迁移</CALLOUT>',
  },
  CODE: { ...text, attributes: { language: { pattern: "^[\\w+#-]{1,30}$" } } },
  COLUMNS: {
    ...items,
    itemChildren: [...body, "IMG"],
    itemAttributes: { width: { pattern: "^\\d{1,3}(?:\\.\\d{1,2})?$" } },
    usage: `分栏或独立图片。省略列宽时等宽；指定时每列至少 ${MIN_COLUMN_WIDTH_PERCENT}%，合计 100%，允许舍入误差。`,
  },
  BULLETS: {
    ...items,
    attributes: { bulletType: ["basic", "numbered", "arrow"] },
    itemAttributes: icon,
    usage: "要点列表",
  },
  ICONS: {
    ...items,
    attributes: { variant: ["icon"], orientation: iconDirections },
    itemAttributes: icon,
    usage: "图标列表",
  },
  BOXES: {
    ...items,
    attributes: {
      boxType: [
        "outline",
        "icon",
        "solid",
        "sideline",
        "side-label",
        "top-label",
        "top-circle",
        "joined",
        "joined-icon",
        "leaf",
        "labeled",
        "alternating",
        "quote-box",
        "speech-bubble",
      ],
      orientation: directions,
    },
    usage: "并列主题",
    example:
      '<BOXES boxType="outline" orientation="horizontal"><DIV><H2>目标</H2><P>明确责任</P></DIV><DIV><H2>方法</H2><P>逐项核实</P></DIV></BOXES>',
  },
  ARROWS: {
    ...items,
    attributes: {
      orientation: directions,
      svgType: ["arrow", "pill", "parallelogram"],
      showIcon: ["true"],
    },
    itemAttributes: icon,
    usage: "方向与递进",
  },
  STEPS: {
    ...items,
    attributes: { variant: stepVariants },
    itemAttributes: icon,
    usage: "分步说明。四项以上默认两列交错，注意阅读顺序。",
    example:
      '<STEPS variant="arrow"><DIV><H2>核实</H2><P>检查记录</P></DIV><DIV><H2>迁移</H2><P>写入已核实的账号</P></DIV></STEPS>',
  },
  "ARROW-SEQUENCE": {
    ...items,
    attributes: { orientation: directions },
    usage: "连续行动",
    example:
      '<ARROW-SEQUENCE orientation="horizontal"><DIV><H2>准备</H2></DIV><DIV><H2>执行</H2></DIV></ARROW-SEQUENCE>',
  },
  TIMELINE: {
    ...items,
    attributes: {
      orientation: directions,
      sidedness: sides,
      numbered: flag,
      showLine: flag,
    },
    itemAttributes: icon,
    usage: "时间顺序或里程碑",
  },
  STAIRCASE: {
    ...items,
    attributes: { variant: ["inside"] },
    itemAttributes: icon,
    usage: "阶梯递进",
  },
  CYCLE: {
    ...items,
    attributes: { variant: ["flower", "ring", "circle"] },
    itemAttributes: icon,
    usage: "循环过程",
  },
  PYRAMID: {
    ...items,
    attributes: { variant: ["inside"], isFunnel: ["true"] },
    itemAttributes: icon,
    usage: "层级或漏斗",
  },
  SNAKE: { ...items, usage: "多段短标签路径" },
  SLOPE: {
    ...items,
    itemChildren: ["H4"],
    itemAttributes: icon,
    usage: "坡度图，每项恰好一个 H4",
  },
  "CIRCULAR-GRID": {
    ...items,
    attributes: { centerText: { pattern: "^.{1,60}$" } },
    maxChildren: 6,
    usage: "围绕中心概念，必填 centerText",
  },
  "CONNECTED-CIRCLES": { ...items, usage: "相互关联的概念" },
  COMPARE: {
    ...items,
    childCount: 2,
    usage: "同维度比较",
    example:
      "<COMPARE><DIV><H2>方案一</H2><P>分批迁移</P></DIV><DIV><H2>方案二</H2><P>整体迁移</P></DIV></COMPARE>",
  },
  "BEFORE-AFTER": {
    ...items,
    childCount: 2,
    usage: "前后变化",
    example:
      "<BEFORE-AFTER><DIV><H2>原来</H2><P>用姓名关联</P></DIV><DIV><H2>现在</H2><P>用账号关联</P></DIV></BEFORE-AFTER>",
  },
  STATS: {
    ...items,
    attributes: {
      statstype: [
        "plain",
        "circle",
        "circle-bold",
        "bar",
        "dot-grid",
        "dot-line",
        "star",
      ],
    },
    itemAttributes: { stat: { pattern: "^-?\\d+(?:\\.\\d+)?%?$" } },
    usage: "关键数字，每项必填 stat 数值或百分比",
  },
  "PROS-CONS": {
    children: ["PROS", "CONS"],
    usage: "利弊分析，两种子元素各一个",
  },
  TABLE: { children: ["TR"], usage: "精确数据，各行列数一致" },
  CHART: {
    ...text,
    attributes: { charttype: ["bar", "line", "area", "pie"] },
    usage:
      "比较、趋势或占比。正文是 label、value 两列 Markdown 表格，value 为数字。",
    example:
      '<CHART charttype="line">\n| label | value |\n| --- | --- |\n| 上周 | 3 |\n| 本周 | 5 |\n</CHART>',
  },
  IMG: {
    children: [],
    attributes: {
      asset: { pattern: slideImageId.source },
      alt: { pattern: "^.{1,160}$" },
    },
    usage:
      "必须填写本人上传的 asset 和描述 alt；放在分栏内，或作为页面末尾唯一主图。",
  },
};

export const MAX_IMPORT_PAGES = 100;
const rules: Record<string, Rule> = {
  PRESENTATION: {
    children: ["SECTION"],
    maxChildren: MAX_IMPORT_PAGES,
    usage: "标签大写，特殊字符使用 XML 实体。",
  },
  SECTION: {
    children: Object.keys(blocks),
    attributes: {
      id: { pattern: "^[a-zA-Z0-9_-]{1,100}$" },
      layout: pageLayouts,
    },
    usage: "页 ID 不能重复。启用 requireH1 时第一个块是唯一的页主标题 H1。",
  },
  ...blocks,
  DIV: { children: body },
  LI: text,
  PROS: { children: body },
  CONS: { children: body },
  TR: { children: ["TD", "TH"] },
  TD: text,
  TH: text,
};

export function componentRule(tag: string) {
  return Object.hasOwn(rules, tag) ? rules[tag] : undefined;
}

export const componentIndex = Object.entries(blocks)
  .map(([tag, rule]) => {
    if (rule.children === "text" || !rule.children.length) return tag;
    const count = rule.childCount ? rule.childCount + "×" : "";
    return tag + "(" + count + rule.children.join(",") + ")";
  })
  .join(", ");

export function componentDocs(tags: string[] = []) {
  const names = tags.length
    ? [...new Set(tags.map((tag) => tag.toUpperCase()))]
    : Object.keys(rules);
  const components: Record<string, Rule> = {};
  const unsupported: string[] = [];
  for (const name of names) {
    const rule = componentRule(name);
    if (!rule) {
      unsupported.push(name);
      continue;
    }
    components[name] = rule;
  }
  return { components, unsupported };
}
