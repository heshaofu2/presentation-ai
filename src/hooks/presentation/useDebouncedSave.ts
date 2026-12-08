import { updatePresentation } from "@/lib/presentation/save-client";
import { buildPresentationCustomization } from "@/lib/presentation/customization";
import { getPersistablePresentationTheme } from "@/lib/presentation/theme-resolution";
import { usePresentationState } from "@/states/presentation-state";
import { useCallback } from "react";

export function saveCurrentSlides(delay: number) {
  const {
    slides,
    currentPresentationId,
    currentPresentationTitle,
    outline,
    imageSource,
    presentationStyle,
    language,
    pageBackground,
    thumbnailUrl,
    customThemeData,
    theme,
    themeDataByTheme,
    generatedThemeData,
    pageStyle,
    generationAspectRatio,
    textContent,
    tone,
    audience,
    scenario,
  } = usePresentationState.getState();

  if (
    !currentPresentationId ||
    !slides.length ||
    usePresentationState.getState().isReadOnly
  )
    return;
  return updatePresentation(
    {
      id: currentPresentationId,
      content: {
        slides,
      },
      title: currentPresentationTitle ?? "",
      theme: getPersistablePresentationTheme({
        fallbackTheme: "mystique",
        theme,
      }),
      outline,
      language,
      imageSource,
      presentationStyle,
      thumbnailUrl,
      customization: buildPresentationCustomization({
        customThemeData,
        themeDataByTheme,
        generatedThemeData,
        theme,
        pageStyle,
        presentationStyle: presentationStyle ?? "",
        generationAspectRatio,
        textContent,
        tone,
        audience,
        scenario,
        pageBackground,
      }),
    },
    delay,
  );
}

export function useDebouncedSave({ delay = 1000 } = {}) {
  const save = useCallback(
    (_options?: { includeMetadata?: boolean }) => {
      void saveCurrentSlides(delay);
    },
    [delay],
  );
  const saveImmediately = useCallback(
    (_options?: { includeMetadata?: boolean }) => saveCurrentSlides(0),
    [],
  );
  return { save, saveImmediately };
}
