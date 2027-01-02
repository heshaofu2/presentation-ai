"use client";

import { useTranslations } from "next-intl";
import Image from "next/image";

import { PlaybackPicture } from "@/components/presentation/present-mode/PlaybackPicture";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { usePresentationState } from "@/states/presentation-state";
import { type RootImage } from "../../../utils/parser";

interface ImageSlideStaticProps {
  image: RootImage;
  slideId: string;
}

export default function ImageSlideStatic({
  image,
  slideId,
}: ImageSlideStaticProps) {
  const t = useTranslations("media");
  const rootImageGeneration = usePresentationState(
    (s) => s.rootImageGeneration,
  );
  const rawComputedGen = rootImageGeneration[slideId];
  const imageQuery = image.query.trim();
  const computedGen =
    rawComputedGen &&
    (!imageQuery || rawComputedGen.query.trim() === imageQuery)
      ? rawComputedGen
      : undefined;
  const computedImageUrl = computedGen?.url ?? image.url;
  const isGenerating =
    image.isQueryStreaming ||
    computedGen?.status === "queued" ||
    computedGen?.status === "generating";

  return (
    <div
      className={cn(
        "flex aspect-video w-full items-center justify-center",
        "relative overflow-hidden",
      )}
      data-slide-id={slideId}
    >
      {isGenerating ? (
        <div className="absolute inset-0 z-10 flex h-full w-full flex-col items-center justify-center gap-3 bg-muted/30 p-4 text-center">
          <Spinner className="size-8" />
          <div className="space-y-1">
            <p className="text-sm font-medium text-foreground">
              {t("generatingImage")}
            </p>
            <p className="text-xs text-muted-foreground">
              {t("thisCanTakeAMoment")}
            </p>
          </div>
        </div>
      ) : computedImageUrl ? (
        <PlaybackPicture src={computedImageUrl}>
          <Image
            unoptimized
            width={400}
            height={300}
            src={computedImageUrl}
            alt={image.query}
            className="h-full w-full"
            style={{
              objectFit: image.cropSettings?.objectFit ?? "cover",
              objectPosition: image.cropSettings?.objectPosition
                ? `${image.cropSettings.objectPosition.x}% ${image.cropSettings.objectPosition.y}%`
                : "center",
            }}
          />
        </PlaybackPicture>
      ) : (
        <div className="flex items-center justify-center text-muted-foreground">
          <span>
            {computedGen?.status === "error" ? t("imageNotFound") : t("noImage")}
          </span>
        </div>
      )}
    </div>
  );
}
