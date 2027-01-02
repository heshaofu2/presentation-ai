"use client";

import { useTranslations } from "next-intl";
import { DRAG_ITEM_BLOCK, type ElementDragItemNode } from "@platejs/dnd";
import {
  BarChart3,
  Copy,
  Download,
  Edit,
  ExternalLink,
  ImageIcon,
  ImageOff,
  Layout,
  LayoutPanelLeft,
  Link,
  Link2,
  Maximize2,
  Scissors,
  Trash2,
} from "lucide-react";
import { nanoid } from "nanoid";
import { KEYS } from "platejs";
import { useEditorReadOnly } from "platejs/react";
import { useMemo, useState } from "react";
import { useDrop } from "react-dnd";
import { toast } from "sonner";

import { PlaybackPicture } from "@/components/presentation/present-mode/PlaybackPicture";
import { useEmbedInteraction } from "@/components/plate/hooks/use-embed-interaction";
import { MediaEmbedPlaceholder } from "@/components/plate/ui/media-embed-placeholder";
import { Button } from "@/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Resizable } from "@/components/ui/resizable";
import { Spinner } from "@/components/ui/spinner";
import {
  BASE_HEIGHT,
  BASE_WIDTH_PERCENTAGE,
  MAX_HEIGHT,
  MAX_WIDTH_PERCENTAGE,
  MIN_HEIGHT,
  MIN_WIDTH_PERCENTAGE,
  useRootImageActions,
} from "@/hooks/presentation/useRootImageActions";
import { useSlideOperations } from "@/hooks/presentation/useSlideOperations";
import { cn } from "@/lib/utils";
import {
  usePresentationState,
  type ImageEditorMode,
} from "@/states/presentation-state";
import { type RootImage as RootImageType } from "../../utils/parser";
import { type ImageCropSettings } from "../../utils/types";
import { finishSlideDrop } from "../dnd/utils/slideDrag";
import { isChartType } from "../lib";
import {
  getPaletteDragItemKey,
  getPaletteDragSource,
  getPaletteMutableSignature,
} from "../utils/paletteDrop";
import { copyPresentationImage } from "../utils/presentation-clipboard";
import { ChartRenderer } from "./charts/ChartRenderer";
import { EmbedRenderer } from "./embeds/EmbedRenderer";
import { CropModal } from "./image-editor/CropModal";
import { useImageDimensions } from "./image-editor/useImageDimensions";
import ImagePlaceholder from "./image-placeholder";
import { InfographicEmbedPlaceholder } from "./infographic-embed-placeholder";

export interface RootImageProps {
  image: RootImageType;
  layoutType?: string;
  slideId: string;
  heightValue?: string | number;
  maxHeightPx?: number;
  heightPx?: number;
}

