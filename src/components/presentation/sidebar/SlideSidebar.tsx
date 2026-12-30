"use client";

import { useTranslations } from "next-intl";
import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { GripVertical, PanelLeftOpen, PanelRightOpen } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type MouseEvent,
} from "react";

import { Resizable } from "@/components/ui/resizable";
import {
  slideCollision,
  usePresentationSlides,
} from "@/hooks/presentation/usePresentationSlides";
import { useSlideOperations } from "@/hooks/presentation/useSlideOperations";
import { DEFAULT_PRESENTATION_SLIDE_ASPECT_RATIO } from "@/lib/presentation/aspect-ratio";
import { cn } from "@/lib/utils";
import { usePresentationState } from "@/states/presentation-state";
import StaticPresentationEditor from "../../notebook/presentation/editor/presentation-editor-static";
import {
  copyPresentationSlides,
  duplicatePresentationSlide,
  readPresentationSlides,
} from "../../notebook/presentation/editor/utils/presentation-clipboard";
import { type PlateSlide } from "../../notebook/presentation/utils/parser";
import { Button } from "../../ui/button";
import { Skeleton } from "../../ui/skeleton";
import { DeleteConfirmDialog } from "../slides/slide-editor/DeleteConfirmDialog";
import { SlideDropLine } from "../slides/SlideDropLine";
import { SlideThumbnail } from "./SlideThumbnail";
import { SlideThumbnailMenu } from "./SlideThumbnailMenu";
import { useThumbnailFollow } from "./useThumbnailFollow";

const SIDEBAR_WIDTH_STORAGE_KEY = "presentation-sidebar-width";
const DEFAULT_SIDEBAR_WIDTH = 150;

interface SlideSidebarProps {
  viewport: HTMLElement | null;
  onSlideClick?: (slideId: string) => void;
  currentSlideId?: string;
  showSidebar?: boolean;
  readOnly?: boolean;
  variant?: "docked" | "sheet";
  className?: string;
}

