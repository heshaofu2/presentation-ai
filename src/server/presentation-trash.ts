import { db } from "@/server/db";

export async function movePresentationsToTrash(userId: string, ids: string[]) {
  const trashExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  const { count } = await db.baseDocument.updateMany({
    where: {
      id: { in: ids },
      userId,
      type: "PRESENTATION",
      trashExpiresAt: null,
    },
    data: {
      trashExpiresAt,
      isPublic: false,
      presentationShareEnabled: false,
    },
  });
  return { count, trashExpiresAt };
}
