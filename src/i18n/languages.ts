import { useLocale } from "next-intl";

export const LANGUAGE_OPTIONS = ["en-US", "pt", "es", "fr", "de", "it", "ja", "ko", "zh", "ru", "hi", "ar"];

export function useLanguageLabel() {
  const names = new Intl.DisplayNames(useLocale(), { type: "language" });
  return (code: string) => names.of(code === "en-US" ? "en" : code) ?? code;
}
