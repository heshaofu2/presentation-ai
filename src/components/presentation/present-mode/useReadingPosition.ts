import { useLayoutEffect, useRef, type RefObject } from "react";

import {
  usePresentationStore,
  type ReadingMode,
} from "@/states/presentation-state";

export function useReadingPosition(
  viewport: RefObject<HTMLDivElement | null>,
  mode: ReadingMode | null,
  narrow: boolean,
  slideIds: string[],
) {
  const store = usePresentationStore();
  const position = useRef({ id: "", offset: 0, height: 0 });

  function navigate(id: string) {
    store.getState().setCurrentSlideId(id);
    if (mode !== "continuous") return;
    const root = viewport.current;
    const frame = root?.querySelector<HTMLElement>(
      `[data-slide-frame="${CSS.escape(id)}"]`,
    );
    if (root && frame) {
      root.focus({ preventScroll: true });
      root.scrollTop += frame.getBoundingClientRect().top;
    }
  }

  useLayoutEffect(() => {
    const root = viewport.current;
    if (!root || !mode) {
      position.current = { id: "", offset: 0, height: 0 };
      return;
    }

    const continuous = mode === "continuous";
    const frames = Array.from(
      root.querySelectorAll<HTMLElement>("[data-slide-frame]"),
    );
    const byId = new Map(
      frames.map((frame) => [frame.dataset.slideFrame, frame]),
    );
    const current = () => byId.get(store.getState().currentSlideId ?? "");
    if (continuous) root.focus({ preventScroll: true });

    let measuredHeight = 0;
    // Use the same slide and relative offset when its height changes on rotation.
    function restore() {
      const frame = current();
      if (!frame || !root) return;
      measuredHeight = frame.clientHeight ? root.scrollHeight : 0;
      if (!measuredHeight) return;
      const saved = position.current;
      const offset =
        saved.id === frame.dataset.slideFrame && saved.height
          ? (saved.offset * frame.scrollHeight) / saved.height
          : 0;
      if (continuous) {
        root.scrollTop += frame.getBoundingClientRect().top + offset;
      } else {
        root.scrollTop = 0;
        frame.scrollTop = offset;
      }
    }
    restore();

    const track = () => {
      let frame = current();
      // A wide slide initially has no height until the scaled editor is measured.
      // Ignore the resulting scroll clamp so it cannot replace the saved anchor.
      if (!frame || root.scrollHeight !== measuredHeight) return;
      if (continuous) {
        const atEnd =
          root.scrollTop > 0 &&
          root.scrollHeight - root.clientHeight - root.scrollTop < 2;
        const bounds = frame.getBoundingClientRect();
        if (atEnd || bounds.top > 1 || bounds.bottom <= 1) {
          frame = atEnd
            ? frames.at(-1)
            : frames.find((item) => item.getBoundingClientRect().bottom > 1);
          const id = frame?.dataset.slideFrame;
          if (!frame || !id) return;
          if (id !== store.getState().currentSlideId)
            store.getState().setCurrentSlideId(id);
        }
      }
      position.current = {
        id: frame.dataset.slideFrame!,
        offset: continuous
          ? -frame.getBoundingClientRect().top
          : frame.scrollTop,
        height: frame.scrollHeight,
      };
    };

    const observer = new IntersectionObserver(track, { root });
    if (continuous) frames.forEach((frame) => observer.observe(frame));
    // Also track offsets inside a tall slide, where visibility does not change.
    root.addEventListener("scroll", track, true);
    const resize = new ResizeObserver(restore);
    frames.forEach((frame) => resize.observe(frame));
    return () => {
      measuredHeight = 0;
      resize.disconnect();
      observer.disconnect();
      root.removeEventListener("scroll", track, true);
    };
  }, [mode, narrow, slideIds, store, viewport]);

  return navigate;
}
