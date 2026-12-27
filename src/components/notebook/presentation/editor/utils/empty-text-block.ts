import { ElementApi, KEYS, TextApi, type TElement } from "platejs";

const textBlockTypes = new Set<string>([KEYS.p, ...KEYS.heading]);

// Inline nodes can render content (e.g. dates) even when their text is empty.
export function isEmptyTextBlock(node: unknown): node is TElement {
  return (
    ElementApi.isElement(node) &&
    textBlockTypes.has(node.type) &&
    !node.listStyleType &&
    !node.indent &&
    node.children.every((child) => TextApi.isText(child) && child.text === "")
  );
}
