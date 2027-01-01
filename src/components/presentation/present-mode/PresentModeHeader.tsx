"use client";

import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { Button } from "@/components/ui/button";
import { usePresentationRecordingState } from "@/states/presentation-recording-state";
import { usePresentationState, type ReadingMode } from "@/states/presentation-state";

type ScreenOrientationController = ScreenOrientation & {
  unlock?: () => void;
};

function getScreenOrientationController(): ScreenOrientationController | null {
  if (typeof screen === "undefined" || !("orientation" in screen)) {
    return null;
  }

  return screen.orientation as ScreenOrientationController;
}

interface PresentModeHeaderProps {
  showHeader: boolean;
  mode: ReadingMode;
  onModeChange?: (value: ReadingMode) => void;
  canExit?: boolean;
  presentationTitle: string | null;
}

export function PresentModeHeader({
  showHeader,
  mode,
  onModeChange,
  canExit = true,
  presentationTitle,
}: PresentModeHeaderProps) {
  const t = useTranslations("sharing");
  const [mounted, setMounted] = useState(false);
  const [isExiting, setIsExiting] = useState(false);
  const isPresenting = usePresentationState((s) => s.isPresenting);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (isPresenting) {
      setIsExiting(false);
    }
  }, [isPresenting]);

  if (!mounted || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      inert={!showHeader}
      className={`fixed top-0 right-0 left-0 z-2147483647 transition-all duration-300 ${
        showHeader ? "translate-y-0" : "-translate-y-full"
      }`}
    >
      <div className="border-b border-white/10 bg-black/80 backdrop-blur-xs">
        <div className="container mx-auto px-2 py-2 sm:px-6 sm:py-4">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1 truncate text-sm font-semibold text-white sm:text-lg">
              {presentationTitle}
            </div>
            {onModeChange && (
              <div role="group" aria-label={t("readingMode")} className="flex shrink-0 rounded-lg bg-white/10 p-1">
                {(["paged", "continuous"] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={mode === value}
                    className="rounded-md px-2 py-2 text-sm text-white aria-pressed:bg-white aria-pressed:text-black"
                    onClick={() => onModeChange(value)}
                  >
                    {t(value)}
                  </button>
                ))}
              </div>
            )}
            {canExit && <Button
              variant="ghost"
              className="shrink-0 px-2 text-white hover:bg-white/20 sm:px-4"
              disabled={isExiting}
              onClick={async () => {
                setIsExiting(true);
                await new Promise((resolve) => setTimeout(resolve, 50));

                usePresentationState.getState().setIsPresenting(false);
                usePresentationState.getState().setIsPresentingLoading(false);
                usePresentationState.getState().resetPresentingScaleLocks();
                usePresentationRecordingState
                  .getState()
                  .setWantsToRecord(false);

                if (document.fullscreenElement) {
                  await document.exitFullscreen().catch(() => undefined);
                }

                const orientationController = getScreenOrientationController();
                if (typeof orientationController?.unlock === "function") {
                  orientationController.unlock();
                }
              }}
            >
              {isExiting ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" />
                  {t("exiting")}
                </>
              ) : (
                t("exitPresentation")
              )}
            </Button>}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
