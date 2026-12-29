"use client";

import { useTranslations } from "next-intl";
import {
  DndPlugin,
  useDropLine,
  type DragItemNode,
  type ElementDragItemNode,
} from "@platejs/dnd";
import {
  BlockSelectionPlugin,
  useBlockSelected,
} from "@platejs/selection/react";
import {
  findCellByIndexes,
  getCellIndices,
  getCellTypes,
  getColSpan,
  getTableAbove,
  getTableColumnCount,
  isSelectingCell,
} from "@platejs/table";
import {
  TablePlugin,
  TableProvider,
  useTableCellElement,
  useTableCellElementResizable,
  useTableElement,
} from "@platejs/table/react";
import { GripHorizontal, GripVertical, Plus } from "lucide-react";
import {
  ElementApi,
  KEYS,
  PathApi,
  type Path,
  type TTableCellElement,
  type TTableElement,
  type TTableRowElement,
} from "platejs";
import {
  PlateElement,
  useEditorPlugin,
  useEditorRef,
  useEditorSelector,
  useElement,
  useElementSelector,
  usePluginOption,
  useReadOnly,
  withHOC,
  type PlateEditor,
  type PlateElementProps,
} from "platejs/react";
import * as React from "react";
import { type DropTargetMonitor } from "react-dnd";

import { Button } from "@/components/plate/ui/button";
import { ResizeHandle } from "@/components/plate/ui/resize-handle";
import { cn } from "@/lib/utils";
import { blockSelectionVariants } from "../../../../plate/ui/block-selection";
import { PresentationElement } from "../custom-elements/presentation-element";
import { useDraggable } from "../dnd/hooks/useDraggable";

const TABLE_ROW_DRAG_TYPE = "presentation-table-row";

function setRefValue<T>(ref: React.Ref<T> | undefined, value: T | null) {
  if (typeof ref === "function") {
    ref(value);
    return;
  }

  if (ref) {
    ref.current = value;
  }
}

function isElementDragItem(
  dragItem: DragItemNode,
): dragItem is ElementDragItemNode {
  return "element" in dragItem && "id" in dragItem;
}

function getRowDropDirection(
  monitor: DropTargetMonitor<DragItemNode, unknown>,
  row: HTMLTableRowElement | null,
) {
  if (!row) return;

  const clientOffset = monitor.getClientOffset();
  if (!clientOffset) return;

  const rect = row.getBoundingClientRect();
  const hoverClientY = clientOffset.y - rect.top;

  return hoverClientY < rect.height / 2 ? "top" : "bottom";
}

function canDropTableRow(
  editor: PlateEditor,
  dragItem: DragItemNode,
  dropElement: TTableRowElement,
) {
  if (!isElementDragItem(dragItem)) return false;
  if (dragItem.element === dropElement) return false;

  const dragPath = editor.api.findPath(dragItem.element);
  const dropPath = editor.api.findPath(dropElement);

  return Boolean(
    dragPath &&
    dropPath &&
    PathApi.equals(PathApi.parent(dragPath), PathApi.parent(dropPath)),
  );
}

function updateRowDropLine(
  editor: PlateEditor,
  element: TTableRowElement,
  direction: "bottom" | "top" | undefined,
) {
  const { dropTarget } = editor.getOptions(DndPlugin);
  const currentId = dropTarget?.id ?? null;
  const currentLine = dropTarget?.line ?? "";
  const nextId = direction ? (element.id as string) : null;
  const nextLine = direction ?? "";

  if (currentId !== nextId || currentLine !== nextLine) {
    editor.setOption(DndPlugin, "dropTarget", {
      id: nextId,
      line: nextLine,
    });
  }
}

