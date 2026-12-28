export const localeCookie = "slides-locale";
export type Locale = "zh-CN" | "en";

export function resolveLocale(saved: string | undefined, accept: string | null): Locale {
  if (saved === "zh-CN" || saved === "en") return saved;
  let preferred = "";
  let highest = 0;
  for (const range of accept?.split(",") ?? []) {
    const [tag, weight = "1"] = range.trim().split(/\s*;\s*q=/i);
    const quality = Number(weight);
    if (tag && tag !== "*" && quality > highest && quality <= 1) {
      preferred = tag;
      highest = quality;
    }
  }
  return /^zh(?:-|$)/i.test(preferred) ? "zh-CN" : "en";
}

export function generationLanguage(locale: string, selection?: string | null) {
  return selection || (locale === "zh-CN" ? "zh" : "en-US");
}

export function sampleLocale(language: string | null | undefined, locale: string): Locale {
  if (/^zh(?:-|$)/i.test(language ?? "")) return "zh-CN";
  if (/^en(?:-|$)/i.test(language ?? "")) return "en";
  return locale === "zh-CN" ? "zh-CN" : "en";
}
