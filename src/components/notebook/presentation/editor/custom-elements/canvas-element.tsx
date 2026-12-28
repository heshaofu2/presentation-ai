"use client";

import { useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import {
  PlateElement,
  type PlateElementProps,
  useReadOnly,
} from "platejs/react";
import { useEffect, useState } from "react";

import {
  PRESENTATION_PORTAL_CONTENT_CLASS,
  PRESENTATION_PORTAL_OVERLAY_CLASS,
} from "@/components/presentation/overlay-layers";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { CanvasNode } from "@/lib/presentation/canvas-scene";
import { usePresentationState } from "@/states/presentation-state";
import { CanvasPreview } from "./canvas-preview";

const CanvasEditor = dynamic(() => import("./canvas-editor"), {
  ssr: false,
  loading: function LoadingCanvas() {
    const t = useTranslations("editor");
    return <p className="m-auto">{t("loadingCanvas")}</p>;
  },
});

export function CanvasElement(props: PlateElementProps<CanvasNode>) {
  const t = useTranslations("editor");
  const { editor, element } = props;
  const readOnly = useReadOnly();
  const presenting = usePresentationState((s) => s.isPresenting);
  const editable = !readOnly && !presenting;
  const inserted = usePresentationState(
    ({ paletteDropTarget: target }) =>
      target?.itemKey === "excalidraw" &&
      target.elementId === element.id &&
      target.editorId === editor.id,
  );
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!inserted || !editable) return;
    const state = usePresentationState.getState();
    state.setPaletteDropTarget(null);
    state.setActiveRightPanel(null);
    setOpen(true);
  }, [inserted, editable]);

  return (
    <PlateElement {...props} data-block-id={element.id}>
      <div contentEditable={false} className="group/canvas relative">
        {editable ? (
          <button
            aria-label={t("editCanvas")}
            type="button"
            onClick={() => {
              usePresentationState.getState().setActiveRightPanel(null);
              setOpen(true);
            }}
            className={
              element.url
                ? "relative block w-full cursor-pointer"
                : "w-full rounded-lg border border-dashed p-8 text-sm"
            }
          >
            <CanvasPreview url={element.url} />
            <span
              className={
                element.url
                  ? "absolute right-2 top-2 rounded-md border bg-background px-3 py-1 text-sm text-foreground opacity-0 group-hover/canvas:opacity-100 group-focus-within/canvas:opacity-100"
                  : undefined
              }
            >
              {t("editCanvas")}
            </span>
          </button>
        ) : (
          <CanvasPreview url={element.url} />
        )}
        {editable && open && (
          <Dialog open>
            <DialogContent
              data-canvas-dialog=""
              aria-describedby={undefined}
              shouldHaveClose={false}
              overlayClassName={PRESENTATION_PORTAL_OVERLAY_CLASS}
              className={`${PRESENTATION_PORTAL_CONTENT_CLASS} flex h-[94dvh] w-[96vw] max-w-none flex-col gap-0 overflow-hidden p-0`}
              onEscapeKeyDown={(event) => event.preventDefault()}
              onInteractOutside={(event) => event.preventDefault()}
              onKeyDown={(event) => event.stopPropagation()}
              onClick={(event) => event.stopPropagation()}
            >
              <DialogTitle className="sr-only">{t("freehandCanvas")}</DialogTitle>
              <CanvasEditor
                scene={element.scene}
                onCancel={() => setOpen(false)}
                onSave={(scene, url) => {
                  const entry = editor.api.node({
                    id: element.id as string,
                    at: [],
                  });
                  if (!entry || entry[0].type !== "excalidraw")
                    throw new Error(t("canvasNotFound"));
                  editor.tf.setNodes({ scene, url }, { at: entry[1] });
                  setOpen(false);
                }}
              />
            </DialogContent>
          </Dialog>
        )}
      </div>
      {props.children}
    </PlateElement>
  );
}
