"use client";

import { useTranslations } from "next-intl";
import { MessageSquarePlus } from "lucide-react";
import { type PlateEditor } from "platejs/react";
import { createContext, useContext } from "react";

import { type PlateSlide } from "@/components/notebook/presentation/utils/parser";
import { cn } from "@/lib/utils";
import { usePresentationState } from "@/states/presentation-state";
import styles from "./comments.module.css";

export const SlideCommentContext = createContext<Pick<
  PlateSlide,
  "id" | "componentComments"
> | null>(null);

export function commentOnSelection(editor: PlateEditor) {
  const block = editor.api.block();
  if (!block || editor.dom.readOnly) return;
  const wrapper = editor.api.toDOMNode(block[0])?.closest("[data-dnd-wrapper]");
  const anchor = wrapper?.querySelector<HTMLElement>(
    ":scope > div > [data-comment-anchor]",
  );
  const nodeId = anchor?.dataset.commentAnchor;
  if (nodeId) {
    usePresentationState
      .getState()
      .openComments({ slideId: editor.id, nodeId });
  }
}

export function ComponentComment({
  nodeId,
  depth = 1,
}: {
  nodeId: string | null;
  depth?: number;
}) {
  const t = useTranslations("editor");
  const slide = useContext(SlideCommentContext);
  const active = usePresentationState(
    (s) =>
      s.activeRightPanel === "comments" &&
      s.commentTarget?.slideId === slide?.id &&
      s.commentTarget?.nodeId === nodeId,
  );
  if (!slide) return null;

  const count =
    slide.componentComments?.filter((comment) => comment.nodeId === nodeId)
      .length ?? 0;
  const label = count ? t("viewComponentComments", { count }) : t("addComponentComment");
  return (
    <span
      contentEditable={false}
      data-comment-anchor={nodeId ?? ""}
      data-html2canvas-ignore
      aria-current={active || undefined}
      className={cn(
        styles.anchor,
        "pointer-events-none absolute inset-0 z-100000 rounded-sm print:hidden",
        active && "ring-2 ring-inset ring-amber-500",
      )}
    >
      <button
        type="button"
        data-plate-prevent-deselect
        title={label}
        aria-label={label}
        data-count={count || undefined}
        className={cn(
          "absolute top-0 flex size-6 cursor-pointer items-center justify-center rounded-full border shadow-sm transition-opacity focus-visible:pointer-events-auto focus-visible:opacity-100",
          nodeId === null
            ? "top-2 right-2"
            : depth === 2
              ? "-top-5 right-2"
              : depth > 2
                ? "right-0"
                : "-right-6 max-md:right-0",
          count || active
            ? "pointer-events-auto border-amber-300 bg-amber-100 text-amber-950 hover:bg-amber-200"
            : "border-border bg-background text-foreground opacity-0 hover:bg-accent",
          count &&
            "font-sans text-xs font-semibold after:content-[attr(data-count)]",
        )}
        onPointerDown={(event) => event.stopPropagation()}
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) => {
          event.stopPropagation();
          usePresentationState
            .getState()
            .openComments({ slideId: slide.id, nodeId });
        }}
      >
        {!count && <MessageSquarePlus className="size-3.5" />}
      </button>
    </span>
  );
}
