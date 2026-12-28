import { useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { createFontPair } from "@/app/_actions/presentation/font-pair-actions";

interface FontPairData {
  heading: string;
  body: string;
  headingUrl?: string;
  bodyUrl?: string;
}

export function useSaveFontPair(onSuccess?: () => void) {
  const t = useTranslations("theme");
  const [isSaving, setIsSaving] = useState(false);
  const queryClient = useQueryClient();

  const saveFontPair = async (data: FontPairData) => {
    const { heading, body, headingUrl, bodyUrl } = data;

    if (!heading || !body) {
      toast.error(t("choosePair"));
      return false;
    }

    setIsSaving(true);
    try {
      const result = await createFontPair({
        heading,
        headingUrl,
        body,
        bodyUrl,
      });

      if (result.success) {
        toast.success(t("pairSaved"));
        await queryClient.invalidateQueries({ queryKey: ["userFontPairs"] });
        onSuccess?.();
        return true;
      } else {
        toast.error(result.message || t("pairFailed"));
        return false;
      }
    } catch (error) {
      console.error("Error saving font pair:", error);
      toast.error(t("pairFailed"));
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  return { isSaving, saveFontPair };
}