function SlideSidebarBase({
  viewport,
  onSlideClick,
  currentSlideId: currentSlideIdProp,
  showSidebar = true,
  readOnly = false,
  variant = "docked",
  className,
}: SlideSidebarProps) {
  const t = useTranslations("editor");
  const { slideIds, handleDragEnd, scrollToSlide } = usePresentationSlides();
  const slidesCount = slideIds.length;
  const stateCurrentSlideId = usePresentationState((s) => s.currentSlideId);
  const setCurrentSlideId = usePresentationState((s) => s.setCurrentSlideId);
  const isSidebarCollapsed = usePresentationState((s) => s.isSidebarCollapsed);
  const setIsSidebarCollapsed = usePresentationState(
    (s) => s.setIsSidebarCollapsed,
  );
  const isGeneratingPresentation = usePresentationState(
    (s) => s.isGeneratingPresentation,
  );
  const effectiveCurrentSlideId =
    typeof currentSlideIdProp === "string"
      ? currentSlideIdProp
      : stateCurrentSlideId;
  const isSheetVariant = variant === "sheet";

  const [sidebarWidth, setSidebarWidth] = useState(DEFAULT_SIDEBAR_WIDTH);
  const slideListRef = useRef<HTMLDivElement>(null);
  const { activeId, pause, navigate } = useThumbnailFollow(
    slideListRef,
    showSidebar && !isSidebarCollapsed && !isGeneratingPresentation ? viewport : null,
    effectiveCurrentSlideId,
  );
  const focusId = useRef<string | null>(null);
  const anchorId = useRef<string | null>(null);
  const [selection, setSelection] = useState<string[]>([]);
  const [pendingDelete, setPendingDelete] = useState<string[]>([]);
  const { insertSlides, deleteSlides } = useSlideOperations();
  const canEdit = showSidebar && !readOnly && !isGeneratingPresentation;
  const canReorder = canEdit && slidesCount > 1;
  const selected = new Set(
    canEdit && activeId && selection.includes(activeId)
      ? selection
      : [activeId],
  );
  const selectedIds = slideIds.filter((id) => selected.has(id));
  const targets = (id: string) => selected.has(id) ? selectedIds : [id];
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: {
        start: ["Space"],
        cancel: ["Escape"],
        end: ["Space"],
      },
    }),
  );

  // Load sidebar width from localStorage on mount
  useLayoutEffect(() => {
    if (isSheetVariant) {
      return;
    }

    const stored = localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY);
    if (stored) {
      const parsed = parseInt(stored, 10);
      if (!Number.isNaN(parsed) && parsed >= 100 && parsed <= 300) {
        setSidebarWidth(parsed);
      }
    }
  }, [isSheetVariant]);

  const handleSlideClick = (event: MouseEvent<HTMLDivElement>) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>(
      "[data-slide-thumbnail]",
    );
    const id = button?.dataset.slideThumbnail;
    if (!button || !id) return;
    button.focus({ preventScroll: true });

    let next = [id];
    const anchor = anchorId.current ?? activeId;
    if (canEdit && event.shiftKey && anchor && slideIds.includes(anchor)) {
      const from = slideIds.indexOf(anchor);
      const to = slideIds.indexOf(id);
      next = slideIds.slice(Math.min(from, to), Math.max(from, to) + 1);
      anchorId.current = anchor;
    } else if (canEdit && (event.metaKey || event.ctrlKey)) {
      if (!selected.has(id)) next = [...selectedIds, id];
      else if (selectedIds.length > 1)
        next = selectedIds.filter((item) => item !== id);
    }

    const current = next.includes(id) ? id : next[next.length - 1]!;
    if (!event.shiftKey) anchorId.current = current;
    setSelection(next);
    navigate(current);
    setCurrentSlideId(current);
    if (id === current) scrollToSlide(current);
    else focusId.current = current;
    onSlideClick?.(current);
  };

  useEffect(() => {
    const id = focusId.current;
    if (!id) return;
    focusId.current = null;
    slideListRef.current
      ?.querySelector<HTMLButtonElement>(
        `[data-slide-thumbnail="${window.CSS.escape(id)}"]`,
      )
      ?.focus({ preventScroll: id === effectiveCurrentSlideId });
    scrollToSlide(id);
  }, [selection, pendingDelete, scrollToSlide]);

  const insert = (after: string | undefined, additions: PlateSlide[]) => {
    if (!canEdit || !additions[0]) return;
    insertSlides("after", after, additions);
    focusId.current = additions[0].id;
    anchorId.current = additions[0].id;
    setSelection(additions.map((slide) => slide.id));
  };

  const slidesFor = (ids: string[]) => {
    const included = new Set(ids);
    return usePresentationState
      .getState()
      .slides.filter((slide) => included.has(slide.id));
  };

  const duplicate = (ids: string[]) => {
    insert(ids.at(-1), slidesFor(ids).map(duplicatePresentationSlide));
  };

  const confirmDelete = () => {
    if (!canEdit) return;
    const next = deleteSlides(pendingDelete);
    if (!next) return;
    focusId.current = next;
    anchorId.current = next;
    setSelection([]);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!canEdit || !(event.target instanceof HTMLButtonElement)) return;
    const id = event.target.dataset.slideThumbnail;
    if (!id || event.nativeEvent.isComposing || event.target.dataset.dragging)
      return;

    const mod = event.metaKey || event.ctrlKey;
    if (mod && event.key.toLowerCase() === "a") {
      setSelection(slideIds);
      setCurrentSlideId(id);
    } else if (mod && event.key.toLowerCase() === "d") {
      if (!event.repeat) duplicate(targets(id));
    } else if (event.key === "Delete" || event.key === "Backspace") {
      if (!event.repeat) setPendingDelete(targets(id));
    } else if (event.key === "Escape" && selectedIds.length > 1) {
      setSelection([]);
      anchorId.current = id;
      setCurrentSlideId(id);
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  };

  const handleCopy = (event: ClipboardEvent<HTMLDivElement>) => {
    if (!(event.target instanceof HTMLButtonElement)) return;
    const id = event.target.dataset.slideThumbnail;
    if (!id) return;
    copyPresentationSlides(slidesFor(targets(id)), event.clipboardData);
    event.preventDefault();
    event.stopPropagation();
  };

  const handlePaste = (event: ClipboardEvent<HTMLDivElement>) => {
    if (!canEdit) return;
    const id =
      event.target instanceof HTMLButtonElement
        ? event.target.dataset.slideThumbnail
        : undefined;
    if (
      !id &&
      (slidesCount > 0 || document.activeElement !== event.currentTarget)
    )
      return;

    const additions = readPresentationSlides(event.clipboardData);
    if (!additions) return;

    event.preventDefault();
    event.stopPropagation();
    insert(id ? targets(id).at(-1) : undefined, additions);
  };

  const handleResize = useCallback(
    (_e: unknown, _direction: unknown, _ref: unknown, d: { width: number }) => {
      setSidebarWidth((prev) => {
        const newWidth = prev + d.width;
        localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, newWidth.toString());
        return newWidth;
      });
    },
    [],
  );

  const slideList = (
    <div
      ref={slideListRef}
      data-slide-sidebar=""
      tabIndex={slidesCount === 0 && canEdit ? 0 : undefined}
      aria-label={t("slides")}
      onPointerDownCapture={pause}
      onWheelCapture={pause}
      onKeyDownCapture={pause}
      onClick={handleSlideClick}
      onKeyDown={handleKeyDown}
      onBlur={(event) => {
        if (event.relatedTarget instanceof Element && event.relatedTarget.closest(".presentation-slides")) {
          setSelection([]);
          anchorId.current = null;
        }
      }}
      onCopy={handleCopy}
      onPaste={handlePaste}
      className={
        isSheetVariant
          ? "scrollbar-thin h-full overflow-auto overscroll-contain pr-1 scrollbar-thumb-muted scrollbar-track-transparent"
          : "scrollbar-thin h-max max-h-[80dvh] overflow-auto overscroll-contain scrollbar-thumb-muted scrollbar-track-transparent"
      }
    >
      <div className="flex flex-col space-y-4 p-4">
        {!isSheetVariant && (
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold">
              {selectedIds.length > 1 ? t("slidesSelected", { count: selectedIds.length }) : t("slides")}
            </h2>

            <Button
              onClick={() => setIsSidebarCollapsed(true)}
              variant="ghost"
              size="sm"
            >
              <PanelRightOpen className="size-3" />
            </Button>
          </div>
        )}
        <div className="flex flex-col space-y-4">
          {isGeneratingPresentation && slidesCount === 0 && (
            <div className="aspect-video w-full">
              <Skeleton className="h-full w-full"></Skeleton>
            </div>
          )}
          <DndContext
            id="slide-sidebar"
            sensors={sensors}
            collisionDetection={slideCollision}
            onDragStart={pause}
            onDragEnd={(event) => {
              if (!canReorder) return;
              setSelection([]);
              anchorId.current = null;
              handleDragEnd(event);
            }}
          >
            <SortableContext items={slideIds}>
              {slideIds.map((slideId, index) => {
                const preview = (
                  <MemoPreviewItem
                    key={slideId}
                    index={index}
                    isActive={activeId === slideId}
                    isSelected={selected.has(slideId)}
                    slideId={slideId}
                    containerWidth={isSheetVariant ? undefined : sidebarWidth - 32}
                    canReorder={canReorder}
                  />
                );
                if (!canEdit) return preview;
                return (
                  <SlideThumbnailMenu
                    key={slideId}
                    index={index}
                    ids={targets(slideId)}
                    onDuplicate={duplicate}
                    onDelete={setPendingDelete}
                  >
                    {preview}
                  </SlideThumbnailMenu>
                );
              })}
            </SortableContext>
          </DndContext>
          <DeleteConfirmDialog
            open={canEdit && pendingDelete.length > 0}
            count={pendingDelete.length}
            onOpenChange={(open) => {
              if (!open) {
                focusId.current ??= effectiveCurrentSlideId;
                setPendingDelete([]);
              }
            }}
            onConfirm={confirmDelete}
          />
        </div>
      </div>
    </div>
  );

  if (isSheetVariant) {
    if (!showSidebar) {
      return null;
    }

    return (
      <div
        className={cn(
          "pointer-events-none fixed top-1/2 left-3 z-40 flex -translate-y-1/2 justify-start",
          className,
        )}
      >
        {isSidebarCollapsed ? (
          <motion.div
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -12 }}
            transition={{ duration: 0.2 }}
            className="pointer-events-auto"
          >
            <button
              onClick={() => setIsSidebarCollapsed(false)}
              className="rounded-2xl border border-border/70 bg-background/95 px-3 py-4 shadow-lg backdrop-blur"
              aria-label={t("openSlidesSidebar")}
            >
              <PanelLeftOpen className="size-5 text-primary" />
            </button>
          </motion.div>
        ) : (
          <motion.div
            initial={{ opacity: 0, x: -16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -16 }}
            transition={{ duration: 0.25 }}
            className="pointer-events-auto flex h-[min(60dvh,32rem)] w-[min(11rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border border-border/70 bg-background/95 shadow-xl backdrop-blur"
          >
            <div className="flex items-center justify-between border-b border-border/60 px-3 py-2.5">
              <h2 className="text-sm font-semibold">
                {t("slides")}
              </h2>
              <Button
                onClick={() => setIsSidebarCollapsed(true)}
                variant="ghost"
                size="sm"
                className="size-8"
              >
                <PanelRightOpen className="size-4" />
              </Button>
            </div>
            <div className="min-h-0 flex-1">{slideList}</div>
          </motion.div>
        )}
      </div>
    );
  }

  return (
    <div
      className={
        className
          ? `flex h-full items-center ${className}`
          : "flex h-full items-center"
      }
    >
      <div className="flex h-full items-center">
        <AnimatePresence>
          {showSidebar && !isSidebarCollapsed && (
            <motion.div
              initial={{
                scale: 1,
                width: "auto",
                opacity: 1,
                x: "-100%",
                originX: 0.5,
                originY: 0.5,
              }}
              animate={{
                x: 0,
              }}
              exit={{
                scale: 0,
                width: 0,
                opacity: 0,
                originX: 0.5,
                originY: 0.5,
              }}
              transition={{
                duration: 0.35,
                opacity: { duration: 0.25 },
              }}
              className="overflow-hidden"
            >
              <Resizable
                size={{ width: sidebarWidth }}
                minWidth={100}
                maxWidth={300}
                enable={{ right: true }}
                onResizeStop={handleResize}
                handleComponent={{
                  right: (
                    <div className="group/resize relative flex h-full w-1 cursor-col-resize bg-border">
                      <GripVertical className="absolute top-1/2 left-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 text-muted-foreground opacity-0 group-hover/resize:opacity-100" />
                    </div>
                  ),
                }}
              >
                {slideList}
              </Resizable>
            </motion.div>
          )}
        </AnimatePresence>

        {showSidebar && isSidebarCollapsed && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, x: "0.5rem" }}
            exit={{ opacity: 0 }}
            transition={{
              duration: 0.4,
              opacity: { duration: 0.4, delay: 0.1 },
            }}
          >
            <button
              onClick={() => setIsSidebarCollapsed(false)}
              className="rounded-md border border-(--presentation-primary) px-1 py-2"
            >
              <PanelLeftOpen className="size-5 text-sm" />
            </button>
          </motion.div>
        )}
      </div>
    </div>
  );
}

