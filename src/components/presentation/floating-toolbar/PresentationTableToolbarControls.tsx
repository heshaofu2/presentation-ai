"use client";

import { useTranslations } from "next-intl";
import { BlockSelectionPlugin } from "@platejs/selection/react";
import {
  getCellIndices,
  getCellTypes,
  getColSpan,
  getSelectedCellsBoundingBox,
  getTableAbove,
  getTableColumnCount,
  getTableMergedColumnCount,
} from "@platejs/table";
import {
  TablePlugin,
  useTableBordersDropdownMenuContentState,
  useTableMergeState,
} from "@platejs/table/react";
import type * as DropdownMenuPrimitive from "@radix-ui/react-dropdown-menu";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CombineIcon,
  EraserIcon,
  Grid2X2Icon,
  PaintBucketIcon,
  SquareSplitHorizontalIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import {
  ElementApi,
  KEYS,
  type NodeEntry,
  type Path,
  type TElement,
  type TTableCellElement,
  type TTableElement,
} from "platejs";
import {
  useEditorPlugin,
  useEditorRef,
  useEditorSelector,
  usePluginOption,
} from "platejs/react";
import * as React from "react";

import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuPortal,
  DropdownMenuTrigger,
} from "@/components/plate/ui/dropdown-menu";
import {
  BorderAllIcon,
  BorderBottomIcon,
  BorderLeftIcon,
  BorderNoneIcon,
  BorderRightIcon,
  BorderTopIcon,
} from "@/components/plate/ui/table-icons";
import { ToolbarButton, ToolbarGroup } from "@/components/plate/ui/toolbar";
import ColorPicker from "@/components/ui/color-picker";
import { widthsAfterColumnDelete } from "@/lib/presentation/table-column-widths";
import { cn } from "@/lib/utils";
import { FLOATING_TOOLBAR_IGNORE_CLASS } from "./toolbar-interaction";

type TableBlockEntry = NodeEntry<TElement>;
type TableSelectionScope = "table" | "row" | "cell";

const DEFAULT_TABLE_PICKER_COLOR = "#3b82f6";

function isTableElement(element: TElement | undefined) {
  return element?.type === KEYS.table;
}

function isRowElement(element: TElement | undefined) {
  return element?.type === KEYS.tr;
}

function getElementBackground(element: TElement | undefined) {
  const background = element?.background;
  return typeof background === "string"
    ? background
    : DEFAULT_TABLE_PICKER_COLOR;
}