function moveTableRow(
  editor: PlateEditor,
  dragItem: DragItemNode,
  dropElement: TTableRowElement,
  direction: "bottom" | "top",
) {
  if (!isElementDragItem(dragItem)) return false;

  const dragPath = editor.api.findPath(dragItem.element);
  const hoveredPath = editor.api.findPath(dropElement);

  if (!dragPath || !hoveredPath) return false;
  if (!PathApi.equals(PathApi.parent(dragPath), PathApi.parent(hoveredPath))) {
    return false;
  }

  if (direction === "bottom") {
    if (PathApi.equals(dragPath, PathApi.next(hoveredPath))) return true;

    const to =
      PathApi.isBefore(dragPath, hoveredPath) &&
      PathApi.isSibling(dragPath, hoveredPath)
        ? hoveredPath
        : PathApi.next(hoveredPath);

    editor.tf.moveNodes({ at: dragPath, to });
    return true;
  }

  const previousPath = PathApi.previous(hoveredPath);
  if (previousPath && PathApi.equals(dragPath, previousPath)) return true;

  const beforePath = [
    ...hoveredPath.slice(0, -1),
    (hoveredPath.at(-1) ?? 0) - 1,
  ];
  const to =
    PathApi.isBefore(dragPath, beforePath) &&
    PathApi.isSibling(dragPath, beforePath)
      ? beforePath
      : hoveredPath;

  editor.tf.moveNodes({ at: dragPath, to });
  return true;
}

function getLastTableRowPath(
  tableElement: TTableElement,
  tablePath: Path,
): Path | undefined {
  if (tableElement.children.length === 0) return undefined;

  return [...tablePath, tableElement.children.length - 1];
}

function getLastTableCellPath(
  tableElement: TTableElement,
  tablePath: Path,
): Path | undefined {
  for (
    let rowIndex = tableElement.children.length - 1;
    rowIndex >= 0;
    rowIndex -= 1
  ) {
    const row = tableElement.children[rowIndex];

    if (!ElementApi.isElement(row)) continue;

    if (row.children.length > 0) {
      return [...tablePath, rowIndex, row.children.length - 1];
    }
  }

  return undefined;
}

// A gap is numbered by the column immediately to its right.
const MergedColumnGaps = React.createContext<ReadonlySet<number>>(new Set());

function getMergedColumnGaps(editor: PlateEditor, table: TTableElement) {
  const gaps = new Set<number>();
  for (const row of table.children) {
    if (!ElementApi.isElement(row)) continue;
    for (const cell of row.children) {
      if (!ElementApi.isElement<TTableCellElement>(cell)) continue;
      const span = getColSpan(cell);
      if (span === 1) continue;
      const { col } = getCellIndices(editor, cell);
      for (let i = 1; i < span; i++) gaps.add(col + i);
    }
  }
  return gaps;
}

