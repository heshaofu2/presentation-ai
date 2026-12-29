import { nanoid } from "nanoid";
import { type Descendant, type TElement, TextApi } from "platejs";

import {
  areChartTypesCompatible,
  PARENT_CHILD_RELATIONSHIP,
} from "@/components/notebook/presentation/editor/lib";
import { slideSignature } from "@/components/notebook/presentation/editor/utils/slideSignature";
import {
  type PlateNode,
  type PlateSlide,
} from "@/components/notebook/presentation/utils/parser";
import { serializeSlideToXml } from "@/components/notebook/presentation/utils/slide-serializer";
import {
  type CardOperation,
  type CardSelection,
  type ChatMessage,
} from "./copilot-contract";
import { withoutSlideComments } from "./component-comments";
import { widthsAfterColumnDelete } from "./table-column-widths";

export class CardEditError extends Error {
  constructor(
    readonly key:
      | "copilotStale"
      | "copilotMerged"
      | "copilotInvalid"
      | "thisCardIsNoLongerAvailable",
  ) {
    super(key);
  }
}

export function prepareTurn(
  state: {
    slides: PlateSlide[];
    currentPresentationId: string | null;
    currentPresentationTitle: string | null;
    theme?: string;
    language?: string;
    audience?: string | null;
  },
  card: PlateSlide,
  selection: CardSelection | null,
  history: ChatMessage[],
  prompt: string,
  original?: PlateSlide,
) {
  const page = state.slides.findIndex((s) => s.id === card.id) + 1;
  if (!page || !state.currentPresentationId)
    throw new CardEditError("thisCardIsNoLongerAvailable");
  return {
    operation: "conversation" as const,
    presentationId: state.currentPresentationId,
    title: state.currentPresentationTitle,
    theme: state.theme,
    language: state.language,
    audience: state.audience,
    page,
    pages: state.slides.map((slide) => ({
      id: slide.id,
      content: slide.id === card.id ? "" : serializeSlideToXml(slide),
    })),
    card: withoutSlideComments(card),
    selection,
    history,
    prompt,
    original: original && withoutSlideComments(original),
  };
}

function check(valid: unknown): asserts valid {
  if (!valid) throw new CardEditError("copilotInvalid");
}

function element(type: string, children: Descendant[]): TElement {
  return { type, id: nanoid(), children };
}
const paragraph = (text: string) => element("p", [{ text }]);
const cell = (value: string, header: boolean) =>
  element(header ? "th" : "td", [paragraph(value)]);
const row = (values: string[], header: boolean) =>
  element(
    "tr",
    values.map((value) => cell(value, header)),
  );

function createBlock(
  block: Extract<CardOperation, { block: unknown }>["block"],
): PlateNode {
  if ("text" in block) return element(block.type, [{ text: block.text }]);
  if ("rows" in block) {
    check(
      block.rows.every((values) => values.length === block.rows[0]?.length),
    );
    return element(
      "table",
      block.rows.map((values, i) => row(values, i === 0)),
    );
  }
  const child = PARENT_CHILD_RELATIONSHIP[block.type].child;
  const group = element(
    block.type,
    block.items.map((value) => element(child, [paragraph(value)])),
  );
  if (block.type === "boxes")
    return {
      ...group,
      boxType: "outline",
      orientation: block.orientation ?? "horizontal",
    };
  return group;
}

function editTable(
  table: TElement,
  edit: Extract<CardOperation, { path: number[]; index: number }>,
) {
  const rows = table.children as TElement[];
  const width = rows[0]?.children?.length;
  check(table.type === "table" && width);
  if (
    !rows.every(
      (r) =>
        r.type === "tr" &&
        r.children.length === width &&
        r.children.every(
          (c) =>
            !TextApi.isText(c) &&
            Number(c.colSpan ?? 1) === 1 &&
            Number(c.rowSpan ?? 1) === 1,
        ),
    )
  ) {
    throw new CardEditError("copilotMerged");
  }
  const { index } = edit;
  switch (edit.op) {
    case "insertRow":
      check(index <= rows.length && edit.values.length === width);
      rows.splice(index, 0, row(edit.values, false));
      break;
    case "deleteRow":
      check(index < rows.length && rows.length > 1);
      rows.splice(index, 1);
      break;
    case "insertColumn":
      check(index <= width && edit.values.length === rows.length);
      rows.forEach((r, i) =>
        r.children.splice(
          index,
          0,
          cell(
            edit.values[i]!,
            r.children.every((c) => c.type === "th"),
          ),
        ),
      );
      if (Array.isArray(table.colSizes))
        table.colSizes.splice(
          index,
          0,
          table.colSizes[index] ?? table.colSizes[0] ?? 160,
        );
      break;
    case "deleteColumn":
      check(index < width && width > 1);
      for (const r of rows) r.children.splice(index, 1);
      if (Array.isArray(table.colSizes)) {
        table.colSizes = widthsAfterColumnDelete(table.colSizes, index);
      }
      break;
  }
}

export function applyOperations(base: PlateSlide, operations: CardOperation[]) {
  const draft = structuredClone(base);
  const blocks = draft.content;
  for (const edit of operations) {
    if (edit.op === "layout") {
      const { op: _, ...layout } = edit;
      Object.assign(draft, layout);
    } else if ("path" in edit) {
      let nodes: Descendant[] = blocks;
      let target: Descendant | undefined;
      for (const i of edit.path) {
        target = nodes[i];
        check(target);
        nodes = TextApi.isText(target) ? [] : target.children;
      }
      check(target);
      if (edit.op === "text") {
        check(TextApi.isText(target));
        target.text = edit.value;
      } else {
        check(!TextApi.isText(target));
        if (edit.op === "chart") {
          check(areChartTypesCompatible(target.type, edit.type));
          target.type = edit.type;
          target.paletteDropMutable = false;
        } else if (edit.op === "background") {
          check(target.type === "td" || target.type === "th");
          target.background = edit.color;
        } else editTable(target, edit);
      }
    } else {
      check(
        edit.op === "insert"
          ? edit.index <= blocks.length
          : edit.index < blocks.length,
      );
      if (edit.op === "delete") {
        check(blocks.length > 1);
        blocks.splice(edit.index, 1);
      } else if (edit.op === "move") {
        check(edit.to < blocks.length);
        blocks.splice(edit.to, 0, blocks.splice(edit.index, 1)[0]!);
      } else
        blocks.splice(
          edit.index,
          edit.op === "insert" ? 0 : 1,
          createBlock(edit.block),
        );
    }
  }
  return draft;
}

export function commitDraft(
  slides: PlateSlide[],
  original: PlateSlide,
  draft: PlateSlide,
) {
  const current = slides.find((s) => s.id === original.id);
  if (
    original.id !== draft.id ||
    slideSignature(current) !== slideSignature(original)
  ) {
    throw new CardEditError("copilotStale");
  }
  return slides.map((s) => (s.id === draft.id ? draft : s));
}
