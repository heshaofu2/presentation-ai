import { nanoid } from "nanoid";
import { z } from "zod";

import { type PlateSlide } from "@/components/notebook/presentation/utils/parser";
import { SlideInputError } from "./import-dsl";
import { getSlideImageUrl, slideImageId } from "./slide-image";

const id = z.string().min(1).max(200);
const number = z.number().finite();
const asset = z.string().regex(slideImageId);
const file = z
  .object({
    id,
    assetId: asset,
    mimeType: z.enum(["image/png", "image/jpeg", "image/webp"]),
    created: number.nonnegative(),
    version: number.optional(),
  })
  .strict();

// Retain Excalidraw's geometry, styles, groups and binding metadata across versions.
const element = z
  .object({
    id,
    type: z.enum([
      "rectangle",
      "diamond",
      "ellipse",
      "text",
      "line",
      "arrow",
      "freedraw",
      "image",
      "frame",
      "magicframe",
    ]),
    x: number,
    y: number,
    width: number.nonnegative(),
    height: number.nonnegative(),
    isDeleted: z.literal(false).optional(),
    groupIds: z.array(id).optional(),
    link: z
      .string()
      .regex(/^(?:https?:\/\/|mailto:|#)/i)
      .nullish(),
    text: z.string().optional(),
    points: z.array(z.tuple([number, number])).optional(),
    fileId: id.nullish(),
  })
  .passthrough()
  .refine((e) => {
    switch (e.type) {
      case "text":
        return e.text !== undefined;
      case "image":
        return !!e.fileId;
      case "line":
      case "arrow":
        return (e.points?.length ?? 0) >= 2;
      case "freedraw":
        return !!e.points?.length;
      default:
        return true;
    }
  }, "Missing Excalidraw text, points or file ID.");

export const insertCanvas = z
  .object({
    type: z.literal("insert-canvas"),
    replaceId: id.optional(),
    previewAssetId: asset,
    scene: z
      .object({
        elements: z.array(element).min(1),
        appState: z
          .object({
            viewBackgroundColor: z.string().max(64),
            gridSize: number.positive().default(20),
            gridStep: number.positive().default(5),
            gridModeEnabled: z.boolean().default(false),
          })
          .strict(),
        files: z.array(file).max(30),
      })
      .strict()
      .refine(({ elements, files }) => {
        const refs = new Set(
          elements.filter((e) => e.type === "image").map((e) => e.fileId),
        );
        return (
          new Set(elements.map((e) => e.id)).size === elements.length &&
          files.every((f) => refs.delete(f.id)) &&
          refs.size === 0
        );
      }, "Check element IDs and embedded image references."),
  })
  .strict();

export function applyCanvas(
  slide: PlateSlide,
  { replaceId, previewAssetId, scene }: z.infer<typeof insertCanvas>,
  ownerId: string,
) {
  const data = {
    url: getSlideImageUrl(ownerId, previewAssetId),
    scene: {
      ...scene,
      files: scene.files.map(({ assetId, ...metadata }) => ({
        ...metadata,
        url: getSlideImageUrl(ownerId, assetId),
      })),
    },
  };
  if (!replaceId) {
    slide.content.push({
      type: "excalidraw",
      id: nanoid(),
      ...data,
      children: [{ text: "" }],
    });
    return;
  }
  const matches = slide.content.filter((block) => block.id === replaceId);
  if (matches.length !== 1 || matches[0]?.type !== "excalidraw")
    throw new SlideInputError(
      "CANVAS_NOT_FOUND",
      "Select one top-level Excalidraw block on this slide.",
    );
  Object.assign(matches[0], data);
}