const PresentationTableElementWithProvider = withHOC(
  TableProvider,
  function PresentationTableElement({
    children,
    ...props
  }: PlateElementProps<TTableElement>) {
  const t = useTranslations("editor");
    const editor = useEditorRef();
    const { tf } = useEditorPlugin(TablePlugin);
    const readOnly = useReadOnly();
    const isSelectionAreaVisible = usePluginOption(
      BlockSelectionPlugin,
      "isSelectionAreaVisible",
    );
    const hasControls = !readOnly && !isSelectionAreaVisible;
    const { marginLeft, props: tableProps } = useTableElement();
    const isSelectingCells = useEditorSelector(isSelectingCell, []);
    const tableId = props.element.id;
    const isTableBlockSelected = useBlockSelected(
      typeof tableId === "string" ? tableId : undefined,
    );
    const isSelectionInCurrentTable = useEditorSelector(
      (currentEditor) => {
        const tableEntry = currentEditor.api.above({
          match: { type: KEYS.table },
        });
        const [selectedTable] = tableEntry ?? [];

        return typeof tableId === "string" && selectedTable?.id === tableId;
      },
      [tableId],
    );
    const showTableGrowthControls =
      hasControls && (isTableBlockSelected || isSelectionInCurrentTable);

    const colSizes = props.element.colSizes ?? [];
    const hasAutoColumn = colSizes.includes(0);
    const mergedGaps = React.useMemo(
      () => getMergedColumnGaps(editor, props.element),
      [editor, props.element],
    );

    const insertColumnAfter = React.useCallback(() => {
      const tablePath = editor.api.findPath(props.element);
      if (!tablePath) return;

      const fromCell = getLastTableCellPath(props.element, tablePath);
      if (!fromCell) return;

      tf.insert.tableColumn({ fromCell, select: true });
      editor.tf.focus();
    }, [editor, props.element, tf]);

    const insertRowAfter = React.useCallback(() => {
      const tablePath = editor.api.findPath(props.element);
      if (!tablePath) return;

      const fromRow = getLastTableRowPath(props.element, tablePath);
      if (!fromRow) return;

      tf.insert.tableRow({ fromRow, select: true });
      editor.tf.focus();
    }, [editor, props.element, tf]);

    const content = (
      <PresentationElement
        {...props}
        className={cn(
          "overflow-x-auto py-5",
          hasControls && "-ml-2 data-[slot=block-selection]:*:left-2",
        )}
        style={{ paddingLeft: marginLeft }}
      >
        <div
          data-active={showTableGrowthControls || undefined}
          className={cn(
            "group/table relative w-full bg-transparent",
            showTableGrowthControls &&
              "grid grid-cols-[minmax(0,1fr)_1.25rem] grid-rows-[auto_1.25rem]",
          )}
        >
          {isTableBlockSelected && (
            <div className={blockSelectionVariants()} contentEditable={false} />
          )}
          <table
            className={cn(
              "mr-0 ml-px table h-px max-w-full border-collapse bg-transparent text-(--presentation-text)",
              isSelectingCells && "selection:bg-transparent",
              // Fixed layout can leave a new column at zero width after a deletion.
              hasAutoColumn ? "table-auto" : "table-fixed",
              colSizes.length && !hasAutoColumn ? "w-fit" : "w-full",
            )}
            {...tableProps}
          >
            <MergedColumnGaps.Provider value={mergedGaps}>
              <tbody className="w-full">{children}</tbody>
            </MergedColumnGaps.Provider>
          </table>
          {showTableGrowthControls && (
            <>
              <Button
                aria-label={t("addColumn")}
                className={cn(
                  "z-40 h-full min-h-10 w-5 rounded-md border-border/80 bg-muted/80 p-0 text-muted-foreground shadow-xs backdrop-blur-sm",
                  "transition-colors duration-100 hover:bg-background hover:text-foreground",
                )}
                contentEditable={false}
                onClick={insertColumnAfter}
                onMouseDown={(event) => event.preventDefault()}
                size="icon"
                title={t("addColumn")}
                type="button"
                variant="outline"
              >
                <Plus className="size-3.5" data-ppt-ignore="true" />
              </Button>
              <Button
                aria-label={t("addRow2")}
                className={cn(
                  "z-40 col-span-2 h-5 w-auto rounded-md border-border/80 bg-muted/80 p-0 text-muted-foreground shadow-xs backdrop-blur-sm",
                  "transition-colors duration-100 hover:bg-background hover:text-foreground",
                )}
                contentEditable={false}
                onClick={insertRowAfter}
                onMouseDown={(event) => event.preventDefault()}
                size="icon"
                title={t("addRow2")}
                type="button"
                variant="outline"
              >
                <Plus className="size-3.5" data-ppt-ignore="true" />
              </Button>
            </>
          )}
        </div>
      </PresentationElement>
    );

    return content;
  },
);

export function PresentationTableElement(
  props: PlateElementProps<TTableElement>,
) {
  return <PresentationTableElementWithProvider {...props} />;
}

