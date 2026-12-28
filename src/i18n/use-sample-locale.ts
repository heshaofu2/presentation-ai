import { useLocale } from "next-intl";
import { usePresentationState } from "@/states/presentation-state";
import { sampleLocale } from "./locale";

export function useSampleLocale() {
  const language = usePresentationState((state) => state.language);
  return sampleLocale(language, useLocale());
}
