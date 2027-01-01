"use server";

import { auth } from "@/server/auth";
import {
  getPresentationShareSettings as readSettings,
  type ShareOperation,
  updatePresentationSharing as updateSettings,
} from "@/server/share/settings";

export async function getPresentationShareSettings(id: string) {
  const session = await auth();
  if (!session?.user.id) return { success: false } as const;
  return readSettings(session.user.id, id);
}

export async function updatePresentationSharing(
  id: string,
  operation: ShareOperation,
  currentShareId?: string,
) {
  const session = await auth();
  if (!session?.user.id) return { success: false } as const;
  return updateSettings(session.user.id, id, operation, currentShareId);
}
