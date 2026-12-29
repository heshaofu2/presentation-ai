import { withoutSlideComments } from "@/lib/presentation/component-comments";
import { BlockSelectionPlugin } from "@platejs/selection/react";
import { nanoid } from "nanoid";
import {
  type Descendant,
  ElementApi,
  KEYS,
  NodeApi,
  PathApi,
  type TElement,
  TextApi,
} from "platejs";
import { type PlateEditor } from "platejs/react";
import { toast } from "sonner";
import { z } from "zod";

import { type PlateSlide } from "../../utils/parser";
import { updateSiblingsAfterDrop } from "../dnd/utils/updateSiblingsForcefully";
import { BOX_GROUP, BOX_ITEM, isLayoutParentType } from "../lib";
import { isEmptyTextBlock } from "./empty-text-block";

const BLOCKS_MIME = "application/x-presentation-blocks";
const SLIDE_MIME = "application/x-presentation-slide";
const IMAGE_ATTRIBUTE = "data-presentation-image";

const clipboardImageSchema = z.object({
  url: z.string().regex(/^(?:https?:\/\/|\/(?![\\/]))[^\s\\]+$/i),
  query: z.string().optional(),
  imageSource: z.enum(["generate", "search", "gif", "upload"]).optional(),
  width: z.union([z.number(), z.string()]).optional(),
  height: z.number().optional(),
  align: z.enum(["left", "center", "right"]).optional(),
  cropSettings: z
    .object({
      objectFit: z.enum(["cover", "contain", "fill", "none", "scale-down"]),
      objectPosition: z.object({ x: z.number(), y: z.number() }),
      zoom: z.number().optional(),
    })
    .optional(),
});

export async function copyPresentationImage(image: unknown, t: (key: string) => string) {
  try {
    const data = clipboardImageSchema.parse(image);
    // Use HTML so a menu copy can reach the editor in another tab.
    const template = document.createElement("template");
    const tag = template.content.ownerDocument.createElement("img");
    tag.src = new URL(data.url, window.location.origin).href;
    tag.alt = data.query ?? "";
    tag.setAttribute(IMAGE_ATTRIBUTE, JSON.stringify(data));
    template.content.append(tag);

    await navigator.clipboard.write([
      new ClipboardItem({
        "text/html": new Blob([template.innerHTML], { type: "text/html" }),
      }),
    ]);
    toast(t("imageCopiedToClipboard"));
  } catch {
    toast.error(t("failedToCopyImage"));
  }
}

function readClipboardImage(clipboard: DataTransfer): TElement | undefined {
  const html = clipboard.getData("text/html");
  if (!html.includes(IMAGE_ATTRIBUTE)) return;

  const template = document.createElement("template");
  template.innerHTML = html;
  const image = template.content.querySelector(`img[${IMAGE_ATTRIBUTE}]`);
  const serialized = image?.getAttribute(IMAGE_ATTRIBUTE);
  if (!serialized) return;

  try {
    const data = clipboardImageSchema.safeParse(JSON.parse(serialized));
    if (data.success) {
      return { type: KEYS.img, ...data.data, children: [{ text: "" }] };
    }
  } catch {
    return;
  }
}

function isImageBlock(node: TElement) {
  return node.type === KEYS.img && typeof node.url === "string" && !!node.url;
}

function isClipboardNode(node: unknown): boolean {
  return (
    TextApi.isText(node) ||
    (ElementApi.isElement(node) &&
      typeof node.type === "string" &&
      node.children.length > 0 &&
      node.children.every(isClipboardNode))
  );
}

function removeClipboardIds(node: Descendant): Descendant {
  if (!ElementApi.isElement(node)) return node;
  const { id: _id, _id: _previousId, ...element } = node;
  return { ...element, children: node.children.map(removeClipboardIds) };
}

export function copyPresentationSlides(
  slides: PlateSlide[],
  clipboard: DataTransfer,
) {
  // Keep single-card copies compatible with older editor tabs.
  clipboard.setData(
    SLIDE_MIME,
    JSON.stringify(slides.length === 1 ? withoutSlideComments(slides[0]!) : slides.map(withoutSlideComments)),
  );
  clipboard.setData(
    "text/plain",
    slides
      .map((slide) => slide.content.map(NodeApi.string).join("\n"))
      .join("\n\n"),
  );
}

export function duplicatePresentationSlide(source: PlateSlide): PlateSlide {
  const slide = structuredClone(withoutSlideComments(source));
  return {
    ...slide,
    id: nanoid(),
    content: slide.content.map(removeClipboardIds) as PlateSlide["content"],
  };
}

function isClipboardSlide(slide: PlateSlide): boolean {
  return (
    !!slide &&
    typeof slide.id === "string" &&
    Array.isArray(slide.content) &&
    slide.content.every(
      (node) => ElementApi.isElement(node) && isClipboardNode(node),
    ) &&
    (!slide.rootImage || typeof slide.rootImage.query === "string")
  );
}

