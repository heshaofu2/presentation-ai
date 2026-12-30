"use server";

import { type PlateSlide } from "@/components/notebook/presentation/utils/parser";
import { type PresentationCustomization } from "@/lib/presentation/customization";
import { isVisibleSlide } from "@/lib/presentation/slide-visibility";
import { getPresentationSlidesFromContent } from "@/lib/presentation/thumbnail";
import { type Prisma } from "@/prisma/client";
import { auth } from "@/server/auth";
import { createUserPresentation, type NewPresentation } from "@/server/create-presentation";
import { db } from "@/server/db";
import { movePresentationsToTrash } from "@/server/presentation-trash";
import { readableDocument } from "@/server/share/authorization";
import { type InputJsonValue } from "@prisma/client/runtime/client";
import { notFound } from "next/navigation";

export type PresentationOwnerProfile = {
  id: string;
  image: string | null;
  name: string | null;
};

export async function createPresentation(input: NewPresentation) {
  const session = await auth();
  if (!session?.user) {
    throw new Error("Unauthorized");
  }

  try {
    const presentation = await createUserPresentation(session.user.id, input);

    return {
      success: true,
      message: "Presentation created successfully",
      presentation,
    };
  } catch (error) {
    console.error(error);
    return {
      success: false,
      message: "Failed to create presentation",
    };
  }
}

export async function createEmptyPresentation({
  title,
  theme = "mystique",
  language = "en-US",
  customization,
}: {
  title: string;
  theme?: string;
  language?: string;
  customization?: PresentationCustomization;
}) {
  return createPresentation({
    content: { slides: [] },
    title,
    theme,
    language,
    customization,
  });
}

export async function createBlankPresentation(
  title: string,
  theme = "mystique",
  language = "en-US",
) {
  const blankSlide: PlateSlide = {
    content: [
      {
        type: "h1",
        children: [{ text: "" }],
      },
    ],
    id: crypto.randomUUID(),
    alignment: "center",
  };

  return createPresentation({
    content: { slides: [blankSlide] },
    title,
    theme,
    language,
  });
}

export async function getPresentationOwner(id: string): Promise<
  | {
      success: true;
      owner: PresentationOwnerProfile;
    }
  | {
      success: false;
      message: string;
    }
> {
  const session = await auth();

  const presentation = await db.baseDocument.findUnique({
    where: { id, ...readableDocument(session?.user.id ?? null) },
    select: {
      user: {
        select: {
          id: true,
          image: true,
          name: true,
        },
      },
    },
  });

  if (!presentation) {
    return {
      success: false,
      message: "Presentation not found",
    };
  }

  return {
    success: true,
    owner: presentation.user,
  };
}

export async function deletePresentation(id: string) {
  return deletePresentations([id]);
}

export async function deletePresentations(ids: string[]) {
  const session = await auth();
  if (!session?.user) {
    throw new Error("Unauthorized");
  }

  try {
    if (!Array.isArray(ids) || !ids.length || ids.some((id) => typeof id !== "string" || !id)) {
      return { success: false, message: "Invalid presentation IDs" };
    }
    const { count } = await movePresentationsToTrash(session.user.id, ids);

    return {
      success: count > 0,
      message: count ? "Moved to Trash" : "Presentation not found",
    };
  } catch (error) {
    console.error("Failed to move presentations to Trash:", error);
    return {
      success: false,
      message: "Failed to move presentations to Trash",
    };
  }
}

export async function fetchPresentationTrash() {
  const session = await auth();
  if (!session?.user.id) throw new Error("Unauthorized");

  return db.baseDocument.findMany({
    where: {
      userId: session.user.id,
      type: "PRESENTATION",
      trashExpiresAt: { gt: new Date() },
    },
    select: { id: true, title: true, trashExpiresAt: true },
    orderBy: { trashExpiresAt: "desc" },
  });
}