export function PresentationTableRowElement(
  props: PlateElementProps<TTableRowElement>,
) {
  const { element } = props;
  const readOnly = useReadOnly();
  const editor = useEditorRef();
  const isSelectionAreaVisible = usePluginOption(
    BlockSelectionPlugin,
    "isSelectionAreaVisible",
  );
  const hasControls = !readOnly && !isSelectionAreaVisible;

  const { isDragging, nodeRef, handleRef } = useDraggable<HTMLTableRowElement>({
    element,
    type: TABLE_ROW_DRAG_TYPE,
    drag: {
      disableFreeformDrag: true,
    },
    preview: { disable: true },
    drop: {
      hover: (dragItem, monitor) => {
        const direction = getRowDropDirection(monitor, nodeRef.current);

        if (!direction || !canDropTableRow(editor, dragItem, element)) {
          updateRowDropLine(editor, element, undefined);
          return;
        }

        updateRowDropLine(editor, element, direction);
      },
    },
    onDropHandler: (_, { dragItem, monitor }) => {
      const direction = getRowDropDirection(monitor, nodeRef.current);
      if (!direction) return true;

      const moved = moveTableRow(editor, dragItem, element, direction);
      if (moved) editor.tf.focus();

      updateRowDropLine(editor, element, undefined);
      return true;
    },
  });
  const rowRef = React.useCallback(
    (node: HTMLTableRowElement | null) => {
      setRefValue<HTMLTableRowElement>(props.ref, node);
      setRefValue<HTMLTableRowElement>(nodeRef, node);
    },
    [nodeRef, props.ref],
  );

  return (
    <PlateElement
      {...props}
      ref={rowRef}
      as="tr"
      className={cn("group/row", isDragging && "opacity-50")}
    >
      {hasControls && (
        <td className="w-2 min-w-2 select-none" contentEditable={false}>
          <RowDragHandle dragRef={handleRef} />
          <RowDropLine />
        </td>
      )}

      {props.children}
    </PlateElement>
  );
}

function selectTableRange(
  editor: PlateEditor,
  table: TTableElement,
  axis: "row" | "col",
  index: number,
  extend: boolean,
) {
  let start = index;
  const anchor = editor.selection?.anchor;
  if (extend && anchor && getTableAbove(editor, { at: anchor })?.[0] === table) {
    const cell = editor.api.above<TTableCellElement>({
      at: anchor,
      match: { type: getCellTypes(editor) },
    })?.[0];
    if (cell) start = getCellIndices(editor, cell)[axis];
  }

  const isRow = axis === "row";
  const first = findCellByIndexes(
    editor,
    table,
    isRow ? start : 0,
    isRow ? 0 : start,
  );
  const last = findCellByIndexes(
    editor,
    table,
    isRow ? index : table.children.length - 1,
    isRow ? getTableColumnCount(table) - 1 : index,
  );
  if (!first || !last) return;

  const range = editor.api.range(first, last);
  if (range) editor.tf.select(range, { focus: true });
}

function RowDragHandle({ dragRef }: { dragRef: React.Ref<HTMLButtonElement> }) {
  const editor = useEditorRef();
  const t = useTranslations("editor");
  const element = useElement<TTableRowElement>();
  const table = useElement<TTableElement>(KEYS.table);

  return (
    <button
      ref={dragRef}
      title={t("rowHandleHint")}
      type="button"
      className={cn(
        "absolute top-1/2 z-51 w-4 -translate-y-1/2 p-0.5 focus-visible:ring-0 focus-visible:ring-offset-0",
        "cursor-grab active:cursor-grabbing",
        'flex items-center rounded bg-accent opacity-0 outline transition-opacity duration-100 group-hover/row:opacity-100 group-has-data-[resizing="true"]/row:opacity-0',
      )}
      onMouseDown={(event) => {
        if (event.shiftKey) event.preventDefault();
      }}
      onClick={(event) => {
        const row = editor.api.findPath(element)?.at(-1);
        if (row !== undefined) {
          selectTableRange(editor, table, "row", row, event.shiftKey);
        }
      }}
    >
      <GripVertical
        className="size-3.5 text-muted-foreground"
        data-ppt-ignore="true"
      />
    </button>
  );
}

