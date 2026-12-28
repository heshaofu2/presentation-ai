import { type useSortable } from "@dnd-kit/sortable";

import { cn } from "@/lib/utils";

export function SlideDropLine({
  sortable: { isOver, index, activeIndex },
  slideWidth,
}: {
  sortable: ReturnType<typeof useSortable>;
  slideWidth?: number;
}) {
  if (!isOver || activeIndex < 0 || activeIndex === index) return null;
  const before = index < activeIndex;
  return (
    <div
      aria-hidden="true"
      data-slide-drop={before ? "before" : "after"}
      style={{ width: slideWidth }}
      className={cn(
        "pointer-events-none absolute inset-x-0 z-50 mx-auto h-0.5 max-w-full rounded-full bg-blue-500",
        before && (slideWidth ? "-top-4" : "-top-2"),
        !before && (slideWidth ? "-bottom-4" : "-bottom-2"),
      )}
    />
  );
}
