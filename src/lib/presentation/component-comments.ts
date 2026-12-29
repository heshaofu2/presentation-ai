import { type PlateSlide } from "@/components/notebook/presentation/utils/parser";
import { type Descendant } from "platejs";

export type CommentTarget = {
  slideId: string;
  // Layout media lives outside the Plate document.
  nodeId: string | null;
};

export type ComponentComment = {
  id: string;
  nodeId: string | null;
  text: string;
  createdAt: number;
};

export function commentTargets(slide: PlateSlide) {
  const targets = new Map<string | null, Descendant | null>();
  if (slide.rootImage) targets.set(null, null);
  function visit(nodes: Descendant[]) {
    for (const node of nodes) {
      if (!Array.isArray(node.children)) continue;
      if (typeof node.id === "string") targets.set(node.id, node);
      visit(node.children);
    }
  }
  visit(slide.content);
  return targets;
}

export function pruneComponentComments(slide: PlateSlide): PlateSlide {
  if (slide.componentComments === undefined) return slide;
  const targets = commentTargets(slide);
  const comments = Array.isArray(slide.componentComments)
    ? slide.componentComments.filter(
        (item) =>
          item &&
          typeof item.id === "string" &&
          targets.has(item.nodeId) &&
          typeof item.text === "string" &&
          item.text.trim() &&
          Number.isFinite(item.createdAt),
      )
    : [];
  if (comments.length) return { ...slide, componentComments: comments };
  return withoutSlideComments(slide);
}

export function withoutSlideComments<T extends object>(slide: T): T {
  const copy = { ...slide };
  if ("componentComments" in copy) delete copy.componentComments;
  return copy;
}

export function withoutComponentComments<T>(content: T): T {
  if (
    !content ||
    typeof content !== "object" ||
    !("slides" in content) ||
    !Array.isArray(content.slides)
  )
    return content;
  return {
    ...content,
    slides: content.slides.map((slide: unknown) =>
      slide && typeof slide === "object" ? withoutSlideComments(slide) : slide,
    ),
  };
}