export function readPresentationSlides(
  clipboard: DataTransfer,
): PlateSlide[] | null {
  const data = clipboard.getData(SLIDE_MIME);
  if (!data) return null;

  try {
    const payload = JSON.parse(data);
    const slides = Array.isArray(payload) ? payload : [payload];
    if (!slides.length || !slides.every(isClipboardSlide)) return null;
    return slides.map(duplicatePresentationSlide);
  } catch {
    return null;
  }
}

export function copyPresentationBlocks(
  editor: PlateEditor,
  clipboard: DataTransfer,
  isBlockSelection = true,
): boolean {
  const caretBlock =
    !isBlockSelection && editor.api.isCollapsed()
      ? editor.api.block()
      : undefined;
  const entries = isBlockSelection
    ? editor.getApi(BlockSelectionPlugin).blockSelection.getNodes({ sort: true })
    : caretBlock && isImageBlock(caretBlock[0])
      ? [caretBlock]
      : [];
  let blocks: TElement[] = entries.map(([node]) => node);
  const firstPath = entries[0]?.[1];
  if (!firstPath) return false;

  const singleImage = blocks.length === 1 && isImageBlock(blocks[0]!);
  // A copied box item can also be pasted outside a Box group.
  const parentPath = PathApi.parent(firstPath);
  const parent = editor.api.node(parentPath)?.[0];
  const boxItems =
    ElementApi.isElement(parent) &&
    parent.type === BOX_GROUP &&
    entries.every(
      ([node, path]) =>
        node.type === BOX_ITEM && PathApi.equals(PathApi.parent(path), parentPath),
    );

  if (boxItems) {
    blocks = [{ ...parent, children: blocks }];
  } else if (
    !singleImage &&
    (!entries.every(([, path]) => path.length === 1) ||
      !blocks.some((node) => isLayoutParentType(node.type)))
  ) {
    return false;
  }

  clipboard.setData(BLOCKS_MIME, JSON.stringify({ blocks, boxItems }));
  clipboard.setData("text/plain", blocks.map(NodeApi.string).join("\n"));
  return true;
}

export function pastePresentationBlocks(
  editor: PlateEditor,
  clipboard: DataTransfer,
  isBlockSelection: boolean,
): boolean {
  const serialized = clipboard.getData(BLOCKS_MIME);
  let payload: unknown;
  if (serialized) {
    try {
      payload = JSON.parse(serialized);
    } catch {
      return false;
    }
  } else {
    const image = readClipboardImage(clipboard);
    if (!image) return false;
    payload = { blocks: [image] };
  }

  if (!payload || typeof payload !== "object" || !("blocks" in payload)) {
    return false;
  }
  const { blocks } = payload;
  if (
    !Array.isArray(blocks) ||
    !blocks.every((node) => ElementApi.isElement(node) && isClipboardNode(node)) ||
    (!blocks.some((node) => isLayoutParentType(node.type)) &&
      !(blocks.length === 1 && isImageBlock(blocks[0])))
  ) {
    return false;
  }

  const blockSelection = editor.getApi(BlockSelectionPlugin).blockSelection;
  const selected = isBlockSelection
    ? blockSelection.getNodes({ sort: true }).at(-1)
    : undefined;
  const caret = editor.selection?.anchor;
  const targetPath = selected?.[1] ?? caret?.path;
  if (!targetPath?.length) return false;

  const rootPath = targetPath.slice(0, 1);
  const itemPath = targetPath.slice(0, 2);
  const group = blocks[0];
  if (
    "boxItems" in payload &&
    payload.boxItems === true &&
    group?.type === BOX_GROUP &&
    itemPath.length === 2 &&
    editor.api.node(rootPath)?.[0].type === BOX_GROUP &&
    editor.api.node(itemPath)?.[0].type === BOX_ITEM
  ) {
    editor.tf.withoutNormalizing(() => {
      const at = PathApi.next(itemPath);
      editor.tf.insertNodes(group.children.map(removeClipboardIds), {
        at,
        select: true,
      });
      updateSiblingsAfterDrop(editor, { type: BOX_ITEM }, at);
    });
  } else {
    const root = editor.api.node(rootPath)?.[0];
    const replaceEmptyParagraph =
      !selected && root?.type === KEYS.p && isEmptyTextBlock(root);
    const insertBefore = !selected && caret && editor.api.isStart(caret, rootPath);
    const at =
      replaceEmptyParagraph || insertBefore ? rootPath : PathApi.next(rootPath);

    editor.tf.withoutNormalizing(() => {
      if (replaceEmptyParagraph) editor.tf.removeNodes({ at });
      editor.tf.insertNodes(blocks.map(removeClipboardIds), { at, select: true });
    });
  }

  blockSelection.deselect();
  return true;
}
