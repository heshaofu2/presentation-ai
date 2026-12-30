import "server-only";

import { normalizePresentationSlides } from "@/components/notebook/presentation/utils/normalizePresentationSlate";
import { nanoid } from "nanoid";

import { type PlateSlide } from "@/components/notebook/presentation/utils/parser";
import {
  applyPageBackgroundToConfig,
  getPresentationCustomization,
  getPresentationThemeCustomization,
} from "@/lib/presentation/customization";
import { isPresentationShareId } from "@/lib/presentation/share-link";
import { isVisibleSlide } from "@/lib/presentation/slide-visibility";
import { type ThemeProperties } from "@/lib/presentation/themes";
import { db } from "@/server/db";

export interface SharedPresentation {
  title: string;
  slides: PlateSlide[];
  theme: string;
  themeData: ThemeProperties | null;
  pageBackground: Record<string, unknown>;
}

function rewriteImages<T>(data: T, ownerId: string, shareId: string): T {
  const imagePrefix = `/api/slides/images/${ownerId}/`;
  function visit(value: unknown, key?: string): unknown {
    if (typeof value === "string") {
      if (
        (key === "url" ||
          key === "src" ||
          key === "imageUrl" ||
          key === "backgroundImageUrl") &&
        value.startsWith(imagePrefix) &&
        /^[a-f0-9]{64}$/.test(value.slice(imagePrefix.length))
      ) {
        return `${value}?share=${shareId}`;
      }
      return value;
    }
    if (Array.isArray(value)) return value.map((child) => visit(child));
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value).map(([key, child]) => [key, visit(child, key)]),
      );
    }
    return value;
  }
  return visit(data) as T;
}

export async function getSharedPresentation(
  shareId: string,
): Promise<SharedPresentation | null> {
  if (!isPresentationShareId(shareId)) return null;
  const document = await db.baseDocument.findUnique({
    where: {
      presentationShareId: shareId,
      type: "PRESENTATION",
      presentationShareEnabled: true,
      trashExpiresAt: null,
    },
    select: {
      title: true,
      userId: true,
      presentation: {
        select: { content: true, theme: true, customization: true },
      },
    },
  });
  if (!document?.presentation) return null;

  const { presentation, title, userId } = document;
  const content = presentation.content as {
    slides?: PlateSlide[];
    config?: Record<string, unknown>;
  } | null;
  const customization = getPresentationCustomization(
    presentation.customization,
  );
  const config = content?.config;
  const pageBackground = applyPageBackgroundToConfig(
    customization?.pageBackground,
    {
      backgroundOverride: config?.backgroundOverride,
      backgroundType: config?.backgroundType,
      backgroundGradient: config?.backgroundGradient,
      backgroundImageUrl: config?.backgroundImageUrl,
    },
  );
  const seen = new Set<string>();
  const slides = normalizePresentationSlides(content?.slides)
    .filter(isVisibleSlide)
    .map((slide) => {
      const id = seen.has(slide.id) ? nanoid() : slide.id;
      seen.add(id);
      return id === slide.id ? slide : { ...slide, id };
    });
  return {
    title,
    slides: rewriteImages(slides, userId, shareId),
    theme: presentation.theme,
    themeData: rewriteImages(
      getPresentationThemeCustomization(customization, presentation.theme),
      userId,
      shareId,
    ),
    pageBackground: rewriteImages(pageBackground, userId, shareId),
  };
}
