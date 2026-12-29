import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";

function slideAtReadingLine(viewport: HTMLElement) {
  const slides = viewport.getElementsByClassName("slide-wrapper");
  const line = viewport.getBoundingClientRect().top + viewport.clientHeight / 3;
  let low = 0;
  let high = slides.length - 1;
  if (viewport.scrollTop + viewport.clientHeight >= viewport.scrollHeight - 1) {
    low = high;
  }
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (slides[mid]!.getBoundingClientRect().top <= line) low = mid;
    else high = mid - 1;
  }
  return slides[low]?.querySelector<HTMLElement>("[data-slide-frame]")?.dataset
    .slideFrame;
}

function revealThumbnail(list: HTMLElement, id: string) {
  const button = list.querySelector<HTMLElement>(
    `[data-slide-thumbnail="${CSS.escape(id)}"]`,
  );
  if (!button || !list.clientHeight) return;
  const rect = button.getBoundingClientRect();
  const top = rect.top - list.getBoundingClientRect().top;
  const height = list.clientHeight;
  const center = top + rect.height / 2;
  const margin = Math.min(height / 2, Math.max(height * 0.2, rect.height / 2));
  if (center >= margin && center <= height - margin) return;

  const outside = top >= height || top + rect.height <= 0;
  const start = list.scrollTop;
  // Move a little further into the safe zone to avoid nudging on every slide.
  const inset = Math.max(margin, height * 0.35);
  const target = outside
    ? height / 2
    : center < margin
      ? inset
      : height - inset;
  const end = Math.max(
    0,
    Math.min(list.scrollHeight - height, start + center - target),
  );
  if (Math.abs(end - start) < 1) return;
  if (
    outside ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    list.scrollTop = end;
    return;
  }

  const started = performance.now();
  let frame: number;
  const step = (now: number) => {
    const progress = Math.min(1, (now - started) / 180);
    list.scrollTop = start + (end - start) * (1 - (1 - progress) ** 3);
    if (progress < 1) frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
  return () => cancelAnimationFrame(frame);
}

export function useThumbnailFollow(
  listRef: RefObject<HTMLDivElement | null>,
  viewport: HTMLElement | null,
  currentId: string | null,
) {
  // Scrolling must not change the editor's currentSlideId: that moves the caret.
  const [readingId, setReadingId] = useState<string>();
  const cancel = useRef<(() => void) | undefined>(undefined);
  const sidebarTarget = useRef<string | null>(null);
  const trackViewport = useRef(false);

  const pause = useCallback(() => {
    trackViewport.current = false;
    cancel.current?.();
  }, []);

  const follow = useCallback(
    (id: string) => {
      cancel.current?.();
      const frame = requestAnimationFrame(() => {
        if (listRef.current)
          cancel.current = revealThumbnail(listRef.current, id);
      });
      cancel.current = () => cancelAnimationFrame(frame);
    },
    [listRef],
  );

  const navigate = (id: string) => {
    pause();
    setReadingId(undefined);
    sidebarTarget.current = id === currentId ? null : id;
  };

  useLayoutEffect(() => {
    pause();
    setReadingId(undefined);
    if (viewport && currentId && sidebarTarget.current !== currentId)
      follow(currentId);
    sidebarTarget.current = null;
    return pause;
  }, [currentId, viewport, follow, pause]);

  useEffect(() => {
    if (!viewport) return;
    // Ignore scrolling caused by thumbnail navigation, focus and layout changes.
    const startScroll = () => {
      trackViewport.current = true;
    };
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey && event.deltaY) startScroll();
    };
    const onPointer = (event: PointerEvent) => {
      if (event.target === viewport) startScroll();
    };
    const onKey = (event: KeyboardEvent) => {
      if (
        event.target instanceof Element &&
        event.target.closest("input, textarea, [contenteditable]")
      )
        return;
      if (
        [
          "PageUp",
          "PageDown",
          "Home",
          "End",
          "ArrowUp",
          "ArrowDown",
          " ",
        ].includes(event.key)
      ) {
        startScroll();
      }
    };
    const onScroll = () => {
      if (!trackViewport.current) return;
      const id = slideAtReadingLine(viewport);
      if (!id) return;
      setReadingId(id);
      cancel.current?.();
      const timer = window.setTimeout(() => follow(id), 100);
      cancel.current = () => window.clearTimeout(timer);
    };
    const activate = (event: Event) => {
      if (event.type === "beforeinput" && !trackViewport.current) return;
      if (!(event.target instanceof Element)) return;
      const id =
        event.target.closest<HTMLElement>("[data-slide-frame]")?.dataset
          .slideFrame;
      if (!id) return;
      pause();
      setReadingId(undefined);
      follow(id);
    };
    const controller = new AbortController();
    const { signal } = controller;
    viewport.addEventListener("wheel", onWheel, { passive: true, signal });
    viewport.addEventListener("touchmove", startScroll, {
      passive: true,
      signal,
    });
    viewport.addEventListener("pointerdown", onPointer, { signal });
    viewport.addEventListener("keydown", onKey, { signal });
    viewport.addEventListener("scroll", onScroll, { signal });
    viewport.addEventListener("click", activate, { capture: true, signal });
    viewport.addEventListener("focusin", activate, { capture: true, signal });
    viewport.addEventListener("beforeinput", activate, {
      capture: true,
      signal,
    });
    return () => controller.abort();
  }, [viewport, follow, pause]);

  return { activeId: readingId ?? currentId, pause, navigate };
}
