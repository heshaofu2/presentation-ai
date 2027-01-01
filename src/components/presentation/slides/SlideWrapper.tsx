"use client";

import { useSortable } from "@dnd-kit/sortable";
import { EyeOff, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import React, { useEffect, useMemo } from "react";

import {
  copyPresentationSlides,
  duplicatePresentationSlide,
  readPresentationSlides,
} from "@/components/notebook/presentation/editor/utils/presentation-clipboard";
import { usePresentationTheme } from "@/components/presentation/providers/PresentationThemeProvider";
import { Button } from "@/components/ui/button";
import { useSlideContentScaling } from "@/hooks/presentation/useSlideContentScaling";
import { useSlideOperations } from "@/hooks/presentation/useSlideOperations";
import { DEFAULT_PRESENTATION_SLIDE_ASPECT_RATIO } from "@/lib/presentation/aspect-ratio";
import { resolvePresentationThemeData } from "@/lib/presentation/theme-resolution";
import { cn } from "@/lib/utils";
import { usePresentationState } from "@/states/presentation-state";
import {
  getPresentModeOverlayClasses,
  getPresentModeSlideClasses,
} from "../present-mode/present-mode-styles";
import { useReadingLayout } from "../present-mode/reading-layout";
import { SlideDropLine } from "./SlideDropLine";
import { SlideEditor } from "./SlideEditor";

interface SlideWrapperProps {
  children: React.ReactNode;
  id: string;
  className?: string;
  isReadOnly?: boolean;
  slideWidth?: string;
  slidesCount?: number;
}

export function SlideWrapper({
  children,
  id,
  className,
  isReadOnly = false,
  slideWidth,
  slidesCount = 0,
}: SlideWrapperProps) {
  const t = useTranslations("editor");
  const isGenerating = usePresentationState((s) => s.isGeneratingPresentation);
  const isPresenting = usePresentationState((s) => s.isPresenting);
  const isReorderingSlides = usePresentationState((s) => s.isReorderingSlides);
  const currentSlideId = usePresentationState((s) => s.currentSlideId);
  const isFirstSlide = usePresentationState((s) => s.slides[0]?.id === id);
  const presentModeSlideOffset = usePresentationState((s) => {
    const slideIndex = s.slides.findIndex((slide) => slide.id === id);
    const currentSlideIndex = s.slides.findIndex(
      (slide) => slide.id === s.currentSlideId,
    );

    if (slideIndex < 0 || currentSlideIndex < 0) {
      return 0;
    }

    return slideIndex - currentSlideIndex;
  });
  // setSlides no longer needed after extracting operations
  // Select only this slide's data so other slides don't re-render on unrelated changes
  const currentSlide = usePresentationState((s) =>
    s.slides.find((slide) => slide.id === id),
  );
  // Resolve format category and aspect ratio with defaults
  // If not set, default to presentation format with fluid aspect ratio
  const { reflow, continuous } = useReadingLayout(currentSlide);
  const paged = isPresenting && !continuous;
  const formatCategory = currentSlide?.formatCategory ?? "presentation";
  const aspectRatio =
    currentSlide?.aspectRatio ?? DEFAULT_PRESENTATION_SLIDE_ASPECT_RATIO;
  const zoomLevel = usePresentationState((s) => s.zoomLevel);

  // Get theme data for computing overlay background (same as ThemeBackground)
  const presentationTheme = usePresentationState((s) => s.theme);
  const customThemeData = usePresentationState((s) => s.customThemeData);
  const pageBackground = usePresentationState((s) => s.pageBackground);
  const { resolvedTheme } = usePresentationTheme();
  const isDark = resolvedTheme === "dark";

  // Compute the theme background (same logic as ThemeBackground component)
  const themeBackground = useMemo((): string => {
    const currentTheme = resolvePresentationThemeData({
      customThemeData,
      theme: presentationTheme,
    });

    const bgOverride = pageBackground.backgroundOverride;
    const themeBgOverride = currentTheme?.background?.override;

    // Ensure we return a valid string
    if (typeof bgOverride === "string" && bgOverride) return bgOverride;
    if (typeof themeBgOverride === "string" && themeBgOverride)
      return themeBgOverride;
    return isDark ? "#0a0a0a" : "#ffffff";
  }, [
    customThemeData,
    presentationTheme,
    pageBackground.backgroundOverride,
    isDark,
  ]);

  const scalingConfig = useSlideContentScaling(
    (slideWidth ?? currentSlide?.width ?? "M") as "S" | "M" | "L",
    isPresenting,
    formatCategory,
    aspectRatio,
    undefined, // containerRefOverride
    zoomLevel,
  );
  const setPresentingScaleLock = usePresentationState(
    (s) => s.setPresentingScaleLock,
  );

  const { contentRef, scaledHeight } = scalingConfig;
  const canReorder =
    !isPresenting && !isReadOnly && !isGenerating && slidesCount > 1;
  const sortable = useSortable({ id, disabled: !canReorder });
  const { setNodeRef, isDragging } = sortable;

  const presentModeTranslateY =
    presentModeSlideOffset === 0
      ? "0"
      : presentModeSlideOffset > 0
        ? "100dvh"
        : "-100dvh";
  const style = {
    transform: paged
      ? `translate3d(0, ${presentModeTranslateY}, 0)`
      : undefined,
    transition: paged
      ? "transform 320ms cubic-bezier(0.22, 1, 0.36, 1)"
      : undefined,
  };

  const [areSlideControlsActive, setAreSlideControlsActive] =
    React.useState(false);
  const slideControlsHideTimeoutRef = React.useRef<number | null>(null);

  const showSlideControls = React.useCallback(() => {
    if (slideControlsHideTimeoutRef.current !== null) {
      window.clearTimeout(slideControlsHideTimeoutRef.current);
      slideControlsHideTimeoutRef.current = null;
    }
    setAreSlideControlsActive(true);
  }, []);

  const hideSlideControls = React.useCallback(() => {
    if (slideControlsHideTimeoutRef.current !== null) {
      window.clearTimeout(slideControlsHideTimeoutRef.current);
    }
    slideControlsHideTimeoutRef.current = window.setTimeout(() => {
      setAreSlideControlsActive(false);
      slideControlsHideTimeoutRef.current = null;
    }, 180);
  }, []);

  useEffect(() => {
    return () => {
      if (slideControlsHideTimeoutRef.current !== null) {
        window.clearTimeout(slideControlsHideTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isPresenting) return;
    if (!scalingConfig.isScaleLocked) return;
    setPresentingScaleLock(id, true);
  }, [id, isPresenting, scalingConfig.isScaleLocked, setPresentingScaleLock]);

  const { addSlide, insertSlides, deleteSlides } = useSlideOperations();

  const handleCopy = (event: React.ClipboardEvent<HTMLDivElement>) => {
    if (
      document.activeElement !== event.currentTarget ||
      !currentSlide ||
      isPresenting ||
      window.getSelection()?.isCollapsed === false
    ) {
      return;
    }

    copyPresentationSlides([currentSlide], event.clipboardData);
    event.preventDefault();
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    if (
      isReadOnly ||
      isPresenting ||
      usePresentationState.getState().isGeneratingPresentation
    ) {
      return;
    }
    if (
      document.activeElement !== event.currentTarget &&
      !(event.target instanceof Element &&
        event.target
          .closest("input, textarea, [contenteditable]")
          ?.matches('[data-slate-editor="true"][contenteditable="true"]'))
    ) {
      return;
    }

    const slides = readPresentationSlides(event.clipboardData);
    if (!slides) return;

    event.preventDefault();
    event.stopPropagation();
    insertSlides("after", id, slides);
  };

  const deleteSlide = () => {
    deleteSlides([id]);
  };

  const presentWidth = Math.round(
    scalingConfig.slideWidth * Math.max(scalingConfig.scale, 0.1),
  );
  const editModeScaledWidth = Math.round(
    scalingConfig.slideWidth * Math.max(scalingConfig.scale, 0.1),
  );

  // When presentFitScale < 1, the content needs to shrink to fit the viewport.
  // We render the content at full viewport width (presentWidth) but apply a
  // CSS transform to scale it down visually. The outer wrapper is sized to
  // the scaled dimensions so the layout (overflow, centering) is correct.
  const fitScale = isPresenting && !reflow ? scalingConfig.presentFitScale : 1;
  const needsFitScaling = isPresenting && fitScale < 1;

  return (
    <div
      ref={setNodeRef}
      data-slide-frame={id}
      style={{
        ...style,
        // Ensure the parent participates in layout with the scaled height
        ...(scaledHeight ? { height: `${scaledHeight}px` } : {}),
        // Apply theme background for present mode overlay
        ...(isPresenting ? { background: themeBackground } : {}),
      }}
      className={cn(
        "group/card-container relative z-10 flex w-full flex-col pb-6",
        `slide-container-${id}`,
        isDragging && "opacity-40",
        paged && getPresentModeOverlayClasses(formatCategory),
        continuous && "items-center overflow-clip pb-0",
        id === currentSlideId && isPresenting && "z-999",
        id !== currentSlideId && paged && "pointer-events-none",
      )}
      onPointerEnter={showSlideControls}
      onPointerLeave={hideSlideControls}
      onFocus={(event) => {
        if (event.target === event.currentTarget && !isPresenting) {
          usePresentationState.getState().setCurrentSlideId(id);
        }
      }}
      onCopy={handleCopy}
      onPasteCapture={handlePaste}
      tabIndex={0}
    >
      {canReorder && (
        <SlideDropLine sortable={sortable} slideWidth={editModeScaledWidth} />
      )}
      <div
        className={cn(
          "relative w-full",
          !isPresenting && "flex justify-center",
        )}
      >
        <div
          className="relative"
          style={
            !isPresenting
              ? {
                  width: `${editModeScaledWidth}px`,
                  maxWidth: "100%",
                }
              : needsFitScaling
                ? {
                    // Set explicit dimensions to the scaled size so the
                    // grid/overflow parent sees the correct layout box.
                    ...(continuous && { marginInline: "auto" }),
                    width: `${Math.ceil(presentWidth * fitScale)}px`,
                    height: `${Math.ceil(scalingConfig.contentHeight * fitScale)}px`,
                    overflow: "hidden",
                  }
                : undefined
          }
        >
          {!isPresenting && !isReadOnly && currentSlide?.hidden && (
            <span
              title={t("hiddenSlide")}
              className="absolute right-0 bottom-full mb-1.5 flex max-w-[45%] items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground"
            >
              <EyeOff className="size-3.5 shrink-0" />
              <span className="truncate">{t("hiddenSlide")}</span>
            </span>
          )}
          <div
            ref={contentRef}
            className={cn(
              "relative origin-[top_left]",
              isPresenting && getPresentModeSlideClasses(formatCategory),
              className,
            )}
            style={{
              ...(!isPresenting && {
                width: `${scalingConfig.slideWidth}px`,
                transform: `scale(${scalingConfig.scale})`,
              }),
              ...(isPresenting && {
                width: reflow ? "100%" : `${presentWidth}px`,
                fontSize: `${scalingConfig.fontSize}px`,
                ...(needsFitScaling && {
                  transform: `scale(${fitScale})`,
                  transformOrigin: "top left",
                }),
              }),
            }}
          >
            {/* Overlay to prevent accidental editor/element drops during slide reordering */}
            {isReorderingSlides && !isPresenting && (
              <div className="absolute inset-0 z-101 cursor-grabbing bg-transparent" />
            )}

            {!isPresenting && !isReadOnly && (
              <div
                className={cn(
                  "absolute top-2 left-4 z-999999 flex opacity-0 focus-within:opacity-100 has-[[aria-expanded=true]]:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity duration-200 group-hover/card-container:opacity-100",
                  areSlideControlsActive && "opacity-100",
                  isReorderingSlides && "pointer-events-none opacity-0!",
                )}
                style={{
                  transform: `scale(${0.6 + 0.4 / scalingConfig.scale})`,
                  transformOrigin: "center center",
                }}
              >
                <SlideEditor
                  slideId={id}
                  dragHandle={canReorder ? sortable : undefined}
                  onDuplicate={() => {
                    if (currentSlide) {
                      addSlide(
                        "after",
                        id,
                        duplicatePresentationSlide(currentSlide),
                      );
                    }
                  }}
                  onDelete={deleteSlide}
                />
              </div>
            )}

            {children}
          </div>
        </div>
      </div>

      {!isPresenting && !isReadOnly && !isReorderingSlides && isFirstSlide && (
        <div
          className={cn(
            "absolute top-0 left-1/2 z-999999 -translate-x-1/2 -translate-y-[calc(100%-0.25rem)] opacity-0 transition-opacity duration-200 group-hover/card-container:opacity-100",
            areSlideControlsActive && "opacity-100",
          )}
        >
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8 rounded-full bg-background shadow-md"
            onClick={() => addSlide("before", id)}
          >
            <Plus className="h-4 w-4" />
          </Button>
        </div>
      )}

      {!isPresenting && !isReadOnly && !isReorderingSlides && (
        <div
          className={cn(
            "absolute bottom-0 left-1/2 z-999999 -translate-x-1/2 translate-y-[calc(100%-0.25rem)] opacity-0 transition-opacity duration-200 group-hover/card-container:opacity-100",
            areSlideControlsActive && "opacity-100",
          )}
        >
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8 rounded-full bg-background shadow-md"
            onClick={() => addSlide("after", id)}
          >
            <Plus className="h-4 w-4" />
          </Button>
        </div>
      )}
    </div>
  );
}
