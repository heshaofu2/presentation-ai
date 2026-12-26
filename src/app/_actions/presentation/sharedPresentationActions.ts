"use server";

import {
  isPresentationShareId,
  newPresentationShareId,
} from "@/lib/presentation/share-link";
import { auth } from "@/server/auth";
import { db } from "@/server/db";

type ShareSettings = { shareId: string | null; enabled: boolean };
type ShareResult =
  | { success: true; settings: ShareSettings }
  | { success: false };
type ShareOperation = "enable" | "disable" | "replace";

export async function getPresentationShareSettings(
  id: string,
): Promise<ShareResult> {
  const session = await auth();
  if (!session?.user.id || typeof id !== "string" || !id)
    return { success: false };

  const doc = await db.baseDocument.findUnique({
    where: {
      id,
      userId: session.user.id,
      type: "PRESENTATION",
      trashExpiresAt: null,
    },
    select: { presentationShareEnabled: true, presentationShareId: true },
  });

  return doc
    ? {
        success: true,
        settings: {
          shareId: doc.presentationShareId,
          enabled: doc.presentationShareEnabled,
        },
      }
    : { success: false };
}

export async function updatePresentationSharing(
  id: string,
  operation: ShareOperation,
  currentShareId?: string,
): Promise<ShareResult> {
  const session = await auth();
  if (!session?.user.id || typeof id !== "string" || !id)
    return { success: false };
  if (
    operation !== "enable" &&
    operation !== "disable" &&
    operation !== "replace"
  ) {
    return { success: false };
  }
  if (
    operation === "replace" &&
    (typeof currentShareId !== "string" ||
      !isPresentationShareId(currentShareId))
  ) {
    return { success: false };
  }

  const newId = operation === "disable" ? null : newPresentationShareId();
  // Resolve concurrent enables and stale replacements against the same row being updated.
  const [settings] = await db.$queryRaw<ShareSettings[]>`
    UPDATE "BaseDocument"
    SET "presentationShareId" = CASE
          WHEN ${operation} = 'replace' THEN ${newId}::text
          ELSE COALESCE("presentationShareId", ${newId}::text)
        END,
        "presentationShareEnabled" = CASE
          WHEN ${operation} = 'replace' THEN "presentationShareEnabled"
          ELSE ${operation === "enable"}
        END,
        "isPublic" = FALSE
    WHERE id = ${id}
      AND "userId" = ${session.user.id}
      AND type = 'PRESENTATION'
      AND "trashExpiresAt" IS NULL
      AND (${operation} <> 'replace' OR "presentationShareId" = ${currentShareId ?? null}::text)
    RETURNING "presentationShareId" AS "shareId", "presentationShareEnabled" AS enabled
  `;
  return settings ? { success: true, settings } : { success: false };
}
