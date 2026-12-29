"use client";

import { BlockSelectionPlugin } from "@platejs/selection/react";
import { type PlateEditor } from "platejs/react";
import { useEffect } from "react";

export function useSlideFocus(
  editor: PlateEditor,
  currentSlideId: string | null,
  slideId: string | undefined,
) {
  useEffect(() => {
    if (currentSlideId !== slideId) return;

    const timer = window.setTimeout(() => {
      const focused = document.activeElement;
      const blockInput = editor.getOption(BlockSelectionPlugin, "shadowInputRef");
      // Preserve focus on the slide frame, thumbnail, caret, or selected blocks.
      if (
        focused &&
        (focused.closest("[data-slide-sidebar], [data-card-copilot], [data-comments-panel]") ||
          focused.getAttribute("data-slide-frame") === slideId ||
          focused === blockInput?.current ||
          editor.api.toDOMNode(editor)?.contains(focused))
      ) {
        return;
      }

      try {
        editor.tf.focus({ edge: "endEditor" });
      } catch {}
    }, 100);

    return () => window.clearTimeout(timer);
  }, [currentSlideId, slideId, editor]);
}
