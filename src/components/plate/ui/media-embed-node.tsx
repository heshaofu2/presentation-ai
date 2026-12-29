"use client";

import { useTranslations } from "next-intl";
import {
  ResizableProvider,
  ResizeHandle,
  useResizableValue,
} from "@platejs/resizable";
import { BlockSelectionPlugin } from "@platejs/selection/react";
import { nanoid } from "nanoid";
import Image from "next/image";
import { type TMediaEmbedElement } from "platejs";
import {
  PlateElement,
  useElement,
  useFocused,
  useReadOnly,
  useSelected,
  withHOC,
  type PlateElementProps,
} from "platejs/react";
import { useEffect } from "react";
import LiteYouTubeEmbed from "react-lite-youtube-embed";
import { Tweet } from "react-tweet";

import { InfographicEmbedPlaceholder } from "@/components/notebook/presentation/editor/custom-elements/infographic-embed-placeholder";
import { useEmbedInteraction } from "@/components/plate/hooks/use-embed-interaction";
import { cn } from "@/lib/utils";
import { usePresentationState } from "@/states/presentation-state";
import { Caption, CaptionTextarea } from "./caption";
import { MediaEmbedPlaceholder } from "./media-embed-placeholder";
import { extractEmbedId, generateEmbedUrl } from "./media-embeds";
import { Resizable } from "./resize-handle";
import { mediaResizeHandleVariants } from "./resize-handle";

const shouldSkipBlockSelect = (target: EventTarget | null) =>
  target instanceof Element &&
  !!target.closest(
    "[data-media-resize-handle], [data-infographic-edit], input, textarea, button",
  );

// Extended properties for media embed elements
interface MediaEmbedProps {
  width?: number | string;
  alignment?: "center" | "left" | "right";
  align?: "center" | "left" | "right";
  provider?: string;
  url?: string;
  id?: string;
}

function getEmbedAspectRatioClass(provider: string): string {
  switch (provider) {
    case "vimeo":
      return "pb-[75%]";
    case "coub":
      return "pb-[51.25%]";
    case "dailymotion":
      return "pb-[56.0417%]";
    default:
      return "pb-[56.25%]";
  }
}

