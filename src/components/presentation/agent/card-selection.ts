import { BlockSelectionPlugin } from "@platejs/selection/react";
import { getCellIndices } from "@platejs/table";
import { TablePlugin } from "@platejs/table/react";
import {
  ElementApi,
  RangeApi,
  type Path,
  type TTableCellElement,
} from "platejs";
import { type PlateEditor } from "platejs/react";

import { type CardSelection } from "@/lib/presentation/copilot-contract";

export function readCardSelection(editor: PlateEditor): CardSelection | null {
  const blocks: Path[] = [];
  for (const id of editor.getOption(BlockSelectionPlugin, "selectedIds") ??
    []) {
    const entry = editor.api.node({ at: [], id: String(id) });
    if (entry) blocks.push(entry[1]);
  }
  const paths: Path[] = [];
  const cells: [number, number][] = [];
  const addCell = (cell: TTableCellElement) => {
    const { row, col } = getCellIndices(editor, cell);
    cells.push([row, col]);
  };
  for (const cell of editor.getOption(TablePlugin, "selectedCells") ?? []) {
    const path = editor.api.findPath(cell);
    if (path) {
      paths.push(path);
      addCell(cell);
    }
  }
  let selection: CardSelection;
  if (paths.length > 1) selection = { kind: "cells", paths, cells };
  else if (blocks.length) selection = { kind: "blocks", paths: blocks };
  else if (editor.selection) {
    const [start, end] = RangeApi.edges(editor.selection);
    const collapsed = RangeApi.isCollapsed(editor.selection);
    selection = {
      kind: collapsed ? "caret" : "text",
      paths: collapsed ? [start.path] : [start.path, end.path],
      offsets: [start.offset, end.offset],
      text: editor.api.string(editor.selection),
    };
  } else if (paths.length) selection = { kind: "cells", paths, cells };
  else return null;
  const first = selection.paths[0]!;
  const ancestors: string[] = [];
  for (let depth = 1; depth <= first.length; depth++) {
    const node = editor.api.node(first.slice(0, depth))?.[0];
    if (!node) return null;
    if (!ElementApi.isElement(node)) break;
    ancestors.push(node.type);
    if ((node.type === "td" || node.type === "th") && !selection.cells) {
      cells.length = 0;
      addCell(node as TTableCellElement);
      selection.cells = cells;
    }
  }
  return { ...selection, ancestors };
}