// moved to hooks/presentation/previewSignature

const MemoPreviewItem = React.memo(
  function PreviewItem({
    index,
    isActive,
    isSelected,
    slideId,
    containerWidth,
    canReorder,
  }: {
    index: number;
    isActive: boolean;
    isSelected: boolean;
    slideId: string;
    containerWidth?: number;
    canReorder: boolean;
  }) {
    const t = useTranslations("editor");
    // Each item fetches its own slide - stable reference unless THIS slide changes
    const slide = usePresentationState((s) =>
      s.slides.find((slide) => slide.id === slideId),
    );
    const sortable = useSortable({ id: slideId, disabled: !canReorder });
    const { attributes, listeners, setNodeRef, isDragging } = sortable;

    if (!slide) return null;

    const effectiveContainerWidth =
      typeof containerWidth === "number"
        ? containerWidth -
          ((slide.formatCategory ?? "presentation") === "social" ? 8 : 0)
        : undefined;

    const thumbnail = (
      <SlideThumbnail
        {...(canReorder ? attributes : undefined)}
        {...listeners}
        ref={setNodeRef}
        className={cn(
          canReorder && "cursor-grab",
          isDragging && "cursor-grabbing opacity-40",
        )}
        index={index} // For showing the slide number
        slideId={slideId}
        hiddenLabel={slide.hidden ? t("hiddenSlide") : undefined}
        isActive={isActive}
        data-dragging={isDragging || undefined}
        aria-pressed={isSelected}
        title={canReorder ? t("multiSelectHint") : undefined}
        widthSize={(slide.width ?? "M") as "S" | "M" | "L"}
        formatCategory={slide.formatCategory ?? "presentation"}
        aspectRatio={
          slide.aspectRatio ?? DEFAULT_PRESENTATION_SLIDE_ASPECT_RATIO
        }
        containerWidth={effectiveContainerWidth}
      >
        <StaticPresentationEditor
          initialContent={slide}
          className="border"
          id={`preview-${slideId}`}
        />
      </SlideThumbnail>
    );
    return (
      <>
        {thumbnail}
        {canReorder && <SlideDropLine sortable={sortable} />}
      </>
    );
  },
);

export const SlideSidebar = React.memo(SlideSidebarBase);