export function PresentationTableToolbarControls() {
  const t = useTranslations("editor");
  const { editor, tf } = useEditorPlugin(TablePlugin);
  const isSelectionInTable = useEditorSelector(
    (currentEditor) => currentEditor.api.some({ match: { type: KEYS.table } }),
    [],
  );
  const isAcrossColumns = useEditorSelector((currentEditor) => {
    const cell = currentEditor.api.above({
      match: { type: getCellTypes(currentEditor) },
    })?.[0];
    return ElementApi.isElement(cell) && getColSpan(cell) > 1;
  }, []);
  const selectedIds = usePluginOption(BlockSelectionPlugin, "selectedIds");
  const selectedCells = usePluginOption(TablePlugin, "selectedCells");
  const { canMerge, canSplit } = useTableMergeState();

  const selectedBlockEntry = React.useMemo<TableBlockEntry | undefined>(() => {
    for (const blockId of selectedIds ?? []) {
      const entry = editor.api.node({
        at: [],
        id: String(blockId),
      }) as TableBlockEntry | undefined;
      const [element] = entry ?? [];

      if (isTableElement(element) || isRowElement(element)) return entry;
    }

    return undefined;
  }, [editor, selectedIds]);

  const selectedTableEntry = isTableElement(selectedBlockEntry?.[0])
    ? selectedBlockEntry
    : getTableAbove(editor, selectedBlockEntry ? { at: selectedBlockEntry[1] } : undefined);

  const hasSelectedCells = (selectedCells?.length ?? 0) > 0;
  const bounds = selectedCells?.length
    ? getSelectedCellsBoundingBox(editor, selectedCells)
    : undefined;
  const table = selectedTableEntry?.[0];
  const fullRows =
    bounds &&
    table &&
    bounds.minCol === 0 &&
    bounds.maxCol === getTableColumnCount(table) - 1;
  const fullColumns =
    bounds &&
    table &&
    bounds.minRow === 0 &&
    bounds.maxRow === table.children.length - 1;
  const wholeTable = fullRows && fullColumns;
  const blockScope = isTableElement(selectedBlockEntry?.[0]) || wholeTable
    ? "table"
    : isRowElement(selectedBlockEntry?.[0])
      ? "row"
      : undefined;
  const scope: TableSelectionScope =
    blockScope ?? (hasSelectedCells || isSelectionInTable ? "cell" : "table");
  const tableSelected = Boolean(selectedTableEntry) || isSelectionInTable;
  const cellToolbarActive = scope === "cell";
  const rowToolbarActive = scope === "row";
  const tableToolbarActive = scope === "table";
  const selectedRowEntry = rowToolbarActive ? selectedBlockEntry : undefined;

  const colorTooltip =
    scope === "table"
      ? t("tableBackground")
      : scope === "row"
        ? t("rowBackground")
        : t("cellBackground");
  const pickerColor = getElementBackground(
    scope === "row"
      ? selectedRowEntry?.[0]
      : scope === "table"
        ? selectedTableEntry?.[0]
        : selectedCells?.[0],
  );

  const getFirstCellPath = React.useCallback(
    (tableEntry: TableBlockEntry | undefined): Path | undefined => {
      const [tableElement, tablePath] = tableEntry ?? [];
      if (!tableElement || !tablePath) return undefined;

      for (
        let rowIndex = 0;
        rowIndex < tableElement.children.length;
        rowIndex += 1
      ) {
        const row = tableElement.children[rowIndex];
        if (!ElementApi.isElement(row)) continue;

        for (
          let cellIndex = 0;
          cellIndex < row.children.length;
          cellIndex += 1
        ) {
          const cell = row.children[cellIndex];
          if (ElementApi.isElement(cell)) {
            return [...tablePath, rowIndex, cellIndex];
          }
        }
      }

      return undefined;
    },
    [],
  );

  const getLastCellPath = React.useCallback(
    (tableEntry: TableBlockEntry | undefined): Path | undefined => {
      const [tableElement, tablePath] = tableEntry ?? [];
      if (!tableElement || !tablePath) return undefined;

      for (
        let rowIndex = tableElement.children.length - 1;
        rowIndex >= 0;
        rowIndex -= 1
      ) {
        const row = tableElement.children[rowIndex];
        if (!ElementApi.isElement(row)) continue;

        for (
          let cellIndex = row.children.length - 1;
          cellIndex >= 0;
          cellIndex -= 1
        ) {
          const cell = row.children[cellIndex];
          if (ElementApi.isElement(cell)) {
            return [...tablePath, rowIndex, cellIndex];
          }
        }
      }

      return undefined;
    },
    [],
  );

  const getTargetCellPath = React.useCallback((): Path | undefined => {
    const selectedCell = selectedCells?.[0];

    if (selectedCell) {
      const selectedCellPath = editor.api.findPath(selectedCell);
      if (selectedCellPath) return selectedCellPath;
    }

    const currentCellEntry = editor.api.above({
      match: { type: getCellTypes(editor) },
    }) as NodeEntry<TElement> | undefined;

    return currentCellEntry?.[1] ?? getFirstCellPath(selectedTableEntry);
  }, [editor, getFirstCellPath, selectedCells, selectedTableEntry]);

  const selectTargetCell = React.useCallback(() => {
    const targetCellPath = getTargetCellPath();
    if (!targetCellPath) return false;

    editor.tf.select(targetCellPath);
    return true;
  }, [editor, getTargetCellPath]);

  const updateCellsInEntry = React.useCallback(
    (entry: TableBlockEntry | undefined, color: string | null) => {
      const [element, path] = entry ?? [];
      if (!element || !path) return;

      if (isTableElement(element)) {
        element.children.forEach((row, rowIndex) => {
          if (!ElementApi.isElement(row)) return;

          row.children.forEach((cell, cellIndex) => {
            if (!ElementApi.isElement(cell)) return;

            editor.tf.setNodes(
              { background: color },
              { at: [...path, rowIndex, cellIndex] },
            );
          });
        });
        return;
      }

      if (isRowElement(element)) {
        element.children.forEach((cell, cellIndex) => {
          if (!ElementApi.isElement(cell)) return;

          editor.tf.setNodes(
            { background: color },
            { at: [...path, cellIndex] },
          );
        });
      }
    },
    [editor],
  );

  const updateBackground = React.useCallback(
    (color: string | null) => {
      if (scope === "table") {
        updateCellsInEntry(selectedTableEntry, color);
        editor.tf.focus();
        return;
      }

      if (scope === "row") {
        updateCellsInEntry(selectedRowEntry, color);
        editor.tf.focus();
        return;
      }

      if (selectedCells && selectedCells.length > 0) {
        selectedCells.forEach((cell) => {
          if (!ElementApi.isElement(cell)) return;

          const cellPath = editor.api.findPath(cell);
          if (cellPath) {
            editor.tf.setNodes({ background: color }, { at: cellPath });
          }
        });
        editor.tf.focus();
        return;
      }

      const targetCellPath = getTargetCellPath();
      if (!targetCellPath) return;

      editor.tf.setNodes({ background: color }, { at: targetCellPath });
      editor.tf.focus();
    },
    [
      editor,
      getTargetCellPath,
      scope,
      selectedCells,
      selectedRowEntry,
      selectedTableEntry,
      updateCellsInEntry,
    ],
  );

  const getRowPath = React.useCallback(
    (before?: boolean): Path | undefined => {
      if (selectedRowEntry) return selectedRowEntry[1];
      if (fullRows && bounds && selectedTableEntry) {
        return [...selectedTableEntry[1], before ? bounds.minRow : bounds.maxRow];
      }

      const currentRowEntry = editor.api.above({
        match: { type: KEYS.tr },
      }) as TableBlockEntry | undefined;

      if (currentRowEntry) return currentRowEntry[1];

      const [tableElement, tablePath] = selectedTableEntry ?? [];
      if (!tableElement || !tablePath) return undefined;

      const rowIndex = before ? 0 : tableElement.children.length - 1;
      return [...tablePath, rowIndex];
    },
    [bounds, editor, fullRows, selectedRowEntry, selectedTableEntry],
  );

  const insertRow = React.useCallback(
    (before?: boolean) => {
      const rowPath = getRowPath(before);

      if (rowPath) {
        tf.insert.tableRow({ before, fromRow: rowPath, select: true });
      } else {
        tf.insert.tableRow({ before, select: true });
      }

      editor.tf.focus();
    },
    [editor, getRowPath, tf],
  );

  const insertColumn = React.useCallback(
    (before?: boolean) => {
      let targetCellPath: Path | undefined;
      if (scope === "table") {
        targetCellPath = before
          ? getFirstCellPath(selectedTableEntry)
          : getLastCellPath(selectedTableEntry);
      } else if (!before && fullColumns && bounds) {
        const right = selectedCells?.find(
          (cell) =>
            getCellIndices(editor, cell).col + getColSpan(cell) - 1 === bounds.maxCol,
        );
        if (right) targetCellPath = editor.api.findPath(right);
      } else {
        targetCellPath = getTargetCellPath();
      }

      if (targetCellPath) {
        tf.insert.tableColumn({
          before,
          fromCell: targetCellPath,
          select: true,
        });
      } else {
        tf.insert.tableColumn({ before, select: true });
      }

      editor.tf.focus();
    },
    [
      editor,
      getFirstCellPath,
      getLastCellPath,
      getTargetCellPath,
      bounds,
      fullColumns,
      selectedCells,
      scope,
      selectedTableEntry,
      tf,
    ],
  );

  const runCellScopedAction = React.useCallback(
    (action: () => void) => {
      if (!hasSelectedCells && !selectTargetCell()) return;

      action();
      editor.tf.focus();
    },
    [editor, hasSelectedCells, selectTargetCell],
  );

  const removeRows = () => {
    if (!fullRows || !bounds || !selectedTableEntry) {
      runCellScopedAction(() => tf.remove.tableRow());
      return;
    }

    // Counting row spans again can delete a row beyond the expanded grid.
    editor.tf.withoutNormalizing(() => {
      for (let row = bounds.maxRow; row >= bounds.minRow; row--) {
        editor.tf.removeNodes({ at: [...selectedTableEntry[1], row] });
      }
    });
    editor.tf.focus();
  };

  const removeColumn = () => {
    // Plate treats expanded ranges as grid deletions and skips column widths.
    const multiColumn = bounds && bounds.minCol !== bounds.maxCol;
    if (!multiColumn) {
      const path = getTargetCellPath();
      if (!path) return;
      editor.tf.select(path, { edge: "start" });
    }
    const entry = editor.api.above<TTableElement>({
      match: { type: KEYS.table },
    });
    if (!entry) return;
    const [table, path] = entry;
    const cell =
      selectedCells?.[0] ??
      editor.api.above<TTableCellElement>({
        match: { type: getCellTypes(editor) },
      })?.[0];
    if (!cell) return;
    const start = bounds?.minCol ?? getCellIndices(editor, cell).col;
    let widths = table.colSizes;
    // Newly inserted columns use zero until resized. Measure an unmerged row
    // before deletion so the browser's share of the width isn't lost.
    if (widths?.includes(0)) {
      for (const row of table.children) {
        if (!ElementApi.isElement(row) || row.children.length !== widths.length) {
          continue;
        }
        widths = row.children.map((c) => {
          const node = editor.api.toDOMNode(c);
          return node ? Number.parseFloat(getComputedStyle(node).width) : 0;
        });
        break;
      }
    }
    editor.tf.withoutNormalizing(() => {
      if (fullColumns && multiColumn && selectedCells) {
        // A row-spanning last cell can leave the range endpoint above the last row.
        const cells = new Set(selectedCells);
        editor.tf.removeNodes({
          at: path,
          match: (node) =>
            ElementApi.isElement<TTableCellElement>(node) && cells.has(node),
        });
      } else {
        tf.remove.tableColumn();
      }
      if (!widths?.length) return;
      const updated = editor.api.node(path)?.[0];
      if (!ElementApi.isElement(updated) || updated.type !== KEYS.table) return;
      // Plate can ignore partial selections or remove multiple columns at once.
      const count =
        getTableMergedColumnCount(table) - getTableMergedColumnCount(updated);
      if (count <= 0 || count >= widths.length) return;
      const colSizes = widthsAfterColumnDelete(widths, start, count);
      editor.tf.setNodes({ colSizes }, { at: path });
    });
    editor.tf.focus();
  };

  const removeSelectedTable = React.useCallback(() => {
    if (selectedTableEntry) {
      editor.tf.removeNodes({ at: selectedTableEntry[1] });
    } else {
      tf.remove.table();
    }

    editor.tf.focus();
  }, [editor, selectedTableEntry, tf]);

  return (
    <>
      <ToolbarGroup>
        <ColorPicker value={pickerColor} onChange={updateBackground}>
          <ToolbarButton
            aria-label={colorTooltip}
            disabled={!tableSelected}
            size="sm"
            tooltip={colorTooltip}
          >
            <PaintBucketIcon className="h-4 w-4" />
          </ToolbarButton>
        </ColorPicker>
        <ToolbarButton
          disabled={!tableSelected}
          onClick={() => updateBackground(null)}
          onMouseDown={(event) => event.preventDefault()}
          size="sm"
          tooltip={t("clearBackground")}
        >
          <EraserIcon className="h-4 w-4" />
        </ToolbarButton>
      </ToolbarGroup>

      {(cellToolbarActive || wholeTable) && (
        <ToolbarGroup>
          <ToolbarButton
            aria-label={t("mergeSelectedCells")}
            disabled={!canMerge}
            onClick={() => runCellScopedAction(() => tf.table.merge())}
            onMouseDown={(event) => event.preventDefault()}
            size="sm"
            tooltip={t("mergeSelectedCells")}
          >
            <CombineIcon className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            disabled={!canSplit}
            onClick={() => runCellScopedAction(() => tf.table.split())}
            onMouseDown={(event) => event.preventDefault()}
            size="sm"
            tooltip={t("splitMergedCell")}
          >
            <SquareSplitHorizontalIcon className="h-4 w-4" />
          </ToolbarButton>

          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <ToolbarButton
                aria-label={t("cellBorders")}
                disabled={!tableSelected}
                size="sm"
                tooltip={t("cellBorders")}
              >
                <Grid2X2Icon className="h-4 w-4" />
              </ToolbarButton>
            </DropdownMenuTrigger>

            <DropdownMenuPortal>
              <TableBordersDropdownMenuContent />
            </DropdownMenuPortal>
          </DropdownMenu>
        </ToolbarGroup>
      )}

      {(tableToolbarActive || !fullColumns) && (
        <ToolbarGroup>
          <ToolbarButton
            aria-label={t("insertRowAbove")}
            disabled={!tableSelected}
            onClick={() => insertRow(true)}
            onMouseDown={(event) => event.preventDefault()}
            size="sm"
            tooltip={t("insertRowAbove")}
          >
            <ArrowUp className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            aria-label={t("insertRowBelow")}
            disabled={!tableSelected}
            onClick={() => insertRow()}
            onMouseDown={(event) => event.preventDefault()}
            size="sm"
            tooltip={t("insertRowBelow")}
          >
            <ArrowDown className="h-4 w-4" />
          </ToolbarButton>
          {(cellToolbarActive || rowToolbarActive) && (
            <ToolbarButton
              aria-label={t("deleteRow")}
              disabled={!tableSelected}
              onClick={removeRows}
              onMouseDown={(event) => event.preventDefault()}
              size="sm"
              tooltip={t("deleteRow")}
            >
              <XIcon className="h-4 w-4" />
            </ToolbarButton>
          )}
        </ToolbarGroup>
      )}

      {(tableToolbarActive || (cellToolbarActive && !fullRows)) && (
        <ToolbarGroup>
          <ToolbarButton
            aria-label={t("insertColumnLeft")}
            disabled={!tableSelected}
            onClick={() => insertColumn(true)}
            onMouseDown={(event) => event.preventDefault()}
            size="sm"
            tooltip={t("insertColumnLeft")}
          >
            <ArrowLeft className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            aria-label={t("insertColumnRight")}
            disabled={!tableSelected}
            onClick={() => insertColumn()}
            onMouseDown={(event) => event.preventDefault()}
            size="sm"
            tooltip={t("insertColumnRight")}
          >
            <ArrowRight className="h-4 w-4" />
          </ToolbarButton>
          {cellToolbarActive && (
            <ToolbarButton
              aria-label={t("deleteColumn")}
              disabled={!tableSelected || (!hasSelectedCells && isAcrossColumns)}
              onClick={removeColumn}
              onMouseDown={(event) => event.preventDefault()}
              size="sm"
              tooltip={t("deleteColumn")}
            >
              <XIcon className="h-4 w-4" />
            </ToolbarButton>
          )}
        </ToolbarGroup>
      )}

      {tableToolbarActive && (
        <ToolbarGroup>
          <ToolbarButton
            aria-label={t("deleteTable")}
            disabled={!tableSelected}
            onClick={removeSelectedTable}
            onMouseDown={(event) => event.preventDefault()}
            size="sm"
            tooltip={t("deleteTable")}
          >
            <Trash2Icon className="h-4 w-4" />
          </ToolbarButton>
        </ToolbarGroup>
      )}
    </>
  );
}

