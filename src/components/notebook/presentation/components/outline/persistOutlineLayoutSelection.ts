import { updatePresentation } from "@/lib/presentation/save-client";
import { buildPresentationCustomization } from "@/lib/presentation/customization";
import { usePresentationState } from "@/states/presentation-state";

const PERSIST_DELAY_MS = 500;


function buildCurrentLayoutSelectionPayload() {
  const state = usePresentationState.getState();

  if (!state.currentPresentationId) {
    return null;
  }

  return {
    id: state.currentPresentationId,
    outline: state.outline,
    customization: buildPresentationCustomization({
      customThemeData: state.customThemeData,
      themeDataByTheme: state.themeDataByTheme,
      generatedThemeData: state.generatedThemeData,
      theme: state.theme,
      pageStyle: state.pageStyle,
      presentationStyle: state.presentationStyle,
      generationAspectRatio: state.generationAspectRatio,
      textContent: state.textContent,
      tone: state.tone,
      audience: state.audience,
      scenario: state.scenario,
      pageBackground: state.pageBackground,
      selectedSlideTemplates: state.selectedSlideTemplates,
      outlineItemIds: state.outlineItemIds,
      outlineTemplateOverrides: state.outlineTemplateOverrides,
    }),
  };
}

export function persistOutlineLayoutSelection(): void {
  const payload = buildCurrentLayoutSelectionPayload();
  if (payload) void updatePresentation(payload, PERSIST_DELAY_MS);
}