export async function restorePresentation(id: string) {
  const session = await auth();
  if (!session?.user.id) throw new Error("Unauthorized");
  if (typeof id !== "string" || !id) return false;

  const now = new Date();
  const result = await db.baseDocument.updateMany({
    where: {
      id,
      userId: session.user.id,
      type: "PRESENTATION",
      trashExpiresAt: { gt: now },
    },
    // Invalidate pending saves from tabs opened before the move to Trash.
    data: { trashExpiresAt: null, isPublic: false, presentationShareEnabled: false, editedAt: now },
  });
  return result.count === 1;
}

// Legacy public documents also support read-only viewing and duplication.
function filterHiddenSlidesForViewer(
  document: {
    userId: string;
    thumbnailUrl: string | null;
    presentation: { content: Prisma.JsonValue; outline: string[] } | null;
  },
  userId: string | undefined,
) {
  const presentation = document.presentation;
  if (!presentation || document.userId === userId) return;

  const content = presentation.content as Prisma.JsonObject;
  const slides = getPresentationSlidesFromContent(content);
  const visible = slides.filter(isVisibleSlide);
  if (visible.length === slides.length) return;

  // The original cover and generation data may also contain hidden content.
  document.thumbnailUrl = null;
  Object.assign(presentation, {
    content: { ...content, slides: visible },
    outline: [],
    prompt: null,
    searchResults: null,
    toolCalls: null,
    selectedChunks: null,
  });
}

export async function getPresentation(id: string) {
  const session = await auth();
  try {
    const presentation = await db.baseDocument.findUnique({
      where: { id, ...readableDocument(session?.user.id ?? null) },
      include: {
        presentation: true,
        favorites: session?.user.id
          ? {
              where: { userId: session.user.id },
              select: { id: true },
            }
          : false,
      },
    });

    if (!presentation) {
      notFound();
    }

    filterHiddenSlidesForViewer(presentation, session?.user.id);
    return {
      success: true,
      presentation,
      canEdit: presentation.userId === session?.user.id,
    };
  } catch (error) {
    console.error(error);
    return {
      success: false,
      message: "Failed to fetch presentation",
    };
  }
}

export async function getPresentationContent(id: string) {
  const session = await auth();

  try {
    const presentation = await db.baseDocument.findUnique({
      where: { id, ...readableDocument(session?.user.id ?? null) },
      include: {
        presentation: {
          select: {
            id: true,
            content: true,
            theme: true,
            outline: true,
            customization: true,
          },
        },
      },
    });

    if (!presentation) {
      return {
        success: false,
        message: "Presentation not found",
      };
    }

    filterHiddenSlidesForViewer(presentation, session?.user.id);
    return {
      success: true,
      presentation: presentation.presentation,
    };
  } catch (error) {
    console.error(error);
    return {
      success: false,
      message: "Failed to fetch presentation",
    };
  }
}

export async function duplicatePresentation(id: string, newTitle?: string) {
  const session = await auth();
  if (!session?.user) {
    throw new Error("Unauthorized");
  }

  try {
    const original = await db.baseDocument.findUnique({
      where: { id, ...readableDocument(session.user.id) },
      include: {
        presentation: true,
      },
    });

    if (!original?.presentation) {
      return {
        success: false,
        message: "Original presentation not found",
      };
    }

    filterHiddenSlidesForViewer(original, session.user.id);
    const duplicated = await db.baseDocument.create({
      data: {
        type: "PRESENTATION",
        documentType: "presentation",
        title: newTitle ?? `(Copy) ${original.title}`,
        userId: session.user.id,
        thumbnailUrl: original.thumbnailUrl,
        presentation: {
          create: {
            content: original.presentation.content as unknown as InputJsonValue,
            theme: original.presentation.theme,
            customization:
              (original.presentation.customization as InputJsonValue) ??
              undefined,
            searchResults:
              (original.presentation.searchResults as InputJsonValue) ??
              undefined,
            toolCalls:
              (original.presentation.toolCalls as InputJsonValue) ?? undefined,
            selectedChunks:
              (original.presentation.selectedChunks as InputJsonValue) ??
              undefined,
          },
        },
      },
      include: {
        presentation: true,
      },
    });

    return {
      success: true,
      message: "Presentation duplicated successfully",
      presentation: duplicated,
    };
  } catch (error) {
    console.error(error);
    return {
      success: false,
      message: "Failed to duplicate presentation",
    };
  }
}
