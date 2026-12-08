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

import { type PlateSlide } from "../../utils/parser";
import { updateSiblingsAfterDrop } from "../dnd/utils/updateSiblingsForcefully";
import { BOX_GROUP, BOX_ITEM, isLayoutParentType } from "../lib";

const BLOCKS_MIME = "application/x-presentation-blocks";
const SLIDE_MIME = "application/x-presentation-slide";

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

export function copyPresentationSlide(
  slide: PlateSlide,
  clipboard: DataTransfer,
) {
  clipboard.setData(SLIDE_MIME, JSON.stringify(slide));
  clipboard.setData("text/plain", slide.content.map(NodeApi.string).join("\n"));
}

export function readPresentationSlide(
  clipboard: DataTransfer,
): PlateSlide | null {
  const data = clipboard.getData(SLIDE_MIME);
  if (!data) return null;

  let slide: PlateSlide | null;
  try {
    slide = JSON.parse(data);
  } catch {
    return null;
  }

  if (
    !slide ||
    typeof slide.id !== "string" ||
    !Array.isArray(slide.content) ||
    !slide.content.every(
      (node) => ElementApi.isElement(node) && isClipboardNode(node),
    ) ||
    (slide.rootImage && typeof slide.rootImage.query !== "string")
  ) {
    return null;
  }

  return {
    ...slide,
    id: nanoid(),
    content: slide.content.map(removeClipboardIds) as PlateSlide["content"],
  };
}

export function copyPresentationBlocks(
  editor: PlateEditor,
  clipboard: DataTransfer,
): boolean {
  const entries = editor
    .getApi(BlockSelectionPlugin)
    .blockSelection.getNodes({ sort: true });
  let blocks: TElement[] = entries.map(([node]) => node);
  const firstPath = entries[0]?.[1];
  if (!firstPath) return false;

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
    !entries.every(([, path]) => path.length === 1) ||
    !blocks.some((node) => isLayoutParentType(node.type))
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
  const data = clipboard.getData(BLOCKS_MIME);
  if (!data) return false;

  let payload: unknown;
  try {
    payload = JSON.parse(data);
  } catch {
    return false;
  }

  if (!payload || typeof payload !== "object" || !("blocks" in payload)) {
    return false;
  }
  const { blocks } = payload;
  if (
    !Array.isArray(blocks) ||
    !blocks.every((node) => ElementApi.isElement(node) && isClipboardNode(node)) ||
    !blocks.some((node) => isLayoutParentType(node.type))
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
    const replaceEmptyParagraph =
      !selected &&
      editor.api.node(rootPath)?.[0].type === KEYS.p &&
      editor.api.isEmpty(rootPath);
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
