"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { usePresentationState } from "@/states/presentation-state";

interface PresentModeProgressBarProps {
  slideIds: string[];
  onNavigate: (id: string) => void;
}

export function PresentModeProgressBar({
  slideIds,
  onNavigate,
}: PresentModeProgressBarProps) {
  const t = useTranslations("sharing");
  const currentSlideId = usePresentationState((s) => s.currentSlideId);

  if (slideIds.length === 0) return null;

  return (
    <div className="fixed right-1 bottom-0.5 left-1 z-1001 m-0!">
      <div className="flex h-1.5 w-full gap-1">
        {slideIds.map((slideId, index) => (
          <button
            type="button"
            key={slideId}
            className={cn(
              "h-full flex-1 rounded-full transition-all",
              slideId === currentSlideId
                ? "bg-primary shadow-xs"
                : "bg-white/20 hover:bg-white/40",
            )}
            aria-current={slideId === currentSlideId ? "page" : undefined}
            onClick={() => onNavigate(slideId)}
            aria-label={t("goToSlide", { number: index + 1 })}
          />
        ))}
      </div>
    </div>
  );
}
