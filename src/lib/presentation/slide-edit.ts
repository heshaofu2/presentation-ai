import { type PlateSlide } from "@/components/notebook/presentation/utils/parser";
import { z } from "zod";
import { applyCanvas, insertCanvas } from "./canvas-import";
import { SlideInputError, importSlideXml } from "./import-dsl";
import { getSlideImageUrl, slideImageId } from "./slide-image";

const slot = z.string().regex(/^(root|\d+(\.\d+)*)$/);
const change = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("text"),
      slot,
      before: z.string(),
      text: z.string(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("image"),
      slot,
      assetId: z.string().regex(slideImageId),
      alt: z.string().trim().min(1).max(160),
    })
    .strict(),
]);
export const slideMutation = z
  .object({
    expected: z.string().datetime(),
    requestId: z.string().uuid(),
    slideId: z.string().min(1).max(200),
    operation: z.discriminatedUnion("type", [
      insertCanvas,
      z
        .object({
          type: z.literal("insert"),
          position: z.enum(["before", "after"]),
          xml: z.string().min(1),
        })
        .strict(),
      z
        .object({
          type: z.literal("edit"),
          changes: z.array(change).min(1).max(500),
        })
        .strict(),
      z
        .object({
          type: z.literal("replace"),
          xml: z.string().min(1),
          replaceInlineImages: z.boolean().optional(),
        })
        .strict(),
    ]),
  })
  .strict();