function TableBordersDropdownMenuContent(
  props: React.ComponentProps<typeof DropdownMenuPrimitive.Content>,
) {
  const t = useTranslations("editor");
  const editor = useEditorRef();
  const {
    getOnSelectTableBorder,
    hasBottomBorder,
    hasLeftBorder,
    hasNoBorders,
    hasOuterBorders,
    hasRightBorder,
    hasTopBorder,
  } = useTableBordersDropdownMenuContentState();

  return (
    <DropdownMenuContent
      align="start"
      className={cn(FLOATING_TOOLBAR_IGNORE_CLASS, "min-w-55")}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        editor.tf.focus();
      }}
      side="right"
      sideOffset={0}
      {...props}
    >
      <DropdownMenuGroup>
        <DropdownMenuCheckboxItem
          checked={hasTopBorder}
          onCheckedChange={getOnSelectTableBorder("top")}
        >
          <BorderTopIcon />
          <div>{t("topBorder")}</div>
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem
          checked={hasRightBorder}
          onCheckedChange={getOnSelectTableBorder("right")}
        >
          <BorderRightIcon />
          <div>{t("rightBorder")}</div>
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem
          checked={hasBottomBorder}
          onCheckedChange={getOnSelectTableBorder("bottom")}
        >
          <BorderBottomIcon />
          <div>{t("bottomBorder")}</div>
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem
          checked={hasLeftBorder}
          onCheckedChange={getOnSelectTableBorder("left")}
        >
          <BorderLeftIcon />
          <div>{t("leftBorder")}</div>
        </DropdownMenuCheckboxItem>
      </DropdownMenuGroup>

      <DropdownMenuGroup>
        <DropdownMenuCheckboxItem
          checked={hasNoBorders}
          onCheckedChange={getOnSelectTableBorder("none")}
        >
          <BorderNoneIcon />
          <div>{t("noBorder")}</div>
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem
          checked={hasOuterBorders}
          onCheckedChange={getOnSelectTableBorder("outer")}
        >
          <BorderAllIcon />
          <div>{t("outsideBorders")}</div>
        </DropdownMenuCheckboxItem>
      </DropdownMenuGroup>
    </DropdownMenuContent>
  );
}
