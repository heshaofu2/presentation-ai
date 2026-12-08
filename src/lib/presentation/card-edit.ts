import { nanoid } from "nanoid";
import { KEYS, NodeApi, TextApi, type Descendant } from "platejs";

import {
  BOX_GROUP,
  BOX_ITEM,
} from "@/components/notebook/presentation/editor/lib";
import { type PlateNode } from "@/components/notebook/presentation/utils/parser";

import { type CardLayout } from "./card-edit-contract";

const bodyTypes = new Set<string>([
  KEYS.p,
  KEYS.h2,
  KEYS.h3,
  KEYS.h4,
  KEYS.blockquote,
]);

function visitText(
  nodes: PlateNode[],
  transform: (text: string) => string,
): PlateNode[] {
  function visit(node: Descendant): Descendant {
    if (TextApi.isText(node)) {
      if (
        !node.text.trim() ||
        node[KEYS.code] ||
        /^https?:\/\/\S+$/u.test(node.text.trim())
      ) {
        return node;
      }
      return { ...node, text: transform(node.text) };
    }

    if (node.type === KEYS.codeBlock || node.type === KEYS.codeLine) {
      return node;
    }
    return { ...node, children: node.children.map(visit) };
  }

  return nodes.map((node) => visit(node) as PlateNode);
}

export function getCardText(content: PlateNode[]) {
  const text: string[] = [];
  visitText(content, (value) => {
    text.push(value);
    return value;
  });
  return text;
}

export function rewriteCardText(content: PlateNode[], text: string[]) {
  let index = 0;
  const updates = visitText(content, (original) => {
    const replacement = text[index++]?.trim();
    if (!replacement || /[\r\n]/u.test(replacement)) {
      throw new Error("AI returned an invalid edit. Try again.");
    }
    const leading = original.match(/^\s*/u)?.[0] ?? "";
    const trailing = original.match(/\s*$/u)?.[0] ?? "";
    return leading + replacement + trailing;
  });

  if (index !== text.length) {
    throw new Error("AI returned an incomplete edit. Try again.");
  }
  return updates;
}

function isBody(node: PlateNode) {
  return bodyTypes.has(node.type) && Boolean(NodeApi.string(node).trim());
}

export function describeCardLayout(content: PlateNode[]) {
  return content
    .filter((node) => isBody(node) || node.type === BOX_GROUP)
    .map((node) => ({
      text: NodeApi.string(node),
      ...(node.type === BOX_GROUP
        ? {
            orientation: node.orientation ?? "horizontal",
            boxType: node.boxType ?? "outline",
          }
        : {}),
    }));
}

export function reflowCard(content: PlateNode[], layout: CardLayout) {
  const result: PlateNode[] = [];
  let run: PlateNode[] = [];

  function flush() {
    if (!run.length) return;
    result.push({
      type: BOX_GROUP,
      id: nanoid(),
      ...layout,
      children: run.map((node) => ({
        type: BOX_ITEM,
        id: nanoid(),
        children: [node],
      })),
    });
    run = [];
  }

  for (const node of content) {
    if (isBody(node)) {
      run.push(node);
      continue;
    }
    flush();
    result.push(node.type === BOX_GROUP ? { ...node, ...layout } : node);
  }
  flush();
  return result;
}
