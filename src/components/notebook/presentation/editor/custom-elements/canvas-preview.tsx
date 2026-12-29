import { useTranslations } from "next-intl";
import { SlateElement, type SlateElementProps } from "platejs/static";

import type { CanvasNode } from "@/lib/presentation/canvas-scene";

export function CanvasPreview({ url }: { url?: string }) {
  const t = useTranslations("editor");
  return url ? (
    <img
      src={url}
      alt={t("freehandCanvas")}
      draggable={false}
      className="mx-auto block h-auto max-h-[30em] max-w-full object-contain"
    />
  ) : null;
}

export function CanvasStatic(props: SlateElementProps<CanvasNode>) {
  return (
    <SlateElement {...props} data-block-id={props.element.id}>
      <CanvasPreview url={props.element.url} />
      {props.children}
    </SlateElement>
  );
}