function RowDropLine() {
  const { dropLine } = useDropLine();

  if (!dropLine) return null;

  return (
    <div
      data-ppt-ignore="true"
      className={cn(
        "pointer-events-none absolute right-0 left-2 z-50 h-1 rounded-full bg-(--presentation-primary)",
        dropLine === "top" ? "-top-0.5" : "-bottom-0.5",
      )}
    />
  );
}

function getColumnDrop(
  event: React.PointerEvent<HTMLButtonElement>,
  source: number,
) {
  const button = event.currentTarget;
  const table = button.closest("table");
  const cell = button.closest("th, td");
  const row = table?.rows[0];
  if (!table || !cell || !row) return;

  const bounds = table.getBoundingClientRect();
  const handle = button.getBoundingClientRect();
  const { clientX, clientY } = event;
  if (
    clientY < handle.top ||
    clientY > bounds.bottom ||
    clientX < bounds.left ||
    clientX > bounds.right
  ) {
    return;
  }

  // Count logical columns, skipping the extra cell used by the row handle.
  let gap = 0;
  let x = bounds.right;
  for (const header of row.cells) {
    if (!header.hasAttribute("data-slate-node")) continue;
    const rect = header.getBoundingClientRect();
    const center = rect.left + rect.width / 2;
    // A drop on another handle moves to that column in either direction.
    const overHandle = Math.abs(clientX - center) <= handle.width / 2;
    if (overHandle ? gap < source : clientX < center) {
      x = rect.left;
      break;
    }
    gap += header.colSpan;
  }
  if (gap === source || gap === source + 1) return;

  // Slide zoom scales the pointer coordinates but not CSS offsets.
  const scale = bounds.width / table.offsetWidth;
  return {
    gap,
    left: (x - cell.getBoundingClientRect().left) / scale,
    height: table.offsetHeight,
  };
}

function moveTableColumn(
  editor: PlateEditor,
  table: TTableElement,
  source: number,
  gap: number,
) {
  const path = editor.api.findPath(table);
  if (!path) return;

  // Resolve every row before moving anything. Row spans can shift cell paths.
  const moves: { at: Path; to: Path }[] = [];
  for (const [index, row] of table.children.entries()) {
    if (!ElementApi.isElement(row)) return;
    let from = -1;
    let to = 0;
    for (const [i, cell] of row.children.entries()) {
      if (!ElementApi.isElement<TTableCellElement>(cell)) return;
      const { col } = getCellIndices(editor, cell);
      if (col === source) from = i;
      else if (col < gap) to++;
    }
    if (from !== -1 && from !== to) {
      moves.push({ at: [...path, index, from], to: [...path, index, to] });
    }
  }

  editor.tf.withoutNormalizing(() => {
    for (const move of moves) editor.tf.moveNodes(move);
    if (table.colSizes?.length) {
      const colSizes = [...table.colSizes];
      const [width] = colSizes.splice(source, 1);
      colSizes.splice(gap > source ? gap - 1 : gap, 0, width ?? 0);
      editor.tf.setNodes({ colSizes }, { at: path });
    }
  });
  editor.tf.focus();
}