export default function RootImage({
  image,
  layoutType,
  slideId,
  heightValue,
  maxHeightPx,
  heightPx,
}: RootImageProps) {
  const t = useTranslations("editor");
  const isSideLayout = layoutType === "left" || layoutType === "right";
  const resolvedLayoutType = layoutType ?? image.layoutType ?? "vertical";
  // State for showing delete popover
  const [showDeletePopover, setShowDeletePopover] = useState(false);
  const [isCropModalOpen, setIsCropModalOpen] = useState(false);
  const updateSlide = usePresentationState((s) => s.updateSlide);
  const setPaletteDropTarget = usePresentationState(
    (s) => s.setPaletteDropTarget,
  );
  const setCurrentSlide = usePresentationState((s) => s.setCurrentSlideId);
  const openImageEditor = usePresentationState((s) => s.openImageEditor);
  const openInfographicGenerationEditor = usePresentationState(
    (s) => s.openInfographicGenerationEditor,
  );
  const stockImageProvider = usePresentationState((s) => s.stockImageProvider);
  const setImageSearchState = usePresentationState(
    (s) => s.setImageSearchState,
  );
  // Check if editor is in read-only mode
  const readOnly = useEditorReadOnly();
  const embed = useEmbedInteraction(image.embedType, image.url, readOnly);

  const {
    computedGen,
    computedImageUrl,
    imageStyles,
    sizeStyle,
    isDragging,
    handleRef,
    removeRootImage,
    removeRootImageFromSlide,
    onResize,
    onResizeStop,
    updateCropSettings,
    dragId,
  } = useRootImageActions(slideId, { image, layoutType, maxHeightPx });
  const imageDimensions = useImageDimensions({
    element: image,
    slideId,
    layoutType: resolvedLayoutType,
  });
  const isRootImageGenerating =
    image.isQueryStreaming ||
    computedGen?.status === "queued" ||
    computedGen?.status === "generating";
  const shouldShowGenerationPlaceholder =
    isRootImageGenerating &&
    !computedImageUrl &&
    !image.embedType &&
    !image.chartType;

  const appliedSizeStyle: React.CSSProperties = useMemo(() => {
    if (typeof heightPx === "number" && heightPx > 0) {
      return {
        ...sizeStyle,
        height: heightPx,
      };
    }

    if (typeof maxHeightPx === "number" && maxHeightPx > 0) {
      return {
        ...sizeStyle,
        maxHeight: `${maxHeightPx}px`,
      };
    }
    return sizeStyle;
  }, [heightPx, maxHeightPx, sizeStyle]);

  const resolvedMaxHeight =
    typeof maxHeightPx === "number" && maxHeightPx > 0
      ? `${maxHeightPx}px`
      : undefined;
  const resolvedMaxHeightNumber =
    typeof maxHeightPx === "number" && maxHeightPx > 0
      ? maxHeightPx
      : undefined;
  const verticalMinHeight =
    resolvedMaxHeightNumber === undefined
      ? MIN_HEIGHT
      : Math.min(MIN_HEIGHT, resolvedMaxHeightNumber);

  // Ensure popover closes when delete action is invoked
  const handleDeleteClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    removeRootImageFromSlide();
    setShowDeletePopover(false);
  };

  const handleEmbedKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (readOnly || embed.active || event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      setShowDeletePopover(true);
    } else if (
      showDeletePopover &&
      (event.key === "Delete" || event.key === "Backspace")
    ) {
      event.preventDefault();
      event.stopPropagation();
      removeRootImageFromSlide();
    }
  };

  // Double-click handler for the image
  const handleImageDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!readOnly) {
      setCurrentSlide(slideId);
      const openChartEditor = usePresentationState.getState().openChartEditor;
      if (image.chartType) {
        openChartEditor();
      } else if (image.embedType === "infographic") {
        openInfographicGenerationEditor();
      } else if (image.embedType) {
        openImageEditor("embed");
      } else {
        const mode: ImageEditorMode =
          image.imageSource === "search"
            ? "search"
            : image.imageSource === "gif"
              ? "gif"
              : "generate";
        if (mode === "search") {
          setImageSearchState({
            mode: image.stockImageProvider ?? stockImageProvider,
          });
        }
        openImageEditor(mode);
      }
    }
  };

  const removeImage = () => {
    const { clearRootImageGeneration } = usePresentationState.getState();

    updateSlide(slideId, {
      rootImage: {
        ...image, // Preserve generic image properties if needed, or better, fetch fresh from slide if image prop is stale
        // Actually best to just spread current image and update fields
        url: undefined,
        embedType: undefined,
        imageSource: undefined,
        chartType: undefined,
        chartData: undefined,
        chartOptions: undefined,
      } as RootImageType,
    });
    if (slideId) {
      clearRootImageGeneration(slideId);
    }
  };

  const { addSlide } = useSlideOperations();

  const handleAction = (action: string) => {
    switch (action) {
      case "copy":
        if (computedImageUrl && !image.embedType) {
          void copyPresentationImage({ ...image, url: computedImageUrl }, t);
        }
        break;
      case "copyAddress":
        if (computedImageUrl) {
          navigator.clipboard.writeText(computedImageUrl);
          toast(t("imageAddressCopiedToClipboard"));
        }
        break;
      case "openNewTab":
        if (computedImageUrl) {
          window.open(computedImageUrl, "_blank");
        }
        break;
      case "download":
        if (computedImageUrl) {
          const link = document.createElement("a");
          link.href = computedImageUrl;
          link.download = "downloaded-image";
          link.click();
        }
        break;
      case "replace":
        setCurrentSlide(slideId);
        const mode: ImageEditorMode =
          image.imageSource === "search"
            ? "search"
            : image.imageSource === "gif"
              ? "gif"
              : "generate";
        if (mode === "search") {
          setImageSearchState({
            mode: image.stockImageProvider ?? stockImageProvider,
          });
        }
        openImageEditor(mode);
        break;
      case "fit":
        updateCropSettings({
          ...image.cropSettings,
          objectFit:
            image.cropSettings?.objectFit === "contain" ? "cover" : "contain",
          objectPosition: image.cropSettings?.objectPosition ?? {
            x: 50,
            y: 50,
          },
        });
        break;
      case "crop":
        if (computedImageUrl) {
          setIsCropModalOpen(true);
        }
        break;
      case "card":
        // Create a new slide with the same image
        addSlide("after", slideId, {
          id: nanoid(),
          content: [], // Empty content for image slide
          rootImage: {
            ...image,
            layoutType: "none", // Reset layout for the new slide
          },
          layoutType: "none",
          isImageSlide: true,
          alignment: "center",
        });
        toast(t("createdNewImageCard"));
        break;
      case "background":
        updateSlideLayout("background");
        break;
      case "removeImage":
        removeImage();
        break;
      default:
        console.log(`Action: ${action}`);
    }
  };

  const updateSlideLayout = (
    newLayout: "vertical" | "left" | "right" | "background",
  ) => {
    const nextSize =
      newLayout === "vertical"
        ? {
            ...image.size,
            h: image.size?.h ?? BASE_HEIGHT,
          }
        : newLayout === "left" || newLayout === "right"
          ? {
              ...image.size,
              w: image.size?.w ?? BASE_WIDTH_PERCENTAGE,
            }
          : image.size;

    updateSlide(slideId, {
      layoutType: newLayout,
      rootImage: {
        ...image,
        size: nextSize,
      } as RootImageType,
    });
  };

  // Drop handler for charts, images, and embeds - works on entire root image area
  const [
    { isOver: isChartOver, canDrop: canDropChart, isImageDrop, isEmbedDrop },
    dropRef,
  ] = useDrop<
    ElementDragItemNode,
    { droppedInLayoutZone: boolean },
    {
      isOver: boolean;
      canDrop: boolean;
      isImageDrop: boolean;
      isEmbedDrop: boolean;
    }
  >(
    () => ({
      accept: DRAG_ITEM_BLOCK,
      canDrop: (item) => {
        // Accept chart, image, or media embed elements when not in read-only mode
        if (!item.element || readOnly || Array.isArray(item.id)) return false;

        const isChart = isChartType(item.element.type);
        const isImage = item.element.type === "img";
        const isEmbed = item.element.type === KEYS.mediaEmbed;
        return (
          isChart ||
          isImage ||
          (isEmbed && (!item.editor || item.editorId === slideId))
        );
      },
      drop: (item, monitor) => {
        if (monitor.didDrop() || !item.element || readOnly) return;

        // Self-drops are valid no-ops so releasing over the original slot
        // does not fall through to the editor-level drag-end behavior.
        if (item.element.id === dragId) return { droppedInLayoutZone: true };

        const isChart = isChartType(item.element.type);
        const isImage = item.element.type === "img";
        const isEmbed = item.element.type === KEYS.mediaEmbed;

        if (isChart) {
          // Handle chart drop
          const chartType = item.element.type;
          const chartData = (item.element as unknown as { data?: unknown })
            .data;
          const chartOptions = {
            variant: (item.element as unknown as { variant?: string }).variant,
            disableAnimation: true,
          };

          // Update the slide's rootImage with the chart data
          // Update the slide's rootImage with the chart data
          const nextRootImage = {
            ...image,
            chartType,
            chartData,
            chartOptions,
            paletteDropMutable: true,
            // Clear any existing image/embed data
            url: undefined,
            embedType: undefined,
            imageSource: undefined,
          } as RootImageType;

          finishSlideDrop(item, slideId, {
            rootImage: nextRootImage,
          });

          if (getPaletteDragSource(item) === "charts") {
            setPaletteDropTarget({
              editorId: slideId,
              elementId: slideId,
              itemKey: getPaletteDragItemKey(item),
              source: "charts",
              targetKind: "rootImage",
              mutableSignature: getPaletteMutableSignature(nextRootImage),
            });
          }

          toast.success(t("chartAddedToSlide"));
        } else if (isImage) {
          // Handle image drop - preserve chart data but show image
          const imageUrl = (item.element as unknown as { url?: string }).url;
          const imageQuery = (item.element as unknown as { query?: string })
            .query;

          // Update the slide's rootImage with the image data
          // Keep chart data preserved but hidden since URL takes precedence
          // Update the slide's rootImage with the image data
          // Keep chart data preserved but hidden since URL takes precedence
          finishSlideDrop(item, slideId, {
            rootImage: {
              ...image,
              url: imageUrl,
              query: imageQuery ?? image.query ?? "", // Use existing query if new one is null
              embedType: undefined,
              imageSource: undefined,
            } as RootImageType,
          });

          toast.success(t("imageAddedToSlide"));
        } else if (isEmbed) {
          // Handle media embed drop
          const embedType = (item.element as unknown as { provider?: string })
            .provider;

          // Update the slide's rootImage with the embed type
          // Update the slide's rootImage with the embed type
          updateSlide(slideId, {
            rootImage: {
              ...image,
              query: image.query ?? "",
              embedType: embedType,
              url: undefined, // Clear URL so user needs to enter one
              // Clear chart data
              chartType: undefined,
              chartData: undefined,
              chartOptions: undefined,
              imageSource: undefined,
            } as RootImageType,
          });
          if (embedType === "infographic") {
            setCurrentSlide(slideId);
            openInfographicGenerationEditor();
            toast.success(t("infographicEmbedReady"));
          } else {
            toast.success(t("embedTypeSetEnterAURLToDisplay"));
          }
        }

        return { droppedInLayoutZone: true };
      },
      collect: (monitor) => ({
        isOver: monitor.isOver(),
        canDrop: monitor.canDrop(),
        isImageDrop: monitor.getItem()?.element?.type === "img",
        isEmbedDrop: monitor.getItem()?.element?.type === KEYS.mediaEmbed,
      }),
    }),
    [readOnly, slideId, image, updateSlide, setPaletteDropTarget, dragId],
  );

  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger asChild disabled={readOnly}>
          <Resizable
            enable={{
              top: false,
              right: !readOnly && layoutType === "left",
              bottom: !readOnly && layoutType === "vertical",
              left: !readOnly && layoutType === "right",
              topRight: false,
              bottomRight: false,
              bottomLeft: false,
              topLeft: false,
            }}
            size={appliedSizeStyle}
            minWidth={
              layoutType === "vertical" ? "100%" : `${MIN_WIDTH_PERCENTAGE}%`
            }
            maxWidth={
              layoutType === "vertical" ? "100%" : `${MAX_WIDTH_PERCENTAGE}%`
            }
            minHeight={
              layoutType !== "vertical"
                ? (resolvedMaxHeight ?? "100%")
                : heightValue !== undefined
                  ? "0px"
                  : `${verticalMinHeight}px`
            }
            maxHeight={
              layoutType !== "vertical"
                ? resolvedMaxHeight
                : resolvedMaxHeight
                  ? `${Math.min(MAX_HEIGHT, parseInt(resolvedMaxHeight, 10))}px`
                  : `${MAX_HEIGHT}px`
            }
            className={cn(
              "group/resizable relative shrink-0",
              isSideLayout && "min-h-0 self-stretch",
            )}
            handleComponent={{
              right:
                !readOnly && layoutType === "left" ? (
                  <div
                    aria-label="resize-right"
                    className="h-full w-1 cursor-ew-resize rounded-sm bg-(--presentation-primary)/70 opacity-0 transition-opacity duration-150 group-hover/resizable:opacity-100"
                  />
                ) : undefined,
              left:
                !readOnly && layoutType === "right" ? (
                  <div
                    aria-label="resize-left"
                    className="h-full w-1 cursor-ew-resize rounded-sm bg-(--presentation-primary)/70 opacity-0 transition-opacity duration-150 group-hover/resizable:opacity-100"
                  />
                ) : undefined,
              bottom:
                !readOnly && layoutType === "vertical" ? (
                  <div
                    aria-label="resize-bottom"
                    className="h-1 w-full cursor-ns-resize rounded-sm bg-(--presentation-primary)/70 opacity-0 transition-opacity duration-150 group-hover/resizable:opacity-100"
                  />
                ) : undefined,
            }}
            onResize={onResize}
            onResizeStop={onResizeStop}
            data-root-image={slideId}
          >
            <div
              ref={(el) => {
                if (el && !readOnly) dropRef(el);
              }}
              className={cn(
                "overflow-hidden backdrop-blur-xs",
                isSideLayout ? "absolute inset-0" : "relative h-full",
                isDragging && "opacity-50",
                isChartOver && canDropChart && "ring-2 ring-primary ring-inset",
              )}
              style={{
                borderRadius: "var(--presentation-border-radius, 0.5rem)",
                boxShadow:
                  "var(--presentation-card-shadow, 0 1px 3px rgba(0,0,0,0.12))",
              }}
            >
              {/* Chart/Image/Embed drop overlay */}
              {isChartOver && canDropChart && (
                <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-primary/20 backdrop-blur-sm">
                  {isImageDrop ? (
                    <>
                      <ImageIcon className="h-12 w-12 text-primary" />
                      <p className="mt-2 text-sm font-medium text-primary">
                        {t("dropImageHere")}
                      </p>
                    </>
                  ) : isEmbedDrop ? (
                    <>
                      <Link className="h-12 w-12 text-primary" />
                      <p className="mt-2 text-sm font-medium text-primary">
                        {t("dropEmbedHere")}
                      </p>
                    </>
                  ) : (
                    <>
                      <BarChart3 className="h-12 w-12 text-primary" />
                      <p className="mt-2 text-sm font-medium text-primary">
                        {t("dropChartHere")}
                      </p>
                    </>
                  )}
                </div>
              )}
              <div
                ref={handleRef}
                className="h-full cursor-grab active:cursor-grabbing"
              >
                {shouldShowGenerationPlaceholder ? (
                  <div className="flex h-full flex-col items-center justify-center gap-3 bg-muted/30 p-4 text-center">
                    <Spinner className="size-8" />
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-foreground">
                        {t("generatingRootImage")}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {t("thisCanTakeAMoment")}
                      </p>
                    </div>
                  </div>
                ) : !computedImageUrl &&
                  !image.embedType &&
                  !image.chartType ? (
                  <ImagePlaceholder
                    isStatic={false}
                    className="h-full"
                    slideId={slideId}
                    imageNotFound={computedGen?.status === "error"}
                    onOpenEditor={(mode: ImageEditorMode) => {
                      openImageEditor(mode);
                    }}
                  />
                ) : image.chartType && image.chartData ? (
                  <Popover
                    open={!readOnly && showDeletePopover}
                    onOpenChange={readOnly ? () => {} : setShowDeletePopover}
                  >
                    <PopoverTrigger asChild>
                      <div
                        className="relative h-full"
                        data-root-image={slideId}
                        tabIndex={0}
                        onDoubleClick={handleImageDoubleClick}
                        role="button"
                        aria-label={t("chartAreaDoubleClickToEditChart")}
                      >
                        <ChartRenderer
                          chartType={image.chartType}
                          chartData={image.chartData}
                          chartOptions={image.chartOptions}
                          className="h-full w-full"
                        />
                      </div>
                    </PopoverTrigger>

                    <PopoverContent
                      className="w-auto p-0"
                      side="top"
                      align="center"
                    >
                      <Button
                        onClick={handleImageDoubleClick}
                        variant="ghost"
                        size="sm"
                        className="h-8"
                      >
                        <Edit className="mr-2 h-4 w-4" />
                        {t("editChart")}
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        className="h-8"
                        onClick={handleDeleteClick}
                      >
                        <Trash2 className="mr-2 h-4 w-4" />
                        {t("deleteChart")}
                      </Button>
                    </PopoverContent>
                  </Popover>
                ) : image.embedType && !image.url ? (
                  image.embedType === "infographic" ? (
                    <InfographicEmbedPlaceholder
                      className="h-full"
                      onEdit={() => {
                        setCurrentSlide(slideId);
                        openInfographicGenerationEditor();
                      }}
                    />
                  ) : (
                    // Embed type set but no URL - show placeholder for user to enter URL
                    <MediaEmbedPlaceholder
                      embedType={image.embedType}
                      className="h-full"
                      onUrlSubmit={(url: string) => {
                        updateSlide(slideId, {
                          rootImage: {
                            ...image,
                            url: url,
                          } as RootImageType,
                        });
                      }}
                    />
                  )
                ) : image.embedType && image.url ? (
                  <Popover
                    open={!readOnly && !embed.active && showDeletePopover}
                    onOpenChange={(open) => {
                      if (!readOnly && !embed.active) setShowDeletePopover(open);
                    }}
                  >
                    <PopoverTrigger asChild>
                      <div
                        className="relative h-full"
                        data-root-image={slideId}
                        tabIndex={readOnly || embed.active ? -1 : 0}
                        onDoubleClick={(event) => {
                          if (embed.locked) {
                            setShowDeletePopover(false);
                            embed.activate();
                          } else if (!embed.active) {
                            handleImageDoubleClick(event);
                          }
                        }}
                        onKeyDown={handleEmbedKeyDown}
                        role="button"
                        title={embed.locked ? t("interactWithEmbed") : undefined}
                        aria-label={
                          embed.locked
                            ? t("interactWithEmbed")
                            : t("mediaEmbedAreaDoubleClickToEditEmbed")
                        }
                      >
                        <div
                          ref={embed.contentRef}
                          inert={embed.locked}
                          className="h-full"
                        >
                          <EmbedRenderer
                            embedType={image.embedType}
                            url={image.url}
                            className="h-full w-full"
                            style={imageStyles}
                          />
                        </div>
                      </div>
                    </PopoverTrigger>

                    <PopoverContent
                      className="w-auto p-0"
                      side="top"
                      align="center"
                      onOpenAutoFocus={(event) => event.preventDefault()}
                    >
                      <Button
                        onClick={handleImageDoubleClick}
                        variant="ghost"
                        size="sm"
                        className="h-8"
                      >
                        <Edit className="mr-2 h-4 w-4" />
                        {t("editEmbed")}
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        className="h-8"
                        onClick={handleDeleteClick}
                      >
                        <Trash2 className="mr-2 h-4 w-4" />
                        {t("deleteEmbed")}
                      </Button>
                    </PopoverContent>
                  </Popover>
                ) : (
                  <Popover
                    open={!readOnly && showDeletePopover}
                    onOpenChange={readOnly ? () => {} : setShowDeletePopover}
                  >
                    <PopoverTrigger asChild>
                      <div
                        className="relative h-full"
                        data-root-image={slideId}
                        tabIndex={0}
                        onDoubleClick={handleImageDoubleClick}
                        role="button"
                        aria-label={t("imageAreaDoubleClickToEditImage")}
                      >
                        <PlaybackPicture src={computedImageUrl}>
                          {/** biome-ignore lint/performance/noImgElement: This is a valid use case */}
                          <img
                            src={computedImageUrl}
                            alt={image.query}
                            className="" // Removed h-full w-full to avoid conflicts with inline styles
                            style={{
                              ...imageStyles,
                            }} // All sizing and crop styles handled here
                            onError={(e) => {
                              console.error(
                                "Image failed to load:",
                                e,
                                computedImageUrl,
                              );
                            }}
                          />
                        </PlaybackPicture>
                      </div>
                    </PopoverTrigger>

                    <PopoverContent
                      className="w-auto p-0"
                      side="top"
                      align="center"
                    >
                      <Button
                        onClick={handleImageDoubleClick}
                        variant="ghost"
                        size="sm"
                        className="h-8"
                      >
                        <Edit className="mr-2 h-4 w-4" />
                        {t("edit")}
                      </Button>
                      {!image.url && (
                        <Button
                          variant="destructive"
                          size="sm"
                          className="h-8"
                          onClick={handleDeleteClick}
                        >
                          <Trash2 className="mr-2 h-4 w-4" />
                          {t("deleteLayout")}
                        </Button>
                      )}
                      {image.url && (
                        <Button
                          variant="destructive"
                          size="sm"
                          className="h-8"
                          onClick={removeImage}
                        >
                          <ImageOff className="mr-2 h-4 w-4" />
                          {t("deleteImage")}
                        </Button>
                      )}
                    </PopoverContent>
                  </Popover>
                )}
              </div>
            </div>
          </Resizable>
        </ContextMenuTrigger>
        {!readOnly && (
          <ContextMenuContent className="w-64">
            {computedImageUrl && !image.embedType && (
              <ContextMenuItem onSelect={() => handleAction("copy")}>
                <Copy className="mr-2 h-4 w-4" />
                {t("copyImage")}
              </ContextMenuItem>
            )}
            <ContextMenuItem onClick={() => handleAction("copyAddress")}>
              <Link2 className="mr-2 h-4 w-4" />
              {t("copyImageAddress")}
            </ContextMenuItem>
            <ContextMenuItem onClick={() => handleAction("openNewTab")}>
              <ExternalLink className="mr-2 h-4 w-4" />
              {t("openImageInNewTab")}
            </ContextMenuItem>
            <ContextMenuItem onClick={() => handleAction("download")}>
              <Download className="mr-2 h-4 w-4" />
              {t("downloadImage")}
            </ContextMenuItem>
            <ContextMenuSeparator />
            <ContextMenuItem onClick={() => handleAction("replace")}>
              <Edit className="mr-2 h-4 w-4" />
              {t("replaceImage")}
            </ContextMenuItem>
            <ContextMenuItem onClick={() => handleAction("fit")}>
              <Maximize2 className="mr-2 h-4 w-4" />
              {image.cropSettings?.objectFit === "contain"
                ? t("coverImage")
                : t("fitImage")}
            </ContextMenuItem>
            {computedImageUrl && (
              <ContextMenuItem onClick={() => handleAction("crop")}>
                <Scissors className="mr-2 h-4 w-4" />
                {t("cropImage")}
              </ContextMenuItem>
            )}
            <ContextMenuSeparator />
            <ContextMenuItem onClick={() => handleAction("card")}>
              <LayoutPanelLeft className="mr-2 h-4 w-4" />
              {t("turnIntoCard")}
            </ContextMenuItem>
            <ContextMenuSub>
              <ContextMenuSubTrigger>
                <Layout className="mr-2 h-4 w-4" />
                {t("changeLayout")}
              </ContextMenuSubTrigger>
              <ContextMenuSubContent className="w-48">
                <ContextMenuItem onClick={() => updateSlideLayout("vertical")}>
                  <div className="mr-2 flex h-4 w-4 flex-col gap-px rounded-sm border border-foreground/50 bg-background p-px">
                    <div className="h-1.5 w-full rounded-[1px] bg-foreground/50" />
                  </div>
                  {t("topLayout")}
                </ContextMenuItem>
                <ContextMenuItem onClick={() => updateSlideLayout("left")}>
                  <div className="mr-2 flex h-4 w-4 gap-px rounded-sm border border-foreground/50 bg-background p-px">
                    <div className="h-full w-1.5 rounded-[1px] bg-foreground/50" />
                  </div>
                  {t("leftLayout")}
                </ContextMenuItem>
                <ContextMenuItem onClick={() => updateSlideLayout("right")}>
                  <div className="mr-2 flex h-4 w-4 justify-end gap-px rounded-sm border border-foreground/50 bg-background p-px">
                    <div className="h-full w-1.5 rounded-[1px] bg-foreground/50" />
                  </div>
                  {t("rightLayout")}
                </ContextMenuItem>
              </ContextMenuSubContent>
            </ContextMenuSub>
            <ContextMenuItem onClick={() => handleAction("background")}>
              <ImageIcon className="mr-2 h-4 w-4" />
              {t("useAsCardBackground")}
            </ContextMenuItem>
            <ContextMenuSeparator />
            <ContextMenuItem onClick={() => handleAction("removeImage")}>
              <ImageIcon className="mr-2 h-4 w-4" />
              {t("removeImage")}
            </ContextMenuItem>
            <ContextMenuItem
              onClick={() => removeRootImage()}
              className="text-red-500 focus:bg-red-50 focus:text-red-500"
            >
              <Trash2 className="mr-2 h-4 w-4" />
              {t("removeLayout")}
            </ContextMenuItem>
          </ContextMenuContent>
        )}
      </ContextMenu>

      {/* Crop Modal */}
      {computedImageUrl && (
        <CropModal
          open={isCropModalOpen}
          onOpenChange={setIsCropModalOpen}
          imageUrl={computedImageUrl}
          initialCropSettings={{
            objectFit: image.cropSettings?.objectFit ?? "cover",
            objectPosition: {
              x: image.cropSettings?.objectPosition?.x ?? 50,
              y: image.cropSettings?.objectPosition?.y ?? 50,
            },
            zoom: image.cropSettings?.zoom ?? 1,
          }}
          onSave={(settings: ImageCropSettings) => {
            updateCropSettings(settings);
            setIsCropModalOpen(false);
          }}
          imageDimensions={imageDimensions}
        />
      )}
    </>
  );
}
