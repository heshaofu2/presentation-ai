import { DRAG_ITEM_BLOCK, type ElementDragItemNode } from "@platejs/dnd";
import { ImagePlugin } from "@platejs/media/react";
import { useEffect, useRef } from "react";
import { useDrop } from "react-dnd";

import { type LayoutType } from "@/components/notebook/presentation/utils/parser";
import { cn } from "@/lib/utils";
import { usePresentationState } from "@/states/presentation-state";
import { isChartType } from "../../lib";
import { finishSlideDrop } from "../utils/slideDrag";

const canDropElement = (item: ElementDragItemNode) => {
  if (!item?.element || Array.isArray(item.id)) return false;
  return (
    item.element.type === ImagePlugin.key || isChartType(item.element.type)
  );
};

export default function LayoutImageDrop({ slideId }: { slideId: string }) {
  // Create drop zones for top, left, and right
  const topRef = useRef<HTMLDivElement>(null);
  const leftRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  const isReorderingSlides = usePresentationState((s) => s.isReorderingSlides);

  // Check if element is image or chart

  const handleDrop = (item: ElementDragItemNode, layoutType: LayoutType) => {
    if (!item?.element) return;

    const elementType = item.element.type;
    const isImage = elementType === ImagePlugin.key;
    const isChart = isChartType(elementType);

    if (!isImage && !isChart) return;

    const { slides, setCurrentSlideId } = usePresentationState.getState();
    const slide = slides.find((slide) => slide.id === slideId);
    if (!slide) return;

    const rootImage = {
      ...slide.rootImage,
      imageSource: undefined,
      embedType: undefined,
      size: undefined,
    };
    if (isImage) {
      finishSlideDrop(item, slideId, {
        layoutType,
        rootImage: {
          ...rootImage,
          url: item.element.url as string,
          query:
            typeof item.element.query === "string" ? item.element.query : "",
        },
      });
    } else {
      finishSlideDrop(item, slideId, {
        layoutType,
        rootImage: {
          ...rootImage,
          chartType: elementType,
          chartData: item.element.data,
          chartOptions: {
            variant: item.element.variant as string | undefined,
            disableAnimation: true,
          },
          url: undefined,
          query: slide.rootImage?.query ?? "",
        },
      });
    }
    setCurrentSlideId(slideId);
  };

  // Setup drop zones
  const [{ isTopOver }, dropTop] = useDrop({
    accept: [DRAG_ITEM_BLOCK],
    canDrop: (item: ElementDragItemNode) =>
      !isReorderingSlides && canDropElement(item),
    drop: (item) => {
      handleDrop(item, "vertical");
      return { droppedInLayoutZone: true };
    },
    collect: (monitor) => {
      return {
        isTopOver: monitor.isOver() && monitor.canDrop(),
      };
    },
  });

  const [{ isLeftOver }, dropLeft] = useDrop({
    accept: [DRAG_ITEM_BLOCK],
    canDrop: (item: ElementDragItemNode) =>
      !isReorderingSlides && canDropElement(item),
    drop: (item) => {
      handleDrop(item, "left");
      return { droppedInLayoutZone: true };
    },
    collect: (monitor) => ({
      isLeftOver: monitor.isOver() && monitor.canDrop(),
    }),
  });

  const [{ isRightOver }, dropRight] = useDrop({
    accept: [DRAG_ITEM_BLOCK],
    canDrop: (item: ElementDragItemNode) =>
      !isReorderingSlides && canDropElement(item),
    drop: (item) => {
      handleDrop(item, "right");
      return { droppedInLayoutZone: true };
    },
    collect: (monitor) => ({
      isRightOver: monitor.isOver() && monitor.canDrop(),
    }),
  });
  useEffect(() => {
    dropTop(topRef);
    dropLeft(leftRef);
    dropRight(rightRef);
  }, [dropLeft, dropRight, dropTop]);

  return (
    <>
      {/* Top drop zone */}
      <div
        ref={topRef}
        className={cn(
          "absolute top-0 right-0 left-0 z-99999 h-12",
          isTopOver ? "bg-primary/20" : "bg-transparent",
          "transition-colors duration-200",
        )}
      />

      {/* Left drop zone */}
      <div
        ref={leftRef}
        className={cn(
          "absolute top-16 bottom-0 left-0 z-99999 w-8",
          isLeftOver ? "bg-primary/20" : "bg-transparent",
          "transition-colors duration-200",
        )}
      />

      {/* Right drop zone */}
      <div
        ref={rightRef}
        className={cn(
          "absolute top-16 right-0 bottom-0 z-99999 w-8",
          isRightOver ? "bg-primary/20" : "bg-transparent",
          "transition-colors duration-200",
        )}
      />
    </>
  );
}