function ColumnHandle({ colIndex }: { colIndex: number }) {
  const t = useTranslations("editor");
  const editor = useEditorRef();
  const table = useElement<TTableElement>(KEYS.table);
  const [drop, setDrop] = React.useState<ReturnType<typeof getColumnDrop>>();

  const mergedGaps = React.useContext(MergedColumnGaps);
  if (mergedGaps.has(colIndex) || mergedGaps.has(colIndex + 1)) return null;

  const selectColumn = (extend: boolean) =>
    selectTableRange(editor, table, "col", colIndex, extend);

  const updateDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const target = getColumnDrop(event, colIndex);
    const valid = target && !mergedGaps.has(target.gap);
    if (event.type === "pointerup") {
      setDrop(undefined);
      if (valid) moveTableColumn(editor, table, colIndex, target.gap);
    } else {
      const next = valid ? target : undefined;
      setDrop((current) => current?.gap === next?.gap ? current : next);
    }
  };

  return (
    <>
      <button
        type="button"
        aria-label={t("selectColumn", { number: colIndex + 1 })}
        title={t("columnHandleHint")}
        data-ppt-ignore="true"
        className={cn(
          "absolute bottom-full left-1/2 z-40 flex h-5 w-10 -translate-x-1/2 cursor-grab touch-none items-center justify-center rounded-t-md border border-border bg-muted text-muted-foreground active:cursor-grabbing",
          "opacity-0 transition-opacity group-hover/table:opacity-100 group-data-active/table:opacity-100 hover:bg-accent hover:text-foreground focus-visible:opacity-100",
        )}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          event.preventDefault();
          event.stopPropagation();
          if (!event.shiftKey) {
            event.currentTarget.setPointerCapture(event.pointerId);
          }
          selectColumn(event.shiftKey);
        }}
        onPointerMove={updateDrag}
        onPointerUp={updateDrag}
        onLostPointerCapture={() => setDrop(undefined)}
        onClick={(event) => {
          if (event.detail === 0) selectColumn(event.shiftKey);
        }}
      >
        <GripHorizontal className="size-4" />
      </button>
      {drop && (
        <div
          data-ppt-ignore="true"
          className="pointer-events-none absolute top-0 z-50 w-1 -translate-x-1/2 rounded-full bg-(--presentation-primary)"
          style={{ left: drop.left, height: drop.height }}
        />
      )}
    </>
  );
}

export function PresentationTableCellElement({
  isHeader,
  ...props
}: PlateElementProps<TTableCellElement> & {
  isHeader?: boolean;
}) {
  const { api } = useEditorPlugin(TablePlugin);
  const readOnly = useReadOnly();
  const element = props.element;

  const rowId = useElementSelector(([node]) => node.id as string, [], {
    key: KEYS.tr,
  });
  const isSelectingRow = useBlockSelected(rowId);
  const isSelectionAreaVisible = usePluginOption(
    BlockSelectionPlugin,
    "isSelectionAreaVisible",
  );
  const selectedCellIds = usePluginOption(TablePlugin, "selectedCellIds");

  const { borders, colIndex, colSpan, minHeight, rowIndex, selected, width } =
    useTableCellElement();
  const rowSpan = api.table.getRowSpan(element);
  const isCellSelected =
    selected ||
    (typeof element.id === "string" &&
      (selectedCellIds?.includes(element.id) ?? false));

  const { bottomProps, hiddenLeft, leftProps, rightProps } =
    useTableCellElementResizable({
      colIndex,
      colSpan,
      rowIndex,
    });

  return (
    <PlateElement
      {...props}
      as={isHeader ? "th" : "td"}
      className={cn(
        "relative h-full overflow-visible border-none bg-transparent p-0",
        isHeader && "text-left *:m-0",
        "before:inset-0 before:z-10 before:size-full",
        "aria-selected:before:bg-(--presentation-primary)/20",
        "before:absolute before:box-border before:content-[''] before:select-none",
        borders.bottom?.size && `before:border-b before:border-b-border`,
        borders.right?.size && `before:border-r before:border-r-border`,
        borders.left?.size && `before:border-l before:border-l-border`,
        borders.top?.size && `before:border-t before:border-t-border`,
      )}
      style={
        {
          "--cellBackground": element.background,
          maxWidth: width || 240,
          width: width || undefined,
          minWidth: width ? undefined : 120,
          backgroundColor:
            element.background ??
            (isHeader ? "var(--presentation-card-background)" : undefined),
        } as React.CSSProperties
      }
      attributes={{
        ...props.attributes,
        "aria-selected": isCellSelected || isSelectingRow || undefined,
        colSpan: api.table.getColSpan(element),
        rowSpan,
      }}
    >
      <div
        className={cn(
          "relative z-20 box-border h-full rounded-md px-3 py-2",
          isHeader ? "text-lg font-bold text-primary" : "presentation-text",
        )}
        style={{ minHeight }}
        onMouseDownCapture={(event) => {
          const { editor } = props;
          if (event.button !== 0 || !editor.api.isComposing()) return;
          if (editor.api.above({ match: (node) => node === element })) return;

          // Finish the old cell's composition before the click moves the caret.
          editor.tf.blur();
        }}
      >
        {props.children}
      </div>

      {!isSelectionAreaVisible && (
        <div
          className="group absolute top-0 size-full select-none"
          contentEditable={false}
          suppressContentEditableWarning={true}
        >
          {!readOnly && (
            <>
              {rowIndex === rowSpan - 1 && colSpan === 1 && (
                <ColumnHandle colIndex={colIndex} />
              )}
              <ResizeHandle
                {...rightProps}
                className="-top-2 -right-1 h-[calc(100%+8px)] w-2"
                data-col={colIndex}
              />
              <ResizeHandle {...bottomProps} className="-bottom-1 h-2" />
              {!hiddenLeft && (
                <ResizeHandle
                  {...leftProps}
                  className="top-0 -left-1 w-2"
                  data-resizer-left={colIndex === 0 ? "true" : undefined}
                />
              )}

              <div
                className={cn(
                  "absolute top-0 z-30 hidden h-full w-1 bg-ring",
                  "right-[-1.5px]",
                  getColumnResizeClass(colIndex),
                )}
              />
              {colIndex === 0 && (
                <div
                  className={cn(
                    "absolute top-0 z-30 h-full w-1 bg-ring",
                    "left-[-1.5px]",
                    'hidden animate-in fade-in group-has-[[data-resizer-left]:hover]/table:block group-has-[[data-resizer-left][data-resizing="true"]]/table:block',
                  )}
                />
              )}
            </>
          )}
        </div>
      )}

      {isSelectingRow && (
        <div className={blockSelectionVariants()} contentEditable={false} />
      )}
    </PlateElement>
  );
}

