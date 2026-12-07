import { type PlateSlide } from "@/components/notebook/presentation/utils/parser";
import { type PresentationCustomization } from "@/lib/presentation/customization";
import { isPresentationAutoTheme } from "@/lib/presentation/theme-resolution";
import { getPresentationThumbnailUrl } from "@/lib/presentation/thumbnail";
import { db } from "@/server/db";
import { type InputJsonValue } from "@prisma/client/runtime/client";

export type NewPresentation = {
  content: {
    slides: PlateSlide[];
  };
  title: string;
  theme?: string;
  outline?: string[];
  imageSource?: string;
  presentationStyle?: string;
  customization?: PresentationCustomization;
  language?: string;
};

export function createUserPresentation(
  userId: string,
  {
    content,
    title,
    theme = "mystique",
    outline,
    imageSource,
    presentationStyle,
    customization,
    language,
  }: NewPresentation,
  receipt?: { requestKey: string; fingerprint: string; slideIds: string[] },
) {
  return db.baseDocument.create({
    data: {
      type: "PRESENTATION",
      documentType: "presentation",
      title: title || "Untitled Presentation",
      userId,
      slideImport: receipt ? { create: { ...receipt, userId } } : undefined,
      thumbnailUrl: getPresentationThumbnailUrl(content.slides) ?? undefined,
      presentation: {
        create: {
          content: content as unknown as InputJsonValue,
          ...(!isPresentationAutoTheme(theme) ? { theme } : {}),
          imageSource,
          presentationStyle,
          customization: customization as InputJsonValue | undefined,
          language,
          outline,
        },
      },
    },
    include: {
      presentation: true,
    },
  });
}
