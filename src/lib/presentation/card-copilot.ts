import { nanoid } from "nanoid";
import { type Descendant, type TElement, TextApi } from "platejs";

import { areChartTypesCompatible } from "@/components/notebook/presentation/editor/lib";
import { type PlateSlide } from "@/components/notebook/presentation/utils/parser";
import { type CardOperation } from "./copilot-contract";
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
      check(edit.index < blocks.length);
      if (edit.op === "delete") {
        check(blocks.length > 1);
        blocks.splice(edit.index, 1);
      } else {
        check(edit.to < blocks.length);
        blocks.splice(edit.to, 0, blocks.splice(edit.index, 1)[0]!);
      }
    }
  }
  return draft;
}
