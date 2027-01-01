"use client";

import { BlockSelectionPlugin } from "@platejs/selection/react";
import { KEYS, RangeApi, type Value } from "platejs";
import { Plate, type PlateEditor } from "platejs/react";
import {
  useCallback,
  useMemo,
  useRef,
  type ClipboardEvent,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent,
} from "react";

import { Editor } from "@/components/plate/ui/editor";
import ImageGenerationModel from "@/components/plate/ui/image-generation-model";
import { useReadingLayout } from "@/components/presentation/present-mode/reading-layout";
import { cn } from "@/lib/utils";
import { type PlateSlide } from "../../utils/parser";
import RootImage from "../custom-elements/root-image";
import LayoutImageDrop from "../dnd/components/LayoutImageDrop";
import { useEditorSurfaceDrop } from "../dnd/hooks/useEditorSurfaceDrop";
import { usePresentModeEditorScale } from "../hooks/usePresentModeEditorScale";
import { useRootImageHeight } from "../hooks/useRootImageHeight";
import { getAlignmentClass, getAlignmentStyle } from "../utils/alignment-utils";
import { isEmptyTextBlock } from "../utils/empty-text-block";
import {
  copyPresentationBlocks,
  pastePresentationBlocks,
} from "../utils/presentation-clipboard";

interface EditablePlateProps {
  editor: PlateEditor;
  className?: string;
  id?: string;
  readOnly: boolean;
  isPreview: boolean;
  isGenerating: boolean;
  isPresenting: boolean;
  initialContent?: PlateSlide;
  onFocusSlide: (slideId: string) => void;
  onContentChange: (value: Value) => void;
}

