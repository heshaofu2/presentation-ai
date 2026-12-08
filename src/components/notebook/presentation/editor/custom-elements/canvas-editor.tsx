"use client";

import { Excalidraw, exportToBlob } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import type {
  BinaryFiles,
  ExcalidrawImperativeAPI,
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
        if (active) setError("画布图片加载失败。");
      },
    );
    return () => {
      active = false;
    };
  }, [scene, attempt]);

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
        cause instanceof Error ? cause.message : "画布保存失败，请重试。",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="flex items-center gap-3 border-b px-4 py-2">
        <span className="mr-auto font-medium">自由画布</span>
        {error && (
          <span role="alert" className="text-sm text-destructive">
            {error}
          </span>
        )}
        {error && !files && (
          <Button variant="outline" onClick={() => setAttempt((n) => n + 1)}>
            重新加载
          </Button>
        )}
        <Button variant="ghost" disabled={saving} onClick={onCancel}>
          取消
        </Button>
        <Button disabled={!api || saving} onClick={save}>
          {saving ? "保存中…" : "完成"}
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
            langCode="zh-CN"
            autoFocus
            handleKeyboardGlobally={false}
          />
        )}
      </div>
    </>
  );
}
