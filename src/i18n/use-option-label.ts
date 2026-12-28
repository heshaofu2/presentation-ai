import { useTranslations } from "next-intl";
import { useCallback } from "react";

// Built-in options also serve as identifiers for editor commands and AI requests.
// Translate only their display labels. Keep provider and model names intact.
export function useOptionLabel() {
  const t = useTranslations("options");
  return useCallback((label: string) => t.has(label) ? t(label) : label, [t]);
}
