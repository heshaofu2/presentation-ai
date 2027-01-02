"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import "./reading.css";

import { usePresentationNavigation } from "@/hooks/presentation/usePresentationNavigation";
import { usePresentModeOrientation } from "@/hooks/presentation/usePresentModeOrientation";
import { useIsMobile } from "@/hooks/use-mobile";
import { usePresentationRecordingState } from "@/states/presentation-recording-state";
import {
  usePresentationState,
  type ReadingMode,
} from "@/states/presentation-state";
import { SlideItem } from "../slides/SlideItem";
import { PresentModeHeader } from "./PresentModeHeader";
import { PresentModeProgressBar } from "./PresentModeProgressBar";
import { ReadingLayout } from "./reading-layout";
import { useReadingGestures } from "./useReadingGestures";
import { useReadingPosition } from "./useReadingPosition";

const preloadRadius = 2;
const preferenceKey = "presentation.readingMode";

export function ReadingViewport({
  slideIds,
  canExit = true,
  isGeneratingPresentation = false,
  isReadOnly = false,
}: {
  slideIds: string[];
  canExit?: boolean;
  isGeneratingPresentation?: boolean;
  isReadOnly?: boolean;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const isPresenting = usePresentationState((s) => s.isPresenting);
  const title = usePresentationState((s) => s.currentPresentationTitle);
  const showHeader = usePresentationState((s) => s.shouldShowExitHeader);
  const setShowHeader = usePresentationState((s) => s.setShouldShowExitHeader);
  const preference = usePresentationState((s) => s.readingMode);
  const setMode = usePresentationState((s) => s.setReadingMode);
  const recording = usePresentationRecordingState(
    (s) => canExit && s.wantsToRecord,
  );
  const mode = recording ? "paged" : preference;
  const continuous = isPresenting && mode === "continuous";
  const mobile = useIsMobile();
  const playback = isPresenting && !recording;
  const narrow = playback && mobile;
  const layout = useMemo(
    () => ({ narrow, continuous, playback }),
    [narrow, continuous, playback],
  );
  const { isPhoneViewport } = usePresentModeOrientation(isPresenting);
  const gestures = useReadingGestures(
    isPhoneViewport,
    continuous,
    slideIds.length,
  );
  const currentId = usePresentationState((s) =>
    isPresenting ? s.currentSlideId : null,
  );
  const index = Math.max(0, slideIds.indexOf(currentId ?? ""));
  const { navigate, nearby } = useReadingPosition(
    viewport,
    isPresenting ? mode : null,
    slideIds,
    { narrow, playback, pagedId: continuous ? null : currentId },
  );
  usePresentationNavigation(canExit, continuous);

  useLayoutEffect(() => {
    if (!isPresenting) return;
    try {
      setMode(
        localStorage.getItem(preferenceKey) === "continuous"
          ? "continuous"
          : "paged",
      );
    } catch {
      // Browsers may disable storage. Keep the in-memory preference.
    }
    return () => setShowHeader(false);
  }, [isPresenting, setMode, setShowHeader]);

  const changeMode = (value: ReadingMode) => {
    setMode(value);
    setShowHeader(false);
    try {
      localStorage.setItem(preferenceKey, value);
    } catch {
      // Reading remains available without storage.
    }
  };

  return (
    <ReadingLayout.Provider value={layout}>
      <div
        ref={viewport}
        tabIndex={continuous ? -1 : undefined}
        data-reading-mode={isPresenting ? mode : undefined}
        className={
          !isPresenting
            ? "space-y-8"
            : continuous
              ? "fixed inset-0 m-0! overflow-x-hidden overflow-y-auto overscroll-contain"
              : "fixed inset-0 m-0! overflow-clip"
        }
        {...(isPresenting && gestures)}
      >
        {slideIds.map((id, i) => {
          const nearCurrent = Math.abs(i - index) <= preloadRadius;
          if (playback && !continuous && !nearCurrent) return null;
          return (
            <div
              key={id}
              data-reading-slot={continuous ? id : undefined}
              className={`slide-wrapper slide-wrapper-${id} w-full`}
            >
              {(!continuous || nearCurrent || nearby.has(id)) && (
                <SlideItem
                  slideId={id}
                  slidesCount={slideIds.length}
                  isGeneratingPresentation={isGeneratingPresentation}
                  isReadOnly={isReadOnly}
                />
              )}
            </div>
          );
        })}
      </div>
      {isPresenting && (
        <>
          <PresentModeHeader
            presentationTitle={title}
            showHeader={showHeader}
            canExit={canExit}
            mode={mode}
            onModeChange={recording ? undefined : changeMode}
          />
          <PresentModeProgressBar slideIds={slideIds} onNavigate={navigate} />
        </>
      )}
    </ReadingLayout.Provider>
  );
}