export function PresentationTableCellHeaderElement(
  props: React.ComponentProps<typeof PresentationTableCellElement>,
) {
  return <PresentationTableCellElement {...props} isHeader />;
}

const COLUMN_RESIZE_CLASSES: Record<number, string> = {
  0: 'group-has-[[data-col="0"]:hover]/table:block group-has-[[data-col="0"][data-resizing="true"]]/table:block',
  1: 'group-has-[[data-col="1"]:hover]/table:block group-has-[[data-col="1"][data-resizing="true"]]/table:block',
  2: 'group-has-[[data-col="2"]:hover]/table:block group-has-[[data-col="2"][data-resizing="true"]]/table:block',
  3: 'group-has-[[data-col="3"]:hover]/table:block group-has-[[data-col="3"][data-resizing="true"]]/table:block',
  4: 'group-has-[[data-col="4"]:hover]/table:block group-has-[[data-col="4"][data-resizing="true"]]/table:block',
  5: 'group-has-[[data-col="5"]:hover]/table:block group-has-[[data-col="5"][data-resizing="true"]]/table:block',
  6: 'group-has-[[data-col="6"]:hover]/table:block group-has-[[data-col="6"][data-resizing="true"]]/table:block',
  7: 'group-has-[[data-col="7"]:hover]/table:block group-has-[[data-col="7"][data-resizing="true"]]/table:block',
  8: 'group-has-[[data-col="8"]:hover]/table:block group-has-[[data-col="8"][data-resizing="true"]]/table:block',
  9: 'group-has-[[data-col="9"]:hover]/table:block group-has-[[data-col="9"][data-resizing="true"]]/table:block',
  10: 'group-has-[[data-col="10"]:hover]/table:block group-has-[[data-col="10"][data-resizing="true"]]/table:block',
};

function getColumnResizeClass(colIndex: number) {
  return COLUMN_RESIZE_CLASSES[colIndex] ?? "";
}
