import { useLayoutEffect } from "react";
import { usePresentationState } from "@/states/presentation-state";
import { saveCurrentSlides } from "./useDebouncedSave";

export function useSlideChangeWatcher({
  debounceDelay = 600,
  enabled = true,
} = {}) {
  useLayoutEffect(() => {
    if (!enabled) return;
    return usePresentationState.subscribe((state, previous) => {
      if (
        state.isGeneratingPresentation ||
        state.isReadOnly ||
        state.onReviewExit ||
        !state.currentPresentationId ||
        state.currentPresentationId !== previous.currentPresentationId ||
        state.contentVersion !== previous.contentVersion ||
        state.slides === previous.slides
      )
        return;
      void saveCurrentSlides(debounceDelay);
    });
  }, [enabled, debounceDelay]);
}
