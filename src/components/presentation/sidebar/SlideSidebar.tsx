"use client";

import {
  closestCenter,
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
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, PanelLeftOpen, PanelRightOpen } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import React, {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type MouseEvent,
} from "react";

import { Resizable } from "@/components/ui/resizable";
import { usePresentationSlides } from "@/hooks/presentation/usePresentationSlides";
import { useSlideOperations } from "@/hooks/presentation/useSlideOperations";
import { DEFAULT_PRESENTATION_SLIDE_ASPECT_RATIO } from "@/lib/presentation/aspect-ratio";
import { cn } from "@/lib/utils";
import { usePresentationState } from "@/states/presentation-state";
import StaticPresentationEditor from "../../notebook/presentation/editor/presentation-editor-static";
import {
  copyPresentationSlide,
  readPresentationSlide,
} from "../../notebook/presentation/editor/utils/presentation-clipboard";
import { Button } from "../../ui/button";
import { Skeleton } from "../../ui/skeleton";
import { SlideThumbnail } from "./SlideThumbnail";

const SIDEBAR_WIDTH_STORAGE_KEY = "presentation-sidebar-width";
const DEFAULT_SIDEBAR_WIDTH = 150;

interface SlideSidebarProps {
  onSlideClick?: (slideId: string) => void;
  currentSlideId?: string;
  showSidebar?: boolean;
  readOnly?: boolean;
  variant?: "docked" | "sheet";
  className?: string;
}

function SlideSidebarBase({
  onSlideClick,
  currentSlideId: currentSlideIdProp,
  showSidebar = true,
  readOnly = false,
  variant = "docked",
  className,
}: SlideSidebarProps) {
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
  const pastedSlideIdRef = useRef<string | null>(null);
  const { addSlide, addFirstSlide } = useSlideOperations();
  const canPaste = !readOnly && !isGeneratingPresentation;
  const canReorder = canPaste && slidesCount > 1;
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

  const handleSlideClick = useCallback(
    (slideId: string) => {
      setCurrentSlideId(slideId);
      scrollToSlide(slideId);
      onSlideClick?.(slideId);
    },
    [onSlideClick, scrollToSlide, setCurrentSlideId],
  );

  useLayoutEffect(() => {
    const slideId = pastedSlideIdRef.current;
    if (!slideId) return;

    pastedSlideIdRef.current = null;
    slideListRef.current
      ?.querySelector<HTMLButtonElement>(`[data-slide-thumbnail="${slideId}"]`)
      ?.focus();
    scrollToSlide(slideId);
  }, [slideIds, scrollToSlide]);

  const handleCopy = (event: ClipboardEvent<HTMLDivElement>) => {
    if (!(event.target instanceof HTMLButtonElement)) return;
    const { slideThumbnail } = event.target.dataset;
    const { slides } = usePresentationState.getState();
    const slide = slides.find(({ id }) => id === slideThumbnail);
    if (!slide) return;

    copyPresentationSlide(slide, event.clipboardData);
    event.preventDefault();
    event.stopPropagation();
  };

  const handlePaste = (event: ClipboardEvent<HTMLDivElement>) => {
    if (!canPaste) return;
    const { slides } = usePresentationState.getState();
    const anchorId =
      event.target instanceof HTMLButtonElement
        ? event.target.dataset.slideThumbnail
        : undefined;
    const isEmptyList =
      slides.length === 0 && document.activeElement === event.currentTarget;
    if (!isEmptyList && !slides.some(({ id }) => id === anchorId)) return;

    const slide = readPresentationSlide(event.clipboardData);
    if (!slide) return;

    event.preventDefault();
    event.stopPropagation();
    pastedSlideIdRef.current = slide.id;
    if (anchorId) {
      addSlide("after", anchorId, slide);
    } else {
      addFirstSlide(slide);
    }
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
      tabIndex={slidesCount === 0 && canPaste ? 0 : undefined}
      aria-label="Slides"
      onCopy={handleCopy}
      onPaste={handlePaste}
      className={
        isSheetVariant
          ? "scrollbar-thin h-full overflow-auto pr-1 scrollbar-thumb-muted scrollbar-track-transparent"
          : "scrollbar-thin h-max max-h-[80dvh] overflow-auto scrollbar-thumb-muted scrollbar-track-transparent"
      }
    >
      <div className="flex flex-col space-y-4 p-4">
        {!isSheetVariant && (
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold">
              Slides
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
            collisionDetection={closestCenter}
            onDragEnd={canReorder ? handleDragEnd : undefined}
          >
            <SortableContext
              items={slideIds}
              strategy={verticalListSortingStrategy}
            >
              {slideIds.map((slideId, index) => (
                <MemoPreviewItem
                  key={slideId}
                  index={index}
                  isActive={effectiveCurrentSlideId === slideId}
                  onClick={handleSlideClick}
                  slideId={slideId}
                  containerWidth={
                    isSheetVariant ? undefined : sidebarWidth - 32
                  }
                  canReorder={canReorder}
                />
              ))}
            </SortableContext>
          </DndContext>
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
              aria-label="Open slides sidebar"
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
                Slides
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
    onClick,
    slideId,
    containerWidth,
    canReorder,
  }: {
    index: number;
    isActive: boolean;
    onClick: (slideId: string) => void;
    slideId: string;
    containerWidth?: number;
    canReorder: boolean;
  }) {
    // Each item fetches its own slide - stable reference unless THIS slide changes
    const slide = usePresentationState((s) =>
      s.slides.find((slide) => slide.id === slideId),
    );
    const {
      attributes,
      listeners,
      setNodeRef,
      transform,
      transition,
      isDragging,
    } = useSortable({ id: slideId, disabled: !canReorder });

    const handleClick = useCallback(
      (event: MouseEvent<HTMLButtonElement>) => {
        event.currentTarget.focus({ preventScroll: true });
        onClick(slideId);
      },
      [onClick, slideId],
    );

    if (!slide) return null;

    const effectiveContainerWidth =
      typeof containerWidth === "number"
        ? containerWidth -
          ((slide.formatCategory ?? "presentation") === "social" ? 8 : 0)
        : undefined;

    return (
      <SlideThumbnail
        {...(canReorder ? attributes : undefined)}
        {...listeners}
        ref={setNodeRef}
        className={cn(
          canReorder && "cursor-grab",
          isDragging && "z-20 cursor-grabbing",
        )}
        style={{
          transform: CSS.Translate.toString(transform && { ...transform, x: 0 }),
          transition,
        }}
        index={index} // For showing the slide number
        slideId={slideId}
        isActive={isActive}
        onClick={handleClick}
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
  },
  (prev, next) => {
    if (prev.index !== next.index) return false;
    if (prev.isActive !== next.isActive) return false;
    if (prev.slideId !== next.slideId) return false;
    if (prev.containerWidth !== next.containerWidth) return false;
    if (prev.canReorder !== next.canReorder) return false;
    // Note: We don't need to compare slide anymore since each item fetches its own
    // and React will re-render when the selector returns a new reference
    return true;
  },
);

export const SlideSidebar = React.memo(SlideSidebarBase);
