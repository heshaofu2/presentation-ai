// File: components/notebook/presentation/components/theme/create-theme/PreviewSection.tsx

"use client";

import { useTranslations } from "next-intl";
import { type RefObject } from "react";

import { type ThemeProperties } from "@/lib/presentation/themes";
import { cn } from "@/lib/utils";
import { type PlateSlide } from "../../../utils/parser";
import { ThemeBackground } from "../ThemeBackground";
import { type PreviewTab } from "./create-theme-types";
import { SlidePreview } from "./SlidePreview";

interface PreviewSectionProps {
  containerRef: RefObject<HTMLDivElement | null>;
  previewTab: PreviewTab;
  previewTabs?: PreviewTab[];
  previewThemeData: ThemeProperties;
  slidesToDisplay: PlateSlide[];
  onTabChange: (tab: PreviewTab) => void;
}

export function PreviewSection({
  containerRef,
  previewTab,
  previewTabs = ["test", "current"],
  previewThemeData,
  slidesToDisplay,
  onTabChange,
}: PreviewSectionProps) {
  const t = useTranslations("theme");
  return (
    <div
      ref={containerRef}
      className="flex min-w-0 flex-1 flex-col overflow-hidden bg-muted/30 lg:w-1/2"
    >
      {/* Preview Header */}
      {previewTabs.length > 1 && (
        <div className="flex w-full flex-wrap items-center justify-between gap-3 border-b border-border p-4">
          <div className="flex gap-2">
            {previewTabs.map((tab) => (
              <button
                key={tab}
                onClick={() => onTabChange(tab)}
                className={cn(
                  "rounded-t-lg px-3 py-1.5 text-sm font-medium transition-colors",
                  previewTab === tab
                    ? "bg-blue-600 text-white"
                    : "text-muted-foreground hover:text-foreground",
                )}
                type="button"
              >
                {tab === "test" ? t("testPage") : t("currentPage")}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Preview Content */}
      <ThemeBackground
        className="w-full"
        themeDataOverride={previewThemeData}
        suppressThemeUpdates={true}
        ignorePageBackgroundOverride={true}
      >
        <div className="flex h-[calc(100dvh-65px)] w-full justify-center overflow-x-clip overflow-y-auto px-4 py-6 pb-20">
          <div className="min-h-full w-full space-y-2">
            {slidesToDisplay.map((slide) => (
              <SlidePreview
                key={slide.id}
                slide={slide}
                containerRef={containerRef}
              />
            ))}
            {slidesToDisplay.length === 0 && (
              <div className="rounded-lg bg-background p-8 text-center shadow-lg">
                <p className="text-muted-foreground">
                  {previewTab === "current"
                    ? t("noSlidesAvailableCreateSomeSlidesFirst")
                    : t("noTestSlidesAvailable")}
                </p>
              </div>
            )}
          </div>
        </div>
      </ThemeBackground>
    </div>
  );
}
