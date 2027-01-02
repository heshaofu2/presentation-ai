import { useLayoutEffect, useRef, useState, type RefObject } from "react";

import {
  usePresentationStore,
  type ReadingMode,
} from "@/states/presentation-state";

// Scroll into the target rather than leaving a fractional strip of the
// previous slide at the top when WebKit rounds the scroll position.
function alignSlot(root: HTMLElement, slot: HTMLElement, offset = 0) {
  const top = root.scrollTop + slot.getBoundingClientRect().top + offset;
  root.scrollTop = offset ? Math.round(top) : Math.ceil(top);
}

function useReadingProgress(remember: boolean, slideIds: string[]) {
  const store = usePresentationStore();
  // Remember only a visible slide ID, scoped to this tab and presentation.
  // An explicit exit must not override the author's next starting slide.
  useLayoutEffect(() => {
    if (!remember) return;
    const key = "presentation.slide:" + window.location.pathname;
    try {
      const saved = sessionStorage.getItem(key);
      if (saved && slideIds.includes(saved)) {
        store.getState().setCurrentSlideId(saved);
      } else {
        // A hidden or deleted page must not pin its temporary replacement.
        const current = store.getState().currentSlideId;
        if (current && current !== slideIds[0] && slideIds.includes(current))
          sessionStorage.setItem(key, current);
        else if (saved) sessionStorage.removeItem(key);
      }
    } catch {
      // Private web views can deny storage.
    }
    return store.subscribe((state, prev) => {
      try {
        if (!state.isPresenting) sessionStorage.removeItem(key);
        else if (
          state.currentSlideId &&
          state.currentSlideId !== prev.currentSlideId
        )
          sessionStorage.setItem(key, state.currentSlideId);
      } catch {
        // Reading does not depend on storage.
      }
    });
  }, [remember, slideIds, store]);
}

export function useReadingPosition(
  viewport: RefObject<HTMLDivElement | null>,
  mode: ReadingMode | null,
  slideIds: string[],
  {
    narrow,
    playback,
    pagedId,
  }: {
    narrow: boolean;
    playback: boolean;
    pagedId: string | null;
  },
) {
  const store = usePresentationStore();
  const lastTop = useRef(0);
  const position = useRef({ id: "", offset: 0, height: 0 });

  useReadingProgress(playback, slideIds);
  const [nearby, setNearby] = useState(() => new Set<string>());

  function navigate(id: string) {
    store.getState().setCurrentSlideId(id);
    if (mode !== "continuous") return;
    const root = viewport.current;
    const frame = root?.querySelector<HTMLElement>(
      `[data-reading-slot="${CSS.escape(id)}"]`,
    );
    if (root && frame) {
      position.current = { id, offset: 0, height: 0 };
      root.focus({ preventScroll: true });
      alignSlot(root, frame);
      lastTop.current = root.scrollTop;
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
      root.querySelectorAll<HTMLElement>(
        continuous ? "[data-reading-slot]" : "[data-slide-frame]",
      ),
    );
    const idOf = (el: HTMLElement) =>
      continuous ? el.dataset.readingSlot! : el.dataset.slideFrame!;
    const byId = new Map(frames.map((frame) => [idOf(frame), frame]));
    const current = () =>
      byId.get(pagedId ?? store.getState().currentSlideId ?? "");
    if (continuous) root.focus({ preventScroll: true });

    let measuredHeight = 0;
    // A scroll may arrive before ResizeObserver settles the newly mounted
    // pages. Keep that movement, but ignore the browser clamping a shorter deck.
    function scrolledDuringResize(view: HTMLElement) {
      const limit = Math.max(0, view.scrollHeight - view.clientHeight);
      if (lastTop.current > limit && view.scrollTop > 0) return false;
      return Math.abs(view.scrollTop - lastTop.current) > 1;
    }
    // Use the same slide and relative offset when its height changes on rotation.
    function restore() {
      const frame = current();
      if (!frame || !root) return;
      const userScrolled =
        continuous && measuredHeight > 0 && scrolledDuringResize(root);
      measuredHeight = frame.clientHeight ? root.scrollHeight : 0;
      if (userScrolled) return track();
      if (!measuredHeight) return;
      const saved = position.current;
      const offset =
        saved.id === idOf(frame) && saved.height
          ? (saved.offset * frame.scrollHeight) / saved.height
          : 0;
      if (continuous) {
        if (frame === frames.at(-1) && offset < 0)
          root.scrollTop = root.scrollHeight;
        else alignSlot(root, frame, offset);
        lastTop.current = root.scrollTop;
      } else {
        root.scrollTop = 0;
        frame.scrollTop = offset;
      }
    }

    const savePosition = (frame: HTMLElement) => {
      position.current = {
        id: idOf(frame),
        offset: continuous
          ? -frame.getBoundingClientRect().top
          : frame.scrollTop,
        height: frame.scrollHeight,
      };
    };

    const track = () => {
      let frame = current();
      // A wide slide initially has no height until the scaled editor is measured.
      // Ignore the resulting scroll clamp so it cannot replace the saved anchor.
      if (!frame || !measuredHeight) return;
      if (
        root.scrollHeight !== measuredHeight &&
        !(continuous && scrolledDuringResize(root))
      )
        return;
      lastTop.current = root.scrollTop;
      if (continuous) {
        const atEnd =
          root.scrollTop > 0 &&
          root.scrollHeight - root.clientHeight - root.scrollTop < 2;
        const bounds = frame.getBoundingClientRect();
        if (atEnd || bounds.top > 1 || bounds.bottom <= 1) {
          frame = atEnd
            ? frames.at(-1)
            : frames.find((item) => item.getBoundingClientRect().bottom > 1);
          const id = frame && idOf(frame);
          if (!frame || !id) return;
          if (id !== store.getState().currentSlideId)
            store.getState().setCurrentSlideId(id);
        }
      }
      savePosition(frame);
    };

    restore();

    const observer = continuous
      ? new IntersectionObserver(
          (entries) => {
            setNearby((previous) => {
              const next = new Set(previous);
              for (const entry of entries) {
                const id = idOf(entry.target as HTMLElement);
                if (entry.isIntersecting) next.add(id);
                else next.delete(id);
              }
              return next;
            });
            track();
          },
          { root, rootMargin: `${Math.ceil(root.clientHeight / 2)}px 0px` },
        )
      : null;
    if (observer) frames.forEach((frame) => observer.observe(frame));
    // Also track offsets inside a tall slide, where visibility does not change.
    root.addEventListener("scroll", track, true);
    // Preserve scroll height when a distant editor is replaced by an empty slot.
    const resize = new ResizeObserver((entries) => {
      if (continuous) {
        for (const { target } of entries) {
          const slot = target as HTMLElement;
          const height = slot.getBoundingClientRect().height;
          if (slot.firstElementChild && height > 0)
            slot.style.setProperty("--reading-height", height + "px");
        }
      }
      restore();
    });
    frames.forEach((frame) => resize.observe(frame));
    return () => {
      measuredHeight = 0;
      resize.disconnect();
      observer?.disconnect();
      root.removeEventListener("scroll", track, true);
    };
  }, [mode, narrow, pagedId, slideIds, store, viewport]);

  return { navigate, nearby };
}
