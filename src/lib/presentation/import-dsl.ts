import { MIN_COLUMN_WIDTH_PERCENT } from "@/components/notebook/presentation/utils/normalizePresentationSlate";
import {
  SlideParser,
  type PlateSlide,
  type XMLNode,
} from "@/components/notebook/presentation/utils/parser";
import { SaxesParser } from "saxes";
import {
  getSlideImageUrl,
  slideImageId,
  slideImageOwnerId,
} from "./slide-image";

const headings = ["H1", "H2", "H3", "H4", "H5", "H6"];
const textBlocks = [...headings, "P"];
const textTags = [
  "TITLE",
  ...textBlocks,
  "LABEL",
  "QUOTE",
  "BLOCKQUOTE",
  "CALLOUT",
  "CODE",
  "LI",
  "TD",
  "TH",
  "CHART",
];
const repeatedLayouts = [
  "COLUMNS",
  "BULLETS",
  "ICONS",
  "BOXES",
  "ARROWS",
  "STEPS",
  "ARROW-SEQUENCE",
  "TIMELINE",
  "STAIRCASE",
  "CYCLE",
  "PYRAMID",
  "SNAKE",
  "SLOPE",
  "CIRCULAR-GRID",
  "CONNECTED-CIRCLES",
  "COMPARE",
  "BEFORE-AFTER",
  "STATS",
];
const structure: Record<string, string[]> = {
  PRESENTATION: ["SECTION"],
  SECTION: [
    "TITLE",
    ...textBlocks,
    "LABEL",
    "QUOTE",
    "BLOCKQUOTE",
    "CALLOUT",
    "CODE",
    ...repeatedLayouts,
    "PROS-CONS",
    "TABLE",
    "CHART",
    "IMG",
  ],
  ...Object.fromEntries(repeatedLayouts.map((tag) => [tag, ["DIV"]])),
  DIV: [...textBlocks, "LI"],
  "PROS-CONS": ["PROS", "CONS"],
  PROS: [...textBlocks, "LI"],
  CONS: [...textBlocks, "LI"],
  TABLE: ["TR"],
  TR: ["TD", "TH"],
  IMG: [],
};

