export function widthsAfterColumnDelete(
  widths: number[],
  start: number,
  count = 1,
) {
  const remaining = [...widths];
  remaining.splice(start, count);
  // Zero denotes an auto-sized column, not a measured pixel width.
  if (!remaining.length || widths.some((w) => !Number.isFinite(w) || w <= 0)) {
    return remaining;
  }

  const total = widths.reduce((sum, w) => sum + w, 0);
  const subtotal = remaining.reduce((sum, w) => sum + w, 0);
  return remaining.map((w) => (w * total) / subtotal);
}
