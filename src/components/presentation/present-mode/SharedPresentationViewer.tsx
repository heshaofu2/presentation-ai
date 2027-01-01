"use client";

import { useTranslations } from "next-intl";
import { PlateController } from "platejs/react";
import { useEffect, useMemo, useState } from "react";

import TouchAwareDndProvider from "@/components/globals/TouchAwareDndProvider";
import { ThemeBackground } from "@/components/notebook/presentation/components/theme/ThemeBackground";
import { PresentationThemeProvider } from "@/components/presentation/providers/PresentationThemeProvider";
import { ThemeFontLoader } from "@/components/presentation/shared/ThemeFontLoader";
import { SlideItem } from "@/components/presentation/slides/SlideItem";
import { loadCustomFonts } from "@/lib/presentation/loadCustomFont";
import { isBuiltInPresentationTheme } from "@/lib/presentation/theme-resolution";
import { type SharedPresentation } from "@/server/share/presentation";
import {
  createPlaybackStore,
  PresentationStoreContext,
} from "@/states/presentation-state";
import { ReadingViewport } from "./ReadingViewport";

export function SharedPresentationViewer({
  presentation,
}: {
  presentation: SharedPresentation;
}) {
  const t = useTranslations("sharing");
  const { title, theme, themeData, pageBackground } = presentation;
  const [store] = useState(() =>
    createPlaybackStore({
      slides: presentation.slides,
      currentPresentationTitle: title,
      theme: themeData || isBuiltInPresentationTheme(theme) ? theme : "ebony",
      customThemeData: themeData,
      pageBackground,
    }),
  );
  const slides = store.getInitialState().slides;
  const slideIds = useMemo(() => slides.map((slide) => slide.id), [slides]);

  useEffect(() => {
    const fonts = themeData?.fonts;
    if (!fonts || (!fonts.headingUrl && !fonts.bodyUrl)) return;
    void loadCustomFonts({
      headingFont: fonts.heading,
      headingUrl: fonts.headingUrl,
      headingWeight: fonts.headingWeight,
      bodyFont: fonts.body,
      bodyUrl: fonts.bodyUrl,
      bodyWeight: fonts.bodyWeight,
    }).catch(console.error);
  }, [themeData]);

  return (
    <PresentationStoreContext.Provider value={store}>
      <PresentationThemeProvider>
        <ThemeBackground className="fixed inset-0 h-full w-full overflow-hidden">
          <TouchAwareDndProvider>
            <PlateController>
              <main
                aria-label={title}
                className="presentation-slides fixed inset-0 overflow-hidden"
              >
                {themeData && <ThemeFontLoader themeData={themeData} />}
                {slides.length === 0 && (
                  <p className="grid h-full place-items-center text-muted-foreground">
                    {t("thisPresentationHasNoSlides")}
                  </p>
                )}
                <ReadingViewport slideIds={slideIds} canExit={false}>
                  {slides.map((slide) => (
                    <SlideItem
                      key={slide.id}
                      slideId={slide.id}
                      slidesCount={slides.length}
                      isGeneratingPresentation={false}
                      isReadOnly
                    />
                  ))}
                </ReadingViewport>
              </main>
            </PlateController>
          </TouchAwareDndProvider>
        </ThemeBackground>
      </PresentationThemeProvider>
    </PresentationStoreContext.Provider>
  );
}
