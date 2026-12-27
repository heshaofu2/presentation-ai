import { type DragItemNode, type ElementDragItemNode } from "@platejs/dnd";
import { ElementApi, PathApi, type NodeEntry, type TElement } from "platejs";
import { type PlateEditor } from "platejs/react";

import { usePresentationState } from "@/states/presentation-state";
import { type PlateSlide } from "../../../utils/parser";

export function hasSourceEditor(
  item: DragItemNode,
): item is ElementDragItemNode & { editor: PlateEditor } {
  return "editor" in item && !!item.editor;
}

export function isCrossSlideDrag(
  editor: Pick<PlateEditor, "id">,
  item: DragItemNode,
): item is ElementDragItemNode & { editor: PlateEditor } {
  return hasSourceEditor(item) && item.editor.id !== editor.id;
}

// Node ids are only unique inside one slide.
export function getLocalDragIds(editor: PlateEditor, item: DragItemNode) {
  if (!("id" in item) || item.isRootImage || isCrossSlideDrag(editor, item))
    return [];
  return Array.isArray(item.id) ? item.id : [item.id];
}

function getSourceEntries(
  item: ElementDragItemNode & { editor: PlateEditor },
): NodeEntry<TElement>[] {
  const source = item.editor;
  const ids = new Set(getLocalDragIds(source, item));
  const entries: NodeEntry<TElement>[] = [];
  for (const id of ids) {
    const entry = source.api.node({ id, at: [] });
    if (!entry || !ElementApi.isElement(entry[0])) return [];
    entries.push([entry[0], entry[1]]);
  }
  entries.sort(
    (a, b) => PathApi.compare(a[1], b[1]) || a[1].length - b[1].length,
  );
  return entries.filter(
    ([, path], i) =>
      !entries
        .slice(0, i)
        .some(([, parent]) => PathApi.isAncestor(parent, path)),
  );
}

export function getSourceElements(
  item: ElementDragItemNode & { editor: PlateEditor },
) {
  return item.isRootImage
    ? [item.element]
    : getSourceEntries(item).map(([node]) => node);
}

// Publish both sides together before Plate emits the individual value changes.
export function finishSlideDrop(
  item: ElementDragItemNode,
  targetId: string,
  updates: Partial<PlateSlide>,
) {
  const { slides, setSlides, updateSlide } = usePresentationState.getState();
  if (!slides.some((slide) => slide.id === targetId)) return;
  if (!hasSourceEditor(item)) {
    updateSlide(targetId, updates);
    return;
  }

  const source = item.editor;
  const original = slides.find((slide) => slide.id === source.id);
  if (!original || source.dom.readOnly) return;

  let sourceUpdate: Partial<PlateSlide>;
  if (item.isRootImage) {
    if (!original.rootImage) return;
    usePresentationState.getState().clearRootImageGeneration(source.id);
    sourceUpdate = { rootImage: undefined };
  } else {
    const entries = getSourceEntries(item);
    if (!entries.length || (updates.rootImage && entries.length !== 1)) return;
    source.tf.withoutNormalizing(() => {
      for (const [, path] of entries.reverse()) {
        source.tf.removeNodes({ at: path });
      }
    });
    sourceUpdate = { content: source.children as PlateSlide["content"] };
  }

  setSlides(
    slides.map((slide) => {
      const next =
        slide.id === source.id ? { ...slide, ...sourceUpdate } : slide;
      return slide.id === targetId ? { ...next, ...updates } : next;
    }),
  );
}
