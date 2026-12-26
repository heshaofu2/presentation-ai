"use client";

import { usePresentationNavigation } from "@/hooks/presentation/usePresentationNavigation";
import { usePresentModeOrientation } from "@/hooks/presentation/usePresentModeOrientation";
import { usePresentationState } from "@/states/presentation-state";
import { PresentModeHeader } from "./PresentModeHeader";
import { PresentModePhoneOverlay } from "./PresentModePhoneOverlay";
import { PresentModeProgressBar } from "./PresentModeProgressBar";

export function PresentModeControls({
  slideIds,
  canExit = true,
}: {
  slideIds: string[];
  canExit?: boolean;
}) {
  const isPresenting = usePresentationState((state) => state.isPresenting);
  const title = usePresentationState((state) => state.currentPresentationTitle);
  const showHeader = usePresentationState(
    (state) => state.shouldShowExitHeader,
  );
  usePresentationNavigation(canExit);
  const { isPhoneViewport } = usePresentModeOrientation(isPresenting);

  return (
    <>
      <PresentModeHeader
        presentationTitle={title}
        showHeader={isPresenting && showHeader}
        canExit={canExit}
      />
      {isPresenting && (
        <>
          <PresentModePhoneOverlay
            slideIds={slideIds}
            isPhoneViewport={isPhoneViewport}
            canExit={canExit}
          />
          <PresentModeProgressBar slideIds={slideIds} />
        </>
      )}
    </>
  );
}
