"use client";

import { useTranslations } from "next-intl";
import { DRAG_ITEM_BLOCK, type ElementDragItemNode } from "@platejs/dnd";
import {
  BarChart3,
  ImageIcon,
  Loader2,
  Search,
  Sparkles,
  Upload,
} from "lucide-react";
import type React from "react";
import { useRef } from "react";
import { useDrop } from "react-dnd";
import { toast } from "sonner";

import { isChartType } from "@/components/notebook/presentation/editor/lib";
import { useUploadFile } from "@/components/plate/hooks/use-upload-file";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { useDebouncedSave } from "@/hooks/presentation/useDebouncedSave";
import { cn } from "@/lib/utils";
import {
  usePresentationState,
  type ImageEditorMode,
} from "@/states/presentation-state";
import { finishSlideDrop } from "../dnd/utils/slideDrag";

export interface ImagePlaceholderProps {
  isStatic?: boolean;
  className?: string;
  slideId: string;
  imageNotFound?: boolean;
  onOpenEditor?: (mode: ImageEditorMode) => void;
}

export default function ImagePlaceholder({
  isStatic = false,
  className,
  slideId,
  imageNotFound = false,
  onOpenEditor,
}: ImagePlaceholderProps) {
  const t = useTranslations("editor");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const setSlides = usePresentationState((s) => s.setSlides);
  const setCurrentSlideId = usePresentationState((s) => s.setCurrentSlideId);
  const { saveImmediately } = useDebouncedSave();
  const { uploadFile, isUploading, progress } = useUploadFile({
    onUploadComplete: (file) => {
      const { clearRootImageGeneration } = usePresentationState.getState();
      if (slideId) {
        clearRootImageGeneration(slideId);
        setSlides((slides) =>
          slides.map((slide) =>
            slide.id === slideId
              ? {
                  ...slide,
                  rootImage: {
                    ...slide.rootImage!,
                    url: file.ufsUrl,
                    imageSource: "upload",
                    embedType: undefined,
                    chartType: undefined,
                    chartData: undefined,
                    chartOptions: undefined,
                  },
                }
              : slide,
          ),
        );
        void saveImmediately();
      }
    },
    onUploadError: (error) => {
      toast.error(t("failedToUploadImage"));
      console.error(error);
    },
  });
  const uploadProgress = Math.trunc(progress);

  const handleUploadClick = () => {
    if (!isStatic && fileInputRef.current) {
      setCurrentSlideId(slideId);
      fileInputRef.current.click();
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file && !isStatic) {
      setCurrentSlideId(slideId);
      void uploadFile(file);
    }
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isStatic) {
      setCurrentSlideId(slideId);
      onOpenEditor?.("generate");
    }
  };

  // Drop handler for charts
  const [{ isOver, canDrop }, drop] = useDrop<
    ElementDragItemNode,
    void,
    { isOver: boolean; canDrop: boolean }
  >(
    () => ({
      accept: DRAG_ITEM_BLOCK,
      canDrop: (item) => {
        // Only accept chart elements
        return (
          !isStatic &&
          !Array.isArray(item.id) &&
          Boolean(item.element && isChartType(item.element.type))
        );
      },
      drop: (item) => {
        if (!item.element || isStatic) return;

        const chartType = item.element.type;
        const chartData = (item.element as unknown as { data?: unknown }).data;
        const chartOptions = {
          variant: (item.element as unknown as { variant?: string }).variant,
          disableAnimation: true,
        };

        // Update the slide's rootImage with the chart data
        const slide = usePresentationState
          .getState()
          .slides.find((s) => s.id === slideId);
        finishSlideDrop(item, slideId, {
          rootImage: {
            ...slide?.rootImage,
            query: slide?.rootImage?.query ?? "",
            chartType,
            chartData,
            chartOptions,
            url: undefined,
            embedType: undefined,
            imageSource: undefined,
          },
        });
        toast.success(t("chartAddedToSlide"));
      },
      collect: (monitor) => ({
        isOver: monitor.isOver(),
        canDrop: monitor.canDrop(),
      }),
    }),
    [isStatic, slideId],
  );

  return (
    <div
      ref={(el) => {
        if (el && !isStatic) drop(el);
      }}
      className={cn(
        "flex min-h-full items-center justify-center bg-background transition-colors",
        isOver && canDrop && "bg-primary/10 ring-2 ring-primary ring-inset",
        className,
      )}
      onDoubleClick={handleDoubleClick}
    >
      {isOver && canDrop ? (
        <div className="flex flex-col items-center gap-2 text-primary">
          <BarChart3 className="size-12" />
          <p className="text-sm font-medium">{t("dropChartHere")}</p>
        </div>
      ) : (
        <div>
          <Empty className="w-full bg-card">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ImageIcon />
              </EmptyMedia>
              <EmptyTitle className="text-primary">
                {imageNotFound ? t("imageNotFound") : t("noImageYet")}
              </EmptyTitle>
              <EmptyDescription>
                {imageNotFound
                  ? t("tryUploadingGeneratingOrSearchingForAnotherImage")
                  : t("uploadOrGenerateAnImage")}
              </EmptyDescription>
            </EmptyHeader>

            <EmptyContent className="flex-row gap-3 text-primary">
              <Button
                variant="outline"
                onClick={handleUploadClick}
                className="gap-2"
                disabled={isStatic || isUploading}
              >
                {isUploading ? (
                  <>
                    <Loader2 className="mr-2 size-4 animate-spin" />
                    {uploadProgress}%
                  </>
                ) : (
                  <>
                    <Upload className="size-4" />
                    {t("upload")}
                  </>
                )}
              </Button>

              <Button
                variant="outline"
                onClick={() => {
                  setCurrentSlideId(slideId);
                  onOpenEditor?.("generate");
                }}
                disabled={isStatic}
                className="gap-2"
              >
                <Sparkles className="size-4" />
                {t("aIImage")}
              </Button>

              <Button
                variant="outline"
                onClick={() => {
                  setCurrentSlideId(slideId);
                  onOpenEditor?.("search");
                }}
                disabled={isStatic}
                className="gap-2"
              >
                <Search className="size-4" />
                {t("searchForImage")}
              </Button>
            </EmptyContent>
          </Empty>
        </div>
      )}

      {/* Hidden file input */}
      <input
        aria-label={t("imagePlaceholderControl")}
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileChange}
      />
    </div>
  );
}
