"use server";

import { logger } from "@/lib/observability/server/logger";
import { canEditDocument } from "@/server/share/authorization";
import { auth } from "@/server/auth";

export async function clearPresentationChat(presentationId: string) {
  const actionName = "presentation.clearPresentationChat.clearPresentationChat";
  const span = logger.startSpan(`notebook.server_action.${actionName}`, {
    attributes: {
      "allweone.scope": "notebook",
      "allweone.action.type": "server_action",
      "allweone.action.name": actionName,
    },
  });

  try {
    const session = await auth();
    if (!session?.user.aiEnabled || !(await canEditDocument(presentationId, {
      userId: session.user.id, userEmail: session.user.email ?? null,
    }))) {
      throw new Error("Unauthorized");
    }

    return { success: true };
  } catch (error) {
    span.error(error);
    throw error;
  } finally {
    span.end();
  }
}
