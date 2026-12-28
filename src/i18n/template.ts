import { type Locale } from "./locale";
import translations from "./messages/template-zh-CN.json";

const labels: Record<string, string> = translations;
const fields = new Set(["text", "label", "name", "parent", "category", "author", "source", "target", "centerText", "date", "x", "y"]);

// Only visit a fresh copy of a built-in template, never existing slide content.
export function localizeTemplate<T>(template: T, locale: Locale): T {
  const copy = structuredClone(template);
  if (locale !== "zh-CN") return copy;
  function visit(value: unknown) {
    if (!value || typeof value !== "object") return;
    for (const [key, item] of Object.entries(value)) {
      if (typeof item !== "string") {
        visit(item);
      } else if (fields.has(key)) {
        const [, label, number] = /^(.+?) (\d+)$/.exec(item) ?? [];
        const translated = labels[item] ?? (label && labels[label] && `${labels[label]} ${number}`);
        if (typeof translated === "string") Object.assign(value, { [key]: translated });
      }
    }
  }
  visit(copy);
  return copy;
}
