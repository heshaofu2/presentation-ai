"use client";

import { nanoid } from "nanoid";

import { type PlateSlide } from "@/components/notebook/presentation/utils/parser";
import { getSlideAspectRatioForGenerationAspectRatio } from "@/lib/presentation/aspect-ratio";
import { usePresentationState } from "@/states/presentation-state";

export type InsertPosition = "before" | "after";

export function useSlideOperations() {
  const setSlides = usePresentationState((s) => s.setSlides);
  const setCurrentSlideId = usePresentationState((s) => s.setCurrentSlideId);
  const buildSlide = (slide?: PlateSlide): PlateSlide => {
    if (slide) {
      return slide;
    }

    const { generationAspectRatio } = usePresentationState.getState();

    return {
      content: [
        {
          type: "h1",
          children: [{ text: "" }],
        },
      ],
      id: nanoid(),
      alignment: "center",
      formatCategory: "presentation",
      aspectRatio: getSlideAspectRatioForGenerationAspectRatio(
        generationAspectRatio,
      ),
    };
  };

  const insertSlides = (
    position: InsertPosition,
    id: string | undefined,
    additions: PlateSlide[],
  ) => {
    const { slides } = usePresentationState.getState();
    const index =
      id === undefined
        ? slides.length
        : slides.findIndex((slide) => slide.id === id);
    if (index < 0 || !additions[0]) return;

    const updatedSlides = [...slides];
    const insertIndex =
      id !== undefined && position === "after" ? index + 1 : index;
    updatedSlides.splice(insertIndex, 0, ...additions);
    setSlides(updatedSlides);
    setCurrentSlideId(additions[0].id);
  };

  const addSlide = (position: InsertPosition, id: string, slide?: PlateSlide) =>
    insertSlides(position, id, [buildSlide(slide)]);

  const addFirstSlide = () => insertSlides("before", undefined, [buildSlide()]);

  const deleteSlides = (ids: string[]) => {
    const { slides } = usePresentationState.getState();
    const removed = new Set(ids);
    const index = slides.findIndex((slide) => removed.has(slide.id));
    if (index < 0) return;

    const remaining = slides.filter((slide) => !removed.has(slide.id));
    // The autosave and hydration paths treat an empty array as an unloaded deck.
    if (!remaining.length) remaining.push(buildSlide());
    const next = remaining[index] ?? remaining[remaining.length - 1]!;
    setSlides(remaining);
    setCurrentSlideId(next.id);
    return next.id;
  };

  return { addSlide, addFirstSlide, insertSlides, deleteSlides };
}
