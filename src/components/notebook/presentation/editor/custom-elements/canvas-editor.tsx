"use client";

import { useTranslations, useLocale } from "next-intl";
import { Excalidraw, exportToBlob } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import {
  type BinaryFiles,
  type ExcalidrawImperativeAPI,
} from "@excalidraw/excalidraw/types";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  type CanvasScene,
  restoreCanvasFiles,
  saveCanvasFiles,
  uploadCanvasImage,
} from "@/lib/presentation/canvas-scene";

export default function CanvasEditor({
  scene,
  onSave,
  onCancel,
}: {
  scene?: CanvasScene;
  onSave: (scene: CanvasScene, url: string) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("editor");
  const locale = useLocale();
  const errors = useTranslations("canvasErrors");
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  const [files, setFiles] = useState<BinaryFiles | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    setError("");
    restoreCanvasFiles(scene?.files ?? []).then(
      (result) => {
        if (active) setFiles(result);
      },
      () => {
        if (active) setError(t("couldNotLoadACanvasImage"));
      },
    );
    return () => {
      active = false;
    };
  }, [scene, attempt, t]);

  async function save() {
    if (!api || saving) return;
    setSaving(true);
    setError("");
    try {
      const elements = api.getSceneElements();
      const { viewBackgroundColor, gridSize, gridStep, gridModeEnabled } =
        api.getAppState();
      const appState = {
        viewBackgroundColor,
        gridSize,
        gridStep,
        gridModeEnabled,
      };
      const files = api.getFiles();
      const refs = await saveCanvasFiles(elements, files, scene?.files ?? []);
      const url = elements.length
        ? await uploadCanvasImage(
            await exportToBlob({
              elements,
              files,
              appState: {
                ...appState,
                exportBackground: true,
                exportWithDarkMode: false,
              },
              mimeType: "image/png",
              maxWidthOrHeight: 2048,
            }),
          )
        : "";
      onSave({ elements, appState, files: refs }, url);
    } catch (cause) {
      setError(
        cause instanceof Error && errors.has(cause.message)
          ? errors(cause.message)
          : t("couldNotSaveTheCanvasTryAgain"),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="flex items-center gap-3 border-b px-4 py-2">
        <span className="mr-auto font-medium">{t("freehandCanvas")}</span>
        {error && (
          <span role="alert" className="text-sm text-destructive">
            {error}
          </span>
        )}
        {error && !files && (
          <Button variant="outline" onClick={() => setAttempt((n) => n + 1)}>
            {t("reload")}
          </Button>
        )}
        <Button variant="ghost" disabled={saving} onClick={onCancel}>
          {t("cancel")}
        </Button>
        <Button disabled={!api || saving} onClick={save}>
          {saving ? t("saving") : t("done")}
        </Button>
      </div>
      <div className="min-h-0 flex-1" inert={saving}>
        {files && (
          <Excalidraw
            initialData={{
              elements: scene?.elements,
              appState: scene?.appState,
              files,
              scrollToContent: true,
            }}
            excalidrawAPI={setApi}
            langCode={locale}
            autoFocus
            handleKeyboardGlobally={false}
          />
        )}
      </div>
    </>
  );
}