const alignment = /^(left|center|right)$/;
const orientation = /^(vertical|horizontal)$/;
const attributes: Record<string, Record<string, RegExp>> = {
  SECTION: { id: /^[a-zA-Z0-9_-]{1,100}$/, layout: /^(left|right|vertical)$/ },
  TITLE: { alignment },
  LABEL: { alignment },
  QUOTE: {
    variant: /^(large|sidequote|sidequote-icon)$/,
    author: /^.{1,120}$/,
  },
  CALLOUT: { variant: /^(note|info|warning|caution|success|question)$/ },
  CODE: { language: /^[\w+#-]{1,30}$/ },
  BULLETS: { bulletType: /^(basic|numbered|arrow)$/ },
  ICONS: { variant: /^icon$/, orientation: /^(side|top)$/ },
  BOXES: {
    boxType:
      /^(outline|icon|solid|sideline|side-label|top-label|top-circle|joined|joined-icon|leaf|labeled|alternating|quote-box|speech-bubble)$/,
    orientation,
  },
  ARROWS: {
    orientation,
    svgType: /^(arrow|pill|parallelogram)$/,
    showIcon: /^true$/,
  },
  "ARROW-SEQUENCE": { orientation },
  STEPS: { variant: /^(arrow|box)$/ },
  STAIRCASE: { variant: /^inside$/ },
  CYCLE: { variant: /^(flower|ring|circle)$/ },
  PYRAMID: { variant: /^inside$/, isFunnel: /^true$/ },
  STATS: {
    statstype: /^(plain|circle|circle-bold|bar|dot-grid|dot-line|star)$/,
  },
  "CIRCULAR-GRID": { centerText: /^.{1,60}$/ },
  CHART: { charttype: /^(bar|line|area|pie)$/ },
  IMG: { asset: slideImageId, alt: /^.{1,160}$/ },
  TIMELINE: {
    orientation,
    sidedness: /^(single|double)$/,
    numbered: /^(true|false)$/,
    showLine: /^(true|false)$/,
  },
};

const itemAttributes: Record<string, Record<string, RegExp>> = {
  COLUMNS: { width: /^\d{1,3}(?:\.\d{1,2})?$/ },
  ...Object.fromEntries(
    [
      "BULLETS",
      "ICONS",
      "ARROWS",
      "STEPS",
      "TIMELINE",
      "STAIRCASE",
      "CYCLE",
      "PYRAMID",
      "SLOPE",
    ].map((tag) => [tag, { icon: /^[a-z][a-z0-9-]{1,49}$/ }]),
  ),
  STATS: { stat: /^-?\d+(?:\.\d+)?%?$/ },
};

export class SlideInputError extends Error {
  constructor(
    public code: string,
    message: string,
    public slide = 0,
    public path = "",
  ) {
    super(message);
  }
}

export function importSlideXml(
  xml: string,
  expectedPages?: number,
  requireH1 = false,
  images?: { ownerId: string; pages: Map<string, number> },
) {
  const parser = new SaxesParser();
  const converter = new SlideParser();
  const stack: XMLNode[] = [];
  const slides: PlateSlide[] = [];
  const ids = new Set<string>();
  let page = 0;
  function fail(code: string, message: string, tag?: string): never {
    const path = [...stack.map((node) => node.tag), ...(tag ? [tag] : [])].join(
      "/",
    );
    throw new SlideInputError(code, message, page, path);
  }

  parser.on("error", (error) => fail("INVALID_XML", error.message));
  parser.on("doctype", () =>
    fail("INVALID_XML", "Document types are not supported."),
  );
  parser.on("processinginstruction", () =>
    fail("INVALID_XML", "Processing instructions are not supported."),
  );
  parser.on("opentag", (element) => {
    const tag = element.name;
    const parent = stack.at(-1);
    if (tag === "SECTION" && parent?.tag === "PRESENTATION") page++;
    if (page > 100) fail("PAGE_LIMIT", "Use up to 100 slides.");
    if (!Object.hasOwn(structure, tag) && !textTags.includes(tag)) {
      fail("UNSUPPORTED_TAG", "Unsupported slide tag: " + tag, tag);
    }
    const layout = stack.at(-2)?.tag;
    const allowed = !parent
      ? ["PRESENTATION"]
      : parent.tag === "DIV" && layout === "SLOPE"
        ? ["H4"]
        : parent.tag === "DIV" && layout === "COLUMNS"
          ? [...structure.DIV!, "IMG"]
          : (structure[parent.tag] ?? []);
    if (!allowed.includes(tag))
      fail(
        "INVALID_NESTING",
        "Expected " + (allowed.join(", ") || "plain text") + ".",
        tag,
      );
    const attrs = element.attributes;
    const rules =
      tag === "DIV" ? itemAttributes[parent?.tag ?? ""] : attributes[tag];
    for (const [name, value] of Object.entries(attrs)) {
      if (!rules || !Object.hasOwn(rules, name) || !rules[name]!.test(value)) {
        fail(
          "INVALID_ATTRIBUTE",
          "Unsupported attribute or value: " + name,
          tag,
        );
      }
    }
    if (tag === "DIV" && parent?.tag === "STATS" && !attrs.stat) {
      fail(
        "INVALID_ATTRIBUTE",
        "A STATS item requires a numeric stat attribute.",
        tag,
      );
    }
    let parsedAttributes = attrs;
    if (tag === "IMG") {
      const { asset, alt } = attrs;
      if (
        !asset ||
        !alt?.trim() ||
        !images ||
        !slideImageOwnerId.test(images.ownerId)
      ) {
        fail(
          "INVALID_IMAGE",
          "Provide an uploaded asset ID and image description.",
          tag,
        );
      }
      if (!images.pages.has(asset)) images.pages.set(asset, page);
      if (images.pages.size > 30)
        fail("IMAGE_LIMIT", "Use up to 30 uploaded images.", tag);
      parsedAttributes = {
        url: getSlideImageUrl(images.ownerId, asset),
        query: alt.trim(),
        imageSource: "upload",
      };
    }
    const node: XMLNode = { tag, attributes: parsedAttributes, children: [] };
    if (parent && tag !== "SECTION") parent.children.push(node);
    stack.push(node);
  });
  function appendText(value: string) {
    const node = stack.at(-1);
    if (!node || Object.hasOwn(structure, node.tag)) {
      if (value.trim())
        fail("INVALID_TEXT", "Place text inside a text element.");
      return;
    }
    const last = node.children.at(-1);
    if (last && "text" in last) last.text += value;
    else node.children.push({ text: value });
  }
  parser.on("text", appendText);
  parser.on("cdata", appendText);
  parser.on("closetag", () => {
    const node = stack.at(-1)!;
    const { tag, children } = node;
    if (tag === "IMG") {
      stack.pop();
      return;
    }
    if (
      tag === "PRESENTATION"
        ? !slides.length
        : !children.length ||
          children.every((child) => "text" in child && !child.text.trim())
    ) {
      fail("EMPTY_ELEMENT", tag + " is empty.");
    }
    if (tag === "TABLE") {
      const widths = children.map((row) => "tag" in row && row.children.length);
      if (new Set(widths).size > 1)
        fail("INVALID_TABLE", "All rows must have the same number of cells.");
    }
    if (tag === "COLUMNS") {
      const widths = children.flatMap((child) =>
        "tag" in child ? [child.attributes.width] : [],
      );
      if (widths.some((width) => width !== undefined)) {
        const hundredths = widths.map((width) => Math.round(Number(width) * 100));
        const total = hundredths.reduce((sum, width) => sum + width, 0);
        const roundingTolerance = Math.floor(hundredths.length / 2);
        if (
          hundredths.some(
            (width) =>
              !Number.isFinite(width) ||
              width < MIN_COLUMN_WIDTH_PERCENT * 100 ||
              width > 10_000,
          ) ||
          Math.abs(total - 10_000) > roundingTolerance
        ) {
          fail(
            "INVALID_ATTRIBUTE",
            `Specify at least ${MIN_COLUMN_WIDTH_PERCENT}% for every column, totaling 100% before rounding.`,
          );
        }
      }
    }
    if (
      (tag === "COMPARE" || tag === "BEFORE-AFTER") &&
      children.length !== 2
    ) {
      fail("INVALID_NESTING", tag + " requires two sides.");
    }
    if (
      tag === "PROS-CONS" &&
      (children.length !== 2 ||
        !children.some((child) => "tag" in child && child.tag === "PROS") ||
        !children.some((child) => "tag" in child && child.tag === "CONS"))
    )
      fail("INVALID_NESTING", "Use one PROS and one CONS.");
    if (
      tag === "DIV" &&
      stack.at(-2)?.tag === "SLOPE" &&
      children.length !== 1
    ) {
      fail("INVALID_NESTING", "A SLOPE item requires one H4.");
    }
    if (tag === "CIRCULAR-GRID" && children.length > 6) {
      fail("INVALID_NESTING", "A CIRCULAR-GRID accepts up to six items.");
    }
    if (tag === "CIRCULAR-GRID" && !node.attributes.centerText) {
      fail("INVALID_ATTRIBUTE", "Provide the central label in centerText.");
    }
    if (tag === "CHART") {
      const lines = children
        .flatMap((child) => ("text" in child ? child.text.split(/\r?\n/) : []))
        .map((line) => line.trim())
        .filter(Boolean);
      const row = /^\|\s*[^|\\]+\s*\|\s*-?\d+(?:\.\d+)?\s*\|$/;
      if (
        !/^\|\s*label\s*\|\s*value\s*\|$/.test(lines[0] ?? "") ||
        !/^\|\s*-{3,}\s*\|\s*-{3,}\s*\|$/.test(lines[1] ?? "") ||
        lines.length < 3 ||
        !lines
          .slice(2)
          .every(
            (line) =>
              row.test(line) &&
              line.split("|")[1]?.trim() &&
              Number.isFinite(Number(line.split("|")[2])),
          )
      ) {
        fail(
          "INVALID_CHART",
          "Use a Markdown table with label and numeric value columns.",
        );
      }
    }
    if (tag === "SECTION") {
      const rootImage = children.findIndex(
        (child) => "tag" in child && child.tag === "IMG",
      );
      if (rootImage >= 0 && rootImage !== children.length - 1) {
        fail(
          "INVALID_NESTING",
          "Use at most one root image as the last block of a slide.",
        );
      }
      if (
        requireH1 &&
        (!children[0] ||
          !("tag" in children[0]) ||
          children[0].tag !== "H1" ||
          children.filter((child) => "tag" in child && child.tag === "H1")
            .length !== 1)
      )
        fail(
          "INVALID_PAGE_TITLE",
          "Start this slide with exactly one H1 main title.",
        );
      const slide = converter.convertSectionNode(node);
      if (!slide.content.length)
        fail("EMPTY_SLIDE", "Slide has no editable content.");
      if (ids.has(slide.id))
        fail("DUPLICATE_SLIDE_ID", "Duplicate slide ID: " + slide.id);
      ids.add(slide.id);
      slides.push(slide);
    }
    stack.pop();
  });
  parser.write(xml).close();
  if (expectedPages !== undefined && slides.length !== expectedPages) {
    fail(
      "PAGE_COUNT",
      "Expected " + expectedPages + " slides, found " + slides.length + ".",
    );
  }
  return slides;
}
