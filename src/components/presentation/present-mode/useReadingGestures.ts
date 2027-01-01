"use client";

import { useTranslations } from "next-intl";
import { useRef, type PointerEvent as ReactPointerEvent } from "react";

import { type PlateSlide } from "@/components/notebook/presentation/utils/parser";
import { usePresentationState } from "@/states/presentation-state";

interface PointerGesture {
  pointerId: number;
  startX: number;
  startY: number;
}

const TAP_DISTANCE_THRESHOLD = 12;
const SWIPE_DISTANCE_THRESHOLD = 56;

function isPortraitRatio(value?: string): boolean {
  if (!value) return false;

  const parts = value.split(":").map(Number);
  if (parts.length !== 2) {
    return false;
  }

  const width = parts[0] ?? Number.NaN;
  const height = parts[1] ?? Number.NaN;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0) {
    return false;
  }

  return height > width;
}

function isPhoneFormattedSlide(slide?: PlateSlide): boolean {
  if (!slide) return false;

  if (slide.aspectRatio?.type === "ratio") {
    return isPortraitRatio(slide.aspectRatio.value);
  }

  return false;
}

export function useReadingGestures(
  phone: boolean,
  continuous: boolean,
  count: number,
) {
  const t = useTranslations("sharing");
  const portraitSlide = usePresentationState((s) =>
    isPhoneFormattedSlide(
      s.slides.find((slide) => slide.id === s.currentSlideId),
    ),
  );
  const next = usePresentationState((s) => s.nextSlide);
  const previous = usePresentationState((s) => s.previousSlide);
  const setHeader = usePresentationState((s) => s.setShouldShowExitHeader);
  const gesture = useRef<PointerGesture | null>(null);
  const paginate = !continuous && count > 1 && (phone || portraitSlide);

  // Listen on the slide itself so native scrolling, links and pinch zoom still work.
  return {
    role: paginate ? "application" : undefined,
    "aria-label": paginate
      ? t("phonePresentationNavigationOverlay")
      : undefined,
    onPointerDownCapture(event: ReactPointerEvent<HTMLDivElement>) {
      gesture.current = null;
      if (
        !event.isPrimary ||
        !event.currentTarget.contains(event.target as Node)
      )
        return;
      if (
        event.target instanceof Element &&
        event.target.closest("a,button,input,video,audio,select,textarea")
      )
        return;
      if (event.clientY >= 80) setHeader(false);
      gesture.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
      };
    },
    onPointerCancelCapture() {
      gesture.current = null;
    },
    onPointerUpCapture(event: ReactPointerEvent<HTMLDivElement>) {
      const start = gesture.current;
      gesture.current = null;
      if (
        !start ||
        start.pointerId !== event.pointerId ||
        (window.visualViewport?.scale ?? 1) > 1
      )
        return;
      const dx = event.clientX - start.startX;
      const dy = event.clientY - start.startY;
      const tap =
        Math.max(Math.abs(dx), Math.abs(dy)) <= TAP_DISTANCE_THRESHOLD;
      if (tap && event.clientY < 80) {
        setHeader(true);
        return;
      }
      if (!paginate) return;
      if (
        Math.abs(dx) >= SWIPE_DISTANCE_THRESHOLD &&
        Math.abs(dx) > Math.abs(dy)
      ) {
        if (
          event.target instanceof Element &&
          event.target.closest("table,pre")
        )
          return;
        if (dx > 0) next();
        else previous();
      } else if (tap) {
        if (event.clientX >= event.currentTarget.clientWidth / 2) next();
        else previous();
      }
    },
  };
}
