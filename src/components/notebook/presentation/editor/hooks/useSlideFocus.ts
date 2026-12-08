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
      // Keep the caret or block selection from the click that activated the slide.
      if (
        focused &&
        (focused === blockInput?.current ||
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