export function EditablePlate({
  editor,
  className,
  id,
  readOnly,
  isPreview,
  isGenerating,
  isPresenting,
  initialContent,
  onFocusSlide,
  onContentChange,
}: EditablePlateProps) {
  const isReadOnlyMode = readOnly || isPresenting;
  const editorRegionRef = useRef<HTMLDivElement | null>(null);
  const { isEditorSurfaceDropActive, setEditorSurfaceDropRef } =
    useEditorSurfaceDrop({
      disabled: isReadOnlyMode || isPreview || isGenerating,
      editor,
    });
  // Use extracted hook for root image height calculations
  const {
    editorRef,
    shouldCapRootImage,
    maxRootImageHeight,
    presentingRootImageHeight,
    presentingMaxRootImageHeight,
  } = useRootImageHeight({
    isPresenting,
    initialContent,
  });

  // Use extracted utility for alignment style
  const alignmentStyle = useMemo(
    () =>
      getAlignmentStyle(
        isPresenting,
        initialContent?.alignment,
        initialContent?.layoutType,
      ),
    [isPresenting, initialContent?.alignment, initialContent?.layoutType],
  );
  const { reflow, naturalHeight } = useReadingLayout(initialContent);
  const shouldUsePresentModeEditorScale =
    !reflow &&
    isPresenting &&
    (initialContent?.formatCategory ?? "presentation") !== "social";
  const presentModeEditorScale = usePresentModeEditorScale({
    isPresenting: shouldUsePresentModeEditorScale,
    initialContent,
    editorRef,
    regionRef: editorRegionRef,
  });

  const setEditorRegionRefs = useCallback(
    (node: HTMLDivElement | null) => {
      editorRegionRef.current = node;
      setEditorSurfaceDropRef(node);
    },
    [setEditorSurfaceDropRef],
  );

  const fitContentHeight = naturalHeight || presentModeEditorScale.shouldScroll;
  const presentModeStageStyle: CSSProperties | undefined =
    shouldUsePresentModeEditorScale
      ? {
          height: fitContentHeight
            ? `${presentModeEditorScale.scaledContentHeight}px`
            : "100%",
          minHeight: fitContentHeight ? undefined : "100%",
          position: "relative",
          width: "100%",
        }
      : undefined;

  const presentModeEditorStyle: CSSProperties | undefined =
    shouldUsePresentModeEditorScale
      ? {
          left: `${presentModeEditorScale.leftOffset}px`,
          position: "absolute",
          top: naturalHeight ? 0 : `${presentModeEditorScale.topOffset}px`,
          transform: `scale(${presentModeEditorScale.contentScale})`,
          transformOrigin: "top left",
          width: presentModeEditorScale.logicalWidth
            ? `${presentModeEditorScale.logicalWidth}px`
            : "100%",
        }
      : undefined;

  const isBlockSelectionInput = (target: EventTarget) =>
    target === editor.getOption(BlockSelectionPlugin, "shadowInputRef")?.current;

  const syncCaret = (event: InputEvent | ReactKeyboardEvent<HTMLDivElement>) => {
    const input = "nativeEvent" in event ? event.nativeEvent : event;
    if (input instanceof KeyboardEvent) {
      if (
        !input.key.startsWith("Arrow") &&
        input.key !== "Backspace" &&
        input.key !== "Delete"
      ) {
        return;
      }
    } else if (
      !(input instanceof InputEvent) ||
      !["insertParagraph", "insertLineBreak", "insertText"].includes(
        input.inputType,
      )
    ) {
      return;
    }
    if (
      event.target !== editorRef.current ||
      input.isComposing ||
      editor.api.isComposing()
    ) {
      return;
    }

    // A rapid edit can precede selectionchange. Slate would restore the old
    // caret after applying the input at the browser's new position.
    const selection = window.getSelection();
    if (
      !selection?.isCollapsed ||
      !editor.api.hasEditableTarget(selection.anchorNode)
    ) {
      return;
    }

    const range = editor.api.toSlateRange(selection, {
      exactMatch: true,
      suppressThrow: true,
    });
    if (
      range &&
      (!editor.selection || !RangeApi.equals(range, editor.selection))
    ) {
      editor.tf.select(range);
    }
  };

  const handleCopy = (event: ClipboardEvent<HTMLDivElement>) => {
    const isBlockSelection = isBlockSelectionInput(event.target);
    if (!isBlockSelection && event.target !== editorRef.current) return;
    if (copyPresentationBlocks(editor, event.clipboardData, isBlockSelection)) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLDivElement>) => {
    if (isReadOnlyMode || isPreview || isGenerating) return;
    const isBlockSelection = isBlockSelectionInput(event.target);
    const editable =
      event.target instanceof Element
        ? event.target.closest("input, textarea, [contenteditable]")
        : null;
    if (!isBlockSelection && (!editable || editable !== editorRef.current)) {
      return;
    }
    if (pastePresentationBlocks(editor, event.clipboardData, isBlockSelection)) {
      event.preventDefault();
      event.stopPropagation();
      editor.tf.focus();
    }
  };

  const handleClickBelowContent = (event: MouseEvent<HTMLDivElement>) => {
    if (
      isReadOnlyMode ||
      isPreview ||
      isGenerating ||
      event.button !== 0 ||
      event.shiftKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      !(event.target instanceof Element) ||
      event.target.closest(
        '[data-slate-node="element"], [contenteditable="false"]',
      )
    ) {
      return;
    }

    const lastBlock = editor.children.at(-1);
    if (!lastBlock) return;

    // The drag wrapper can extend below the visible block.
    const bounds = editor.api.toDOMNode(lastBlock)?.getBoundingClientRect();
    if (!bounds || event.clientY < bounds.bottom) return;

    event.preventDefault();
    let paragraphIndex = editor.children.length - 1;
    if (lastBlock.type !== KEYS.p || !isEmptyTextBlock(lastBlock)) {
      paragraphIndex += 1;
      editor.tf.insertNodes(editor.api.create.block({ type: KEYS.p }), {
        at: [paragraphIndex],
      });
    }
    editor.tf.select([paragraphIndex], { focus: true });
  };

  return (
    <Plate
      editor={editor}
      onValueChange={({ value }) => {
        if (isReadOnlyMode || isGenerating) return;
        onContentChange(value);
      }}
      readOnly={isGenerating || isReadOnlyMode}
    >
      {!isReadOnlyMode && <LayoutImageDrop slideId={initialContent?.id ?? ""} />}
      <div
        ref={setEditorRegionRefs}
        data-presentation-editor-region="true"
        onCopyCapture={handleCopy}
        onPasteCapture={handlePaste}
        className={cn(
          "flex flex-1 flex-col transition-shadow",
          shouldUsePresentModeEditorScale ? "min-h-0" : "min-h-max",
          reflow && "min-w-0 w-full",
          shouldUsePresentModeEditorScale &&
            (presentModeEditorScale.shouldScroll
              ? "overflow-visible"
              : "overflow-clip"),
          isEditorSurfaceDropActive && "ring-2 ring-primary/60 ring-inset",
        )}
      >
        <div
          className={cn(
            !shouldUsePresentModeEditorScale &&
              "flex min-h-max flex-1 flex-col",
          )}
          style={presentModeStageStyle}
        >
          <Editor
            ref={editorRef}
            className={cn(
              className,
              "@container/presentation-slide-content flex flex-1 flex-col overflow-clip border-none bg-transparent! py-8 outline-hidden",
              // Reserve room for the outer column-group handles on narrow slides.
              !isReadOnlyMode && "max-md:has-[[data-presentation-column-grid]]:px-4",
              isReadOnlyMode && "px-4 md:px-8",
              isPresenting && shouldCapRootImage && "self-start",
              getAlignmentClass(initialContent?.alignment),
              naturalHeight && "min-h-0",
            )}
            id={id}
            variant="ghost"
            readOnly={isPreview || isGenerating || isReadOnlyMode}
            onKeyDownCapture={syncCaret}
            onDOMBeforeInput={syncCaret}
            style={{
              ...(reflow ? { width: "100%" } : alignmentStyle),
              ...presentModeEditorStyle,
            }}
            onFocus={() =>
              initialContent?.id && onFocusSlide(initialContent.id)
            }
            onMouseDown={handleClickBelowContent}
          />
        </div>
      </div>

      {initialContent?.rootImage &&
        initialContent.layoutType !== undefined &&
        initialContent.layoutType !== "background" &&
        initialContent.layoutType !== "none" && (
          <RootImage
            image={initialContent.rootImage}
            layoutType={reflow ? "vertical" : initialContent.layoutType}
            slideId={initialContent.id}
            maxHeightPx={
              shouldCapRootImage
                ? maxRootImageHeight
                : presentingMaxRootImageHeight
            }
            heightPx={presentingRootImageHeight}
          />
        )}
      {!isReadOnlyMode && <ImageGenerationModel />}
    </Plate>
  );
}
