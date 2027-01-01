"use client";

import { useMemo, type ReactNode } from "react";

import { FontLoader } from "@/components/plate/utils/font-loader";
import { ReflowContext, useReadingLayout } from "@/components/presentation/present-mode/reading-layout";
import { cn } from "@/lib/utils";
import { type PlateSlide } from "../../utils/parser";
import { PresentationRenderProvider } from "../context/PresentationRenderContext";
import ImageSlide from "../custom-elements/image-slide/ImageSlide";
import ImageSlideStatic from "../custom-elements/image-slide/ImageSlideStatic";
import {
  getLayoutClasses,
  getPresentingClasses,
  getSlideCustomStyles,
  getSlideFormatStyles,
} from "../utils/slide-format-styles";

interface PresentationRootProps {
  className?: string;
  initialContent?: PlateSlide;
  fontsToLoad: string[];
  isPresenting: boolean;
  readOnly: boolean;
  isStatic?: boolean;
  onActivateSlide?: (slideId: string) => void;
  children: ReactNode;
}

export function PresentationRoot({
  className,
  initialContent,
  fontsToLoad,
  isPresenting,
  readOnly,
  isStatic = false,
  onActivateSlide,
  children,
}: PresentationRootProps) {
  const { reflow, naturalHeight } = useReadingLayout(initialContent);
  let layoutType = initialContent?.layoutType;
  if (reflow && layoutType === "left") layoutType = "vertical";
  if (reflow && layoutType === "right") layoutType = "none";

  // Calculate format styles using extracted utility
  const styleByFormat = useMemo(
    () =>
      getSlideFormatStyles(
        initialContent?.formatCategory,
        initialContent?.width,
        initialContent?.aspectRatio,
      ),
    [
      initialContent?.formatCategory,
      initialContent?.aspectRatio,
      initialContent?.width,
    ],
  );

  // Calculate custom inline styles
  const customStyles = useMemo(
    () => getSlideCustomStyles(initialContent, isPresenting, styleByFormat),
    [initialContent, isPresenting, styleByFormat],
  );

  return (
    <div
      id={!isStatic ? `presentation-root-${initialContent?.id}` : undefined}
      className={cn(
        "group/overflow-border flex",
        "scrollbar-thin p-0 scrollbar-thumb-muted-foreground/20 scrollbar-track-transparent hover:scrollbar-thumb-muted-foreground/30",
        "relative",
        "bg-(--presentation-background)",
        "text-(--presentation-text)",
        "focus-within:ring-opacity-50 focus-within:ring-2 focus-within:ring-primary",
        naturalHeight ? "w-full" : getPresentingClasses(
          isPresenting,
          initialContent?.formatCategory,
          reflow ? { type: "fluid" } : initialContent?.aspectRatio,
        ),
        className,
        naturalHeight && "min-h-0 border-0",
        getLayoutClasses(layoutType),
      )}
      style={customStyles}
      data-is-presenting={readOnly && isPresenting ? "true" : "false"}
      data-reflow={reflow || undefined}
      data-slide-content="true"
      onClickCapture={() => {
        if (readOnly && !isPresenting && initialContent?.id)
          onActivateSlide?.(initialContent.id);
      }}
    >
      <PresentationRenderProvider
        layoutType={initialContent?.layoutType}
        isStatic={isStatic}
      >
        <FontLoader fontsToLoad={fontsToLoad} />
        {initialContent?.isImageSlide && initialContent.rootImage ? (
          readOnly ? (
            <ImageSlideStatic
              image={initialContent.rootImage}
              slideId={initialContent.id}
            />
          ) : (
            <ImageSlide
              image={initialContent.rootImage}
              slideId={initialContent.id}
            />
          )
        ) : (
          <ReflowContext.Provider value={reflow}>{children}</ReflowContext.Provider>
        )}
      </PresentationRenderProvider>
    </div>
  );
}
