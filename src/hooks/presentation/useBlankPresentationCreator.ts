import { useLocale, useTranslations } from "next-intl";
import { generationLanguage } from "@/i18n/locale";
import { openSaveSession } from "@/lib/presentation/save-client";
import { createBlankPresentation } from "@/app/_actions/notebook/presentation/presentationActions";
import { usePresentationState } from "@/states/presentation-state";
import { useTheme } from "next-themes";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { toast } from "sonner";

export function useBlankPresentationCreator() {
  const t = useTranslations("editor");
  const locale = useLocale();
  const router = useRouter();
  const { resolvedTheme } = useTheme();
  const [isCreating, setIsCreating] = useState(false);
  const language = generationLanguage(locale);
  const { setCurrentPresentation, setTheme } = usePresentationState();

  const createBlank = useCallback(async () => {
    if (isCreating) return;

    setIsCreating(true);
    try {
      const theme = resolvedTheme === "dark" ? "ebony" : "mystique";

      const result = await createBlankPresentation(
        t("untitledPresentation"),
        theme,
        language,
      );

      if (result.success && result.presentation) {
        setTheme(theme);
        openSaveSession(result.presentation);
        setCurrentPresentation(
          result.presentation.id,
          result.presentation.title,
        );
        router.push(`/presentation/${result.presentation.id}`);
      } else {
        toast.error(t("failedToCreatePresentation"));
      }
    } catch (error) {
      console.error("Error creating blank presentation:", error);
      toast.error(t("failedToCreatePresentation"));
    } finally {
      setIsCreating(false);
    }
  }, [
    isCreating,
    language,
    resolvedTheme,
    router,
    setCurrentPresentation,
    setTheme,
    t,
  ]);

  return {
    createBlank,
    isCreating,
  };
}
