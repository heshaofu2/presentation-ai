import { EyeOff } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type ComponentPropsWithRef,
} from "react";

import { type PlateSlide } from "@/components/notebook/presentation/utils/parser";
import { getSlideBaseWidth } from "@/config/slideFormats";
import { DEFAULT_PRESENTATION_SLIDE_ASPECT_RATIO } from "@/lib/presentation/aspect-ratio";
import { cn } from "@/lib/utils";

interface SlideThumbnailProps extends ComponentPropsWithRef<"button"> {
  index?: number;
  slideId?: string;
  hiddenLabel?: string;
  isActive: boolean;
  children: React.ReactNode;
  widthSize?: "S" | "M" | "L";
  containerWidth?: number;
  formatCategory?: PlateSlide["formatCategory"];
  aspectRatio?: PlateSlide["aspectRatio"];
}

export function SlideThumbnail({
  index,
  slideId,
  hiddenLabel,
  isActive,
  children,
  widthSize = "M",
  containerWidth,
  formatCategory = "presentation",
  aspectRatio = DEFAULT_PRESENTATION_SLIDE_ASPECT_RATIO,
  className,
  ...buttonProps
}: SlideThumbnailProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.2);
  const [height, setHeight] = useState<number | undefined>(undefined);
  const unscaledHeightRef = useRef<number>(0);
  const lastContainerWidthRef = useRef<number>(0);
  const rafIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (!containerRef.current || !contentRef.current) return;
    const container = containerRef.current;
    const content = contentRef.current;
    const slideBaseWidth = getSlideBaseWidth(
      formatCategory,
      widthSize,
      aspectRatio,
    );

    // Compute scale from container width to logical slide width
    const commitScaleAndHeight = (containerWidth: number) => {
      const newScale =
        containerWidth > 0 ? containerWidth / slideBaseWidth : 0.2;
      if (Math.abs(newScale - scale) > 0.005) {
        setScale(newScale);
      }
      const nextHeight = Math.max(
        0,
        Math.ceil(unscaledHeightRef.current * newScale),
      );
      if (
        (height ?? 0) === 0 ||
        (Number.isFinite(nextHeight) &&
          Math.abs((height ?? 0) - nextHeight) > 0)
      ) {
        setHeight(nextHeight > 0 ? nextHeight : undefined);
      }
    };

    const scheduleScaleFromCurrentWidth = () => {
      if (rafIdRef.current != null) cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = requestAnimationFrame(() => {
        rafIdRef.current = null;
        const effectiveWidth =
          typeof containerWidth === "number" && containerWidth > 0
            ? containerWidth
            : container.clientWidth;
        commitScaleAndHeight(effectiveWidth);
      });
    };

    // Measure unscaled content height (transform does not affect layout metrics)
    const updateUnscaledHeight = () => {
      // offsetHeight is unscaled even if a CSS transform is applied on this node
      const h = content.offsetHeight || 0;
      if (h !== unscaledHeightRef.current) {
        unscaledHeightRef.current = h;
        // When content height changes, recompute scaled height (width unchanged)
        scheduleScaleFromCurrentWidth();
      }
    };

    // Drive width updates from prop (sidebar width) and window resize only to avoid RO ping-pong
    lastContainerWidthRef.current =
      typeof containerWidth === "number" && containerWidth > 0
        ? containerWidth
        : container.clientWidth;

    const contentRO = new ResizeObserver(updateUnscaledHeight);
    contentRO.observe(content);

    // Initial measurements
    updateUnscaledHeight();
    scheduleScaleFromCurrentWidth();

    const onWindowResize = () => scheduleScaleFromCurrentWidth();
    window.addEventListener("resize", onWindowResize);

    return () => {
      contentRO.disconnect();
      window.removeEventListener("resize", onWindowResize);
      if (rafIdRef.current != null) cancelAnimationFrame(rafIdRef.current);
    };
  }, [widthSize, containerWidth, formatCategory, aspectRatio]);

  // Ensure recompute when only aspect changes (minHeight change without width change)
  // This complements the RO by force-refreshing scale/height on aspectSignature updates.
  useEffect(() => {
    if (!containerRef.current || !contentRef.current) return;
    const container = containerRef.current;
    const content = contentRef.current;
    const slideBaseWidth = getSlideBaseWidth(
      formatCategory,
      widthSize,
      aspectRatio,
    );

    const effectiveWidth =
      typeof containerWidth === "number" && containerWidth > 0
        ? containerWidth
        : container.clientWidth;

    const newScale = effectiveWidth > 0 ? effectiveWidth / slideBaseWidth : 0.2;
    setScale(newScale);
    const h = content.offsetHeight || 0;
    const nextHeight = Math.max(0, Math.ceil(h * newScale));
    setHeight(nextHeight > 0 ? nextHeight : undefined);
  }, [widthSize, containerWidth, formatCategory, aspectRatio]);

  return (
    <button
      {...buttonProps}
      type="button"
      data-slide-thumbnail={slideId}
      aria-current={slideId && isActive ? true : undefined}
      className={cn(
        "group relative cursor-pointer overflow-hidden rounded-md border text-start transition-colors hover:border-primary",
        isActive || buttonProps["aria-pressed"] === true
          ? "border-primary ring ring-primary"
          : "border-muted",
        className,
      )}
    >
      {index !== undefined && (
        <div className="absolute top-1 left-2 z-10 flex items-center gap-1 rounded-sm bg-muted px-1 py-0.5 text-xs font-medium text-muted-foreground">
          {index + 1}
          {hiddenLabel && <EyeOff className="size-3.5" aria-label={hiddenLabel} />}
        </div>
      )}
      <div
        ref={containerRef}
        className={cn(
          "pointer-events-none w-full overflow-hidden bg-card",
          hiddenLabel && "opacity-50",
        )}
        style={{
          height: height ?? undefined,
          // aspectRatio: height === undefined ? "16/9" : undefined,
        }}
      >
        <div
          ref={contentRef}
          style={{
            transform: `scale(${scale})`,
            transformOrigin: "top left",
            width: getSlideBaseWidth(formatCategory, widthSize, aspectRatio),
          }}
        >
          {children}
        </div>
      </div>
    </button>
  );
}
