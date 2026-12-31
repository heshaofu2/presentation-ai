import {
  componentRule,
  MAX_IMPORT_PAGES,
} from "@/components/notebook/presentation/editor/component-dsl";
import { MIN_COLUMN_WIDTH_PERCENT } from "@/components/notebook/presentation/utils/normalizePresentationSlate";
import {
  SlideParser,
  type PlateSlide,
  type XMLNode,
} from "@/components/notebook/presentation/utils/parser";
import { SaxesParser } from "saxes";
import { getSlideImageUrl, slideImageOwnerId } from "./slide-image";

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
    if (page > MAX_IMPORT_PAGES)
      fail("PAGE_LIMIT", `Use up to ${MAX_IMPORT_PAGES} slides.`);
    const rule = componentRule(tag);
    if (!rule) {
      fail("UNSUPPORTED_TAG", "Unsupported slide tag: " + tag, tag);
    }
    const layout = componentRule(stack.at(-2)?.tag ?? "");
    const allowed = !parent
      ? ["PRESENTATION"]
      : (parent.tag === "DIV" && layout?.itemChildren) ||
        componentRule(parent.tag)?.children;
    if (!allowed || allowed === "text" || !allowed.includes(tag))
      fail(
        "INVALID_NESTING",
        "Expected " +
          (Array.isArray(allowed) && allowed.length
            ? allowed.join(", ")
            : "plain text") +
          ".",
        tag,
      );
    const attrs = element.attributes;
    const rules =
      tag === "DIV"
        ? componentRule(parent?.tag ?? "")?.itemAttributes
        : rule.attributes;
    for (const [name, value] of Object.entries(attrs)) {
      const attr =
        rules && Object.hasOwn(rules, name) ? rules[name] : undefined;
      if (
        !attr ||
        !("pattern" in attr
          ? new RegExp(attr.pattern).test(value)
          : attr.includes(value))
      ) {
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
    if (!node || componentRule(node.tag)?.children !== "text") {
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
        const hundredths = widths.map((width) =>
          Math.round(Number(width) * 100),
        );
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
    const rule = componentRule(tag)!;
    if (rule.childCount !== undefined && children.length !== rule.childCount)
      fail(
        "INVALID_NESTING",
        tag + " requires " + rule.childCount + " children.",
      );
    if (rule.maxChildren !== undefined && children.length > rule.maxChildren)
      fail(
        "INVALID_NESTING",
        tag + " accepts up to " + rule.maxChildren + " children.",
      );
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
