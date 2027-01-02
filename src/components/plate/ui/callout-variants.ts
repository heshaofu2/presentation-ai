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

export function getCalloutBackgroundColor(
  variant: CalloutVariant,
  backgroundColor: unknown,
) {
  // The palette and variant control used to save the card color as a default.
  return typeof backgroundColor === "string" &&
    backgroundColor !== "hsl(var(--card))"
    ? backgroundColor
    : CALLOUT_VARIANTS[variant].backgroundColor;
}