export const MediaEmbedElement = withHOC(
  ResizableProvider,
  function MediaEmbedElement(props: PlateElementProps<TMediaEmbedElement>) {
    const t = useTranslations("format");
    const editorLabel = useTranslations("editor");
    const element = useElement<TMediaEmbedElement>();
    const focused = useFocused();
    const selected = useSelected();
    const readOnly = useReadOnly();
    const width = useResizableValue("width");
    const openInfographicGenerationEditor = usePresentationState(
      (s) => s.openInfographicGenerationEditor,
    );

    // Get properties directly from element
    const elementWithProps = element as TMediaEmbedElement & MediaEmbedProps;
    const align =
      elementWithProps.alignment ?? elementWithProps.align ?? "center";
    const provider = elementWithProps.provider || "";
    const url = elementWithProps.url || "";
    const id = elementWithProps.id || "";
    const mediaId = extractEmbedId(url, provider) ?? id;

    // Determine embed type and if we should show placeholder
    const shouldShowPlaceholder = !url || url.trim() === "";
    const embed = useEmbedInteraction(provider, url, readOnly);
    const isTweet = provider === "twitter";
    const isVideo = provider && ["youtube", "vimeo", "loom"].includes(provider);
    const isYoutube = provider === "youtube";
    const isInfographic = provider === "infographic";

    useEffect(() => {
      if (id) return;

      const editor = props.editor;
      const path = props.path;
      if (!editor || !path) return;

      editor.tf.setNodes({ id: nanoid() }, { at: path });
    }, [id, props.editor, props.path]);

    const selectEmbedBlock = () => {
      if (!id) return;
      const { blockSelection } = props.editor.getApi(BlockSelectionPlugin);
      blockSelection.set([id]);
      blockSelection.focus();
    };

    const handleUrlSubmit = (inputUrl: string) => {
      props.editor.tf.setNodes(
        { url: generateEmbedUrl(inputUrl, provider) },
        { at: props.path },
      );
    };

    const handleInfographicEdit = () => {
      const editor = props.editor;
      const path = props.path;
      if (!editor || !path) return;

      openInfographicGenerationEditor((updates) => {
        editor.tf.setNodes(
          {
            ...element,
            ...updates,
            provider: "infographic",
          },
          { at: path },
        );
      });
    };

    return (
      <PlateElement className="py-2.5" {...props}>
        <figure
          className="group relative m-0 w-full cursor-default"
          contentEditable={false}
          title={embed.locked ? editorLabel("interactWithEmbed") : undefined}
          onDoubleClick={(event) => {
            if (!embed.locked || shouldSkipBlockSelect(event.target)) return;
            props.editor.getApi(BlockSelectionPlugin).blockSelection.deselect();
            embed.activate();
          }}
          onPointerDown={(event) => {
            if (readOnly || embed.active || event.button !== 0) return;
            if (shouldSkipBlockSelect(event.target)) return;
            event.preventDefault();
          }}
          onClick={(event) => {
            if (readOnly || embed.active || shouldSkipBlockSelect(event.target))
              return;
            // Slate's void-node click handler would clear the block selection.
            event.stopPropagation();
            selectEmbedBlock();
          }}
        >
          <Resizable
            align={align}
            options={{
              align,
              maxWidth: isTweet ? 550 : "100%",
              minWidth: isTweet ? 300 : 100,
              readOnly,
            }}
            className={cn("flex", !elementWithProps.width && "w-full")}
          >
            <ResizeHandle
              className={mediaResizeHandleVariants({ direction: "left" })}
              options={{ direction: "left" }}
              data-media-resize-handle="true"
            />

            <div
              ref={embed.contentRef}
              inert={embed.locked}
              className="min-w-0 flex-1"
            >
              {shouldShowPlaceholder && isInfographic ? (
                <InfographicEmbedPlaceholder
                  className="w-full"
                  onEdit={handleInfographicEdit}
                />
              ) : shouldShowPlaceholder ? (
                <MediaEmbedPlaceholder
                  embedType={provider || "youtube"}
                  onUrlSubmit={handleUrlSubmit}
                  className="w-full"
                />
              ) : isVideo ? (
                isYoutube ? (
                  <LiteYouTubeEmbed
                    id={mediaId}
                    title="youtube"
                    wrapperClass={cn(
                      "rounded-sm",
                      focused && selected && "ring-2 ring-ring ring-offset-2",
                      "relative block w-full cursor-pointer bg-black bg-cover bg-center contain-content",
                      "[&.lyt-activated]:before:absolute [&.lyt-activated]:before:top-0 [&.lyt-activated]:before:h-15 [&.lyt-activated]:before:w-full [&.lyt-activated]:before:bg-top [&.lyt-activated]:before:bg-repeat-x [&.lyt-activated]:before:pb-12.5 [&.lyt-activated]:before:[transition:all_0.2s_cubic-bezier(0,0,0.2,1)]",
                      "[&.lyt-activated]:before:bg-[url(data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAADGCAYAAAAT+OqFAAAAdklEQVQoz42QQQ7AIAgEF/T/D+kbq/RWAlnQyyazA4aoAB4FsBSA/bFjuF1EOL7VbrIrBuusmrt4ZZORfb6ehbWdnRHEIiITaEUKa5EJqUakRSaEYBJSCY2dEstQY7AuxahwXFrvZmWl2rh4JZ07z9dLtesfNj5q0FU3A5ObbwAAAABJRU5ErkJggg==)]",
                      'after:block after:pb-(--aspect-ratio) after:content-[""]',
                      "[&_>_iframe]:absolute [&_>_iframe]:top-0 [&_>_iframe]:left-0 [&_>_iframe]:size-full",
                      "[&_>_.lty-playbtn]:z-1 [&_>_.lty-playbtn]:h-11.5 [&_>_.lty-playbtn]:w-17.5 [&_>_.lty-playbtn]:rounded-[14%] [&_>_.lty-playbtn]:bg-[#212121] [&_>_.lty-playbtn]:opacity-80 [&_>_.lty-playbtn]:[transition:all_0.2s_cubic-bezier(0,0,0.2,1)]",
                      "[&:hover_>_.lty-playbtn]:bg-[red] [&:hover_>_.lty-playbtn]:opacity-100",
                      '[&_>_.lty-playbtn]:before:border-y-11 [&_>_.lty-playbtn]:before:border-r-0 [&_>_.lty-playbtn]:before:border-l-19 [&_>_.lty-playbtn]:before:border-[transparent_transparent_transparent_#fff] [&_>_.lty-playbtn]:before:content-[""]',
                      "[&_>_.lty-playbtn]:absolute [&_>_.lty-playbtn]:top-1/2 [&_>_.lty-playbtn]:left-1/2 [&_>_.lty-playbtn]:transform-[translate3d(-50%,-50%,0)]",
                      "[&_>_.lty-playbtn]:before:absolute [&_>_.lty-playbtn]:before:top-1/2 [&_>_.lty-playbtn]:before:left-1/2 [&_>_.lty-playbtn]:before:transform-[translate3d(-50%,-50%,0)]",
                      "[&.lyt-activated]:cursor-[unset]",
                      "[&.lyt-activated]:before:pointer-events-none [&.lyt-activated]:before:opacity-0",
                      "[&.lyt-activated_>_.lty-playbtn]:pointer-events-none [&.lyt-activated_>_.lty-playbtn]:opacity-0!",
                    )}
                  />
                ) : (
                  <div
                    className={cn(
                      "relative w-full",
                      getEmbedAspectRatioClass(provider),
                    )}
                  >
                    <iframe
                      className={cn(
                        "absolute top-0 left-0 size-full rounded-sm border-0",
                        focused && selected && "ring-2 ring-ring ring-offset-2",
                      )}
                      title="embed"
                      src={url}
                      sandbox="allow-forms allow-scripts allow-popups allow-popups-to-escape-sandbox allow-presentation"
                      allowFullScreen
                    />
                  </div>
                )
              ) : isTweet ? (
                <div
                  className={cn(
                    "w-full [&_.react-tweet-theme]:my-0",
                    !readOnly &&
                      selected &&
                      "[&_.react-tweet-theme]:ring-2 [&_.react-tweet-theme]:ring-ring [&_.react-tweet-theme]:ring-offset-2",
                  )}
                >
                  <Tweet id={mediaId} />
                </div>
              ) : provider === "image" || isInfographic ? (
                // Image embed - display as img with proper sizing
                <Image
                  unoptimized
                  width={400}
                  height={300}
                  src={url}
                  alt={
                    isInfographic ? t("embeddedInfographic") : t("embeddedImage")
                  }
                  className={cn(
                    "h-auto w-full rounded-sm object-contain",
                    focused && selected && "ring-2 ring-ring ring-offset-2",
                  )}
                />
              ) : (
                // Fallback for other embed types (figma, maps, codepen, website)
                <div className="relative w-full pb-[56.25%]">
                  <iframe
                    className={cn(
                      "absolute top-0 left-0 size-full rounded-sm border-0",
                      focused && selected && "ring-2 ring-ring ring-offset-2",
                    )}
                    title={`${provider || "embed"} embed`}
                    src={url}
                    allowFullScreen
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    sandbox="allow-forms allow-scripts allow-popups allow-popups-to-escape-sandbox allow-presentation"
                  />
                </div>
              )}
            </div>

            <ResizeHandle
              className={mediaResizeHandleVariants({ direction: "right" })}
              options={{ direction: "right" }}
              data-media-resize-handle="true"
            />
          </Resizable>

          <Caption style={{ width }} align={align}>
            <CaptionTextarea placeholder={t("writeACaption")} />
          </Caption>
        </figure>

        {props.children}
      </PlateElement>
    );
  },
);
