export const CALLOUT_VARIANTS = {
  caution: {
    backgroundColor: "#FEF2F2",
    icon: "FiXCircle",
    textColor: "#991B1B",
    textClassName: "text-red-800",
  },
  info: {
    backgroundColor: "#DBEAFE",
    icon: "FiInfo",
    textColor: "#1E3A8A",
    textClassName: "text-blue-900",
  },
  note: {
    backgroundColor: "#F1F5F9",
    icon: "FiFileText",
    textColor: "#1E293B",
    textClassName: "text-slate-800",
  },
  question: {
    backgroundColor: "#EDE9FE",
    icon: "FiHelpCircle",
    textColor: "#4C1D95",
    textClassName: "text-violet-900",
  },
  success: {
    backgroundColor: "#F0FDF4",
    icon: "FiCheckCircle",
    textColor: "#065F46",
    textClassName: "text-emerald-800",
  },
  warning: {
    backgroundColor: "#FFF7ED",
    icon: "FiAlertTriangle",
    textColor: "#92400E",
    textClassName: "text-amber-800",
  },
} as const;

export type CalloutVariant = keyof typeof CALLOUT_VARIANTS;

const DEFAULT_CALLOUT_VARIANT = "note" satisfies CalloutVariant;

export function getCalloutVariant(value: unknown): CalloutVariant {
  return typeof value === "string" && value in CALLOUT_VARIANTS
    ? (value as CalloutVariant)
    : DEFAULT_CALLOUT_VARIANT;
}

export function getCalloutColors(
  variant: CalloutVariant,
  savedBackground: unknown,
) {
  const defaults = CALLOUT_VARIANTS[variant];
  // The palette and variant control used to save the card color as a default.
  const backgroundColor =
    typeof savedBackground === "string" && savedBackground !== "hsl(var(--card))"
      ? savedBackground
      : defaults.backgroundColor;
  // Preserve the previous theme foreground when these callouts use a custom fill.
  const useThemeText =
    (variant === "info" || variant === "note" || variant === "question") &&
    backgroundColor.toLowerCase() !== defaults.backgroundColor.toLowerCase();

  return {
    backgroundColor,
    textColor: useThemeText ? "hsl(var(--foreground))" : defaults.textColor,
    textClassName: useThemeText ? "text-foreground" : defaults.textClassName,
  };
}
