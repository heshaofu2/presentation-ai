import { DndPlugin, type DropLineDirection } from "@platejs/dnd";
import { useEditorRef, useElement, usePluginOptions } from "platejs/react";
import React from "react";
import { useDragDropManager } from "react-dnd";

export const useDropLine = ({
  id: idProp,
  orientation,
}: {
  /** The id of the element to show the dropline for. */
  id?: string;
  /** Orientation to filter droplines. If specified, only matching droplines are returned. */
  orientation?: "horizontal" | "vertical";
} = {}): {
  dropLine?: DropLineDirection;
} => {
  const element = useElement();
  const editor = useEditorRef();
  const id = idProp || (element.id as string);

  const dropLine =
    usePluginOptions(DndPlugin, ({ dropTarget }) => {
      if (!dropTarget) return null;
      if (dropTarget.id !== id) return null;

      return dropTarget.line;
    }) ?? "";

  // A different slide can own the active drag. Only the shared monitor
  // knows when the gesture ends, including cancellation outside the editor.
  const manager = useDragDropManager();
  React.useEffect(() => {
    if (!dropLine) return;
    const monitor = manager.getMonitor();
    const clearIfIdle = () => {
      if (
        !monitor.isDragging() &&
        editor.getOption(DndPlugin, "dropTarget")?.id === id
      ) {
        editor.setOption(DndPlugin, "dropTarget", { id: null, line: "" });
      }
    };
    clearIfIdle();
    return monitor.subscribeToStateChange(clearIfIdle);
  }, [dropLine, editor, id, manager]);

  // Filter dropline by orientation if specified
  if (orientation) {
    const isHorizontalDropLine = dropLine === "left" || dropLine === "right";
    const isVerticalDropLine = dropLine === "top" || dropLine === "bottom";

    // If the orientation is vertical but we got a horizontal dropline, clear it.
    if (
      (orientation === "vertical" && isHorizontalDropLine) ||
      (orientation === "horizontal" && isVerticalDropLine)
    ) {
      return { dropLine: "" };
    }
  }

  return { dropLine };
};
