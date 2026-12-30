"use client";

import {
  closestCenter,
  type CollisionDetection,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  hasSortableData,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { useCallback, useMemo } from "react";

import { isVisibleSlide } from "@/lib/presentation/slide-visibility";
import { usePresentationState } from "@/states/presentation-state";

// Count the cards above the pointer without the dragged card. This gives
// arrayMove's final index directly, including gaps between unequal cards.
export const slideCollision: CollisionDetection = (args) => {
  const { active, droppableRects, pointerCoordinates } = args;
  if (!pointerCoordinates) return closestCenter(args);
  if (!hasSortableData(active)) return [];

  const { items, index } = active.data.current.sortable;
  const { x, y } = pointerCoordinates;
  const first = droppableRects.get(items[0]!);
  const last = droppableRects.get(items[items.length - 1]!);
  if (
    !first ||
    !last ||
    x < first.left ||
    x > first.right ||
    y < first.top - 32 ||
    y > last.bottom + 32
  ) {
    return [];
  }

  let destination = 0;
  for (const id of items) {
    if (id === active.id) continue;
    const rect = droppableRects.get(id);
    if (!rect) return [];
    if (y < rect.top + rect.height / 2) break;
    destination++;
  }

  const id = items[destination];
  return destination === index || id == null ? [] : [{ id }];
};

export function usePresentationSlides() {
  const slides = usePresentationState((s) => s.slides);
  const setSlides = usePresentationState((s) => s.setSlides);
  const setCurrentSlideId = usePresentationState((s) => s.setCurrentSlideId);
  const isPresenting = usePresentationState((s) => s.isPresenting);
  const setIsReorderingSlides = usePresentationState(
    (s) => s.setIsReorderingSlides,
  );

  // Configure DnD sensors
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8, // 8px
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: {
        start: ["Space"],
        cancel: ["Escape"],
        end: ["Space", "Enter", "Tab"],
      },
    }),
  );

  const slideIds = useMemo(
    () =>
      (isPresenting ? slides.filter(isVisibleSlide) : slides).map(
        (slide) => slide.id,
      ),
    [isPresenting, slides],
  );

  const handleDragEnd = useCallback(
    ({ active, over }: DragEndEvent) => {
      setIsReorderingSlides(false);
      const { slides, isPresenting, isGeneratingPresentation, isReadOnly } =
        usePresentationState.getState();
      if (isPresenting || isGeneratingPresentation || isReadOnly) return;
      if (!over || active.id === over.id) return;

      const oldIndex = slides.findIndex((slide) => slide.id === active.id);
      const newIndex = slides.findIndex((slide) => slide.id === over.id);
      const draggedSlide = slides[oldIndex];
      if (!draggedSlide || newIndex === -1) return;

      setSlides(arrayMove(slides, oldIndex, newIndex));
      setCurrentSlideId(draggedSlide.id);
    },
    [setSlides, setCurrentSlideId, setIsReorderingSlides],
  );

  // Expose a start handler to set reordering flag (to be wired in DndContext)
  const handleDragStart = useCallback(() => {
    if (isPresenting) return;
    setIsReorderingSlides(true);
  }, [isPresenting, setIsReorderingSlides]);

  // Scroll to a slide by index
  const scrollToSlide = useCallback((id: string) => {
    // Target the slide wrapper instead of slide container
    const slideElement = document.querySelector(`.slide-wrapper-${id}`);

    if (slideElement) {
      // Find the scrollable container
      const scrollContainer = document.querySelector(".presentation-slides");

      if (scrollContainer) {
        // Calculate the scroll position
        scrollContainer.scrollTo({
          top: (slideElement as HTMLElement).offsetTop - 30, // Add a small offset for better visibility
          behavior: "smooth",
        });
      }
    }
  }, []);

  return {
    items: slideIds,
    slideIds,
    slides, // Still exposed for components that need full slide data
    sensors,
    isPresenting,
    handleDragStart,
    handleDragEnd,
    handleDragCancel: () => setIsReorderingSlides(false),
    scrollToSlide,
  };
}