type Mutation = z.infer<typeof slideMutation>;
type Node = Record<string, unknown>;
function record(value: unknown): value is Node {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
export function readSlides(content: unknown) {
  if (
    !record(content) ||
    !Array.isArray(content.slides) ||
    !content.slides.every(
      (s) =>
        record(s) &&
        typeof s.id === "string" &&
        s.id &&
        Array.isArray(s.content),
    )
  )
    throw new SlideInputError(
      "INVALID_DOCUMENT",
      "Unsupported presentation structure.",
    );
  const slides = content.slides as PlateSlide[];
  if (new Set(slides.map((s) => s.id)).size !== slides.length)
    throw new SlideInputError(
      "AMBIGUOUS_SLIDE",
      "Duplicate slide IDs. Resolve them in the editor first.",
    );
  return slides;
}

function isPicture(node: Node) {
  return !node.chartType && (!node.embedType || node.embedType === "image");
}

// Paths are only meaningful at the exact document version returned by GET.
// Resolve them by traversal, never by treating user-supplied paths as property keys.
function fields(slide: PlateSlide) {
  const targets = new Map<
    string,
    { kind: "text" | "image"; node: Node; block: string }
  >();
  function walk(nodes: unknown[], prefix: string, block: string) {
    nodes.forEach((node, index) => {
      if (!record(node)) return;
      const key = prefix + index;
      if (node.type === "img" && isPicture(node)) {
        targets.set(key, { kind: "image", node, block: "img" });
      } else if (Array.isArray(node.children)) {
        walk(
          node.children,
          key + ".",
          typeof node.type === "string" ? node.type : block,
        );
      } else if (typeof node.text === "string" && node.text.length) {
        targets.set(key, { kind: "text", node, block });
      }
    });
  }
  walk(slide.content, "", "");
  if (slide.rootImage && isPicture(slide.rootImage))
    targets.set("root", {
      kind: "image",
      node: slide.rootImage,
      block: "root",
    });
  return targets;
}

export function describeSlide(slide: PlateSlide) {
  return Array.from(fields(slide), ([slot, { node, kind, block }]) => ({
    slot,
    kind,
    block,
    ...(kind === "image"
      ? { url: node.url, alt: node.query }
      : { text: node.text }),
  }));
}
export function slideSummary(slide: PlateSlide, index: number) {
  const text = describeSlide(slide).filter((f) => f.kind === "text");
  const heading = text.filter((f) => f.block === "h1");
  return {
    page: index + 1,
    slideId: slide.id,
    title: (heading.length ? heading : text)
      .map((f) => ("text" in f ? f.text : ""))
      .join("")
      .slice(0, 160),
  };
}

export function prepareSlideEdit(
  { slideId, operation }: Mutation,
  ownerId: string,
) {
  const images = { ownerId, pages: new Map<string, number>() };
  let replacement: PlateSlide | undefined;
  let inserted: PlateSlide[] = [];
  if (operation.type === "insert") {
    inserted = importSlideXml(operation.xml, undefined, true, images);
  } else if (operation.type === "replace") {
    [replacement] = importSlideXml(operation.xml, 1, true, images);
    if (!replacement || replacement.id !== slideId)
      throw new SlideInputError(
        "WRONG_SLIDE",
        "SECTION id must match the target slide ID.",
      );
  } else if (operation.type === "insert-canvas") {
    images.pages.set(operation.previewAssetId, 1);
    for (const file of operation.scene.files) images.pages.set(file.assetId, 1);
  } else {
    for (const c of operation.changes)
      if (c.kind === "image") images.pages.set(c.assetId, 1);
    if (images.pages.size > 30)
      throw new SlideInputError("IMAGE_LIMIT", "Use up to 30 images.");
  }

  function apply(content: unknown) {
    const slides = readSlides(content).slice();
    const index = slides.findIndex((s) => s.id === slideId);
    const original = slides[index];
    if (!original)
      throw new SlideInputError(
        "SLIDE_NOT_FOUND",
        "Read the latest slide list.",
      );
    if (operation.type === "insert") {
      const ids = new Set(slides.map((s) => s.id));
      for (const { id } of inserted)
        if (ids.has(id))
          throw new SlideInputError(
            "DUPLICATE_SLIDE_ID",
            "Slide ID already exists: " + id,
          );
      const offset = operation.position === "after" ? index + 1 : index;
      slides.splice(offset, 0, ...inserted);
      return { content: { slides } };
    }
    const slide = structuredClone(original);
    if (slide.isImageSlide && operation.type !== "edit")
      throw new SlideInputError(
        "IMAGE_ONLY",
        "Use an image edit on this image-only slide.",
      );
    const targets = fields(slide);
    if (operation.type === "edit") {
      for (const c of operation.changes) {
        const field = targets.get(c.slot);
        if (!field || field.kind !== c.kind)
          throw new SlideInputError(
            "INVALID_SLOT",
            "Unknown, repeated or mismatched slot: " + c.slot,
          );
        targets.delete(c.slot);
        if (c.kind === "text") {
          if (field.node.text !== c.before)
            throw new SlideInputError(
              "TEXT_MISMATCH",
              "Original text differs at " + c.slot,
            );
          field.node.text = c.text;
        } else {
          Object.assign(field.node, {
            url: getSlideImageUrl(ownerId, c.assetId),
            query: c.alt,
            imageSource: "upload",
          });
          delete field.node.stockImageProvider;
          delete field.node.isQueryStreaming;
        }
      }
    } else if (operation.type === "insert-canvas") {
      applyCanvas(slide, operation, ownerId);
    } else if (replacement) {
      if (
        !operation.replaceInlineImages &&
        [...targets].some(([key, f]) => key !== "root" && f.kind === "image")
      )
        throw new SlideInputError(
          "INLINE_IMAGES",
          "Rebuild inline images explicitly or use targeted edits.",
        );
      slide.content = replacement.content;
      if (replacement.layoutType) slide.layoutType = replacement.layoutType;
      if (replacement.rootImage)
        slide.rootImage = {
          ...replacement.rootImage,
          layoutType: slide.layoutType ?? "left",
        };
      else if (slide.rootImage && replacement.layoutType)
        slide.rootImage.layoutType = replacement.layoutType;
    }
    slides[index] = slide;
    return { content: { slides } };
  }
  return {
    assets: [...images.pages.keys()],
    insertedSlideIds: inserted.length ? inserted.map((s) => s.id) : undefined,
    apply,
  };
}
