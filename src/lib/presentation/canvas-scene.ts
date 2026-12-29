import { type ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import {
  type AppState,
  type BinaryFileData,
  type BinaryFiles,
} from "@excalidraw/excalidraw/types";
import { type TElement } from "platejs";

import { blobToDataUrl } from "@/lib/image-proxy";

type CanvasFile = Omit<BinaryFileData, "dataURL"> & { url: string };
export type CanvasScene = {
  elements: readonly ExcalidrawElement[];
  appState: Pick<
    AppState,
    "viewBackgroundColor" | "gridSize" | "gridStep" | "gridModeEnabled"
  >;
  files: CanvasFile[];
};
export type CanvasNode = TElement & { scene?: CanvasScene; url?: string };

export async function uploadCanvasImage(blob: Blob): Promise<string> {
  const response = await fetch("/api/slides/images", {
    method: "POST",
    headers: { "x-slide-upload": "1" },
    body: blob,
  });
  if (!response.ok) {
    throw new Error(
      response.status === 413
        ? "tooLarge"
        : "saveFailed",
    );
  }
  const { url } = (await response.json()) as { url: string };
  return url;
}

export async function restoreCanvasFiles(
  refs: CanvasFile[],
): Promise<BinaryFiles> {
  const entries = await Promise.all(
    refs.map(async ({ url, ...metadata }) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error("loadFailed");
      const dataURL = (await blobToDataUrl(
        await response.blob(),
      )) as BinaryFileData["dataURL"];
      return [metadata.id, { ...metadata, dataURL }] as const;
    }),
  );
  return Object.fromEntries(entries);
}

async function imageForStorage(file: BinaryFileData) {
  const blob = await (await fetch(file.dataURL)).blob();
  if (["image/png", "image/jpeg", "image/webp"].includes(blob.type))
    return blob;
  // The slide image store accepts raster images. Rasterize other pasted formats.
  const image = new Image();
  image.src = file.dataURL;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("convertFailed");
  context.drawImage(image, 0, 0);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (result) =>
        result ? resolve(result) : reject(new Error("convertFailed")),
      "image/png",
    ),
  );
}

export async function saveCanvasFiles(
  elements: readonly ExcalidrawElement[],
  files: BinaryFiles,
  previous: CanvasFile[],
) {
  const ids = new Set(
    elements.flatMap((el) =>
      el.type === "image" && el.fileId ? [el.fileId] : [],
    ),
  );
  return Promise.all(
    Array.from(ids, async (id) => {
      const file = files[id];
      if (!file) throw new Error("missing");
      const existing = previous.find(
        (ref) => ref.id === id && ref.version === file.version,
      );
      if (existing) return existing;
      const blob = await imageForStorage(file);
      return {
        id,
        created: file.created,
        version: file.version,
        mimeType: blob.type as BinaryFileData["mimeType"],
        url: await uploadCanvasImage(blob),
      };
    }),
  );
}
