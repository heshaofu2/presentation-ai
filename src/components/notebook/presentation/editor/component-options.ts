// Options shared by the interactive editor and its strict XML representation.
export const directions = ["vertical", "horizontal"] as const;
export const sides = ["single", "double"] as const;
export const alignments = ["left", "center", "right"] as const;
export const iconDirections = ["side", "top"] as const;
export const stepVariants = ["arrow", "box"] as const;
export const calloutVariants = [
  "note",
  "info",
  "warning",
  "caution",
  "success",
  "question",
] as const;
export const pageLayouts = ["left", "right", "vertical"] as const;
