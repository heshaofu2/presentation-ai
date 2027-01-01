import { type CanvasNode } from "./canvas-scene";

const maxLabelChars = 1200;

// Consumers pass the canvas node so only the editor needs to know how its
// labels are stored. Reading a summary never loads the preview or attachments.
export function getCanvasSummary(canvas: CanvasNode): string {
  const elements = canvas.scene?.elements;
  if (!Array.isArray(elements)) return "";

  let text = "";
  for (const element of elements) {
    if (
      element?.type !== "text" ||
      element.isDeleted ||
      typeof element.text !== "string"
    )
      continue;
    const label = element.text.trim();
    if (!label) continue;
    text += (text ? " / " : "") + label;
    if (text.length > maxLabelChars) return text.slice(0, maxLabelChars) + "…";
  }
  return text;
}
