import { type Prisma } from "@/prisma/client";
import { auth } from "@/server/auth";
import { db } from "@/server/db";

interface SessionIdentity {
  userId: string | null;
  userEmail: string | null;
}

export async function getSessionIdentity(): Promise<SessionIdentity> {
  const session = await auth();
  return {
    userId: session?.user.id ?? null,
    userEmail: session?.user.email ?? null,
  };
}

export function readableDocument(userId: string | null): Pick<Prisma.BaseDocumentWhereInput, "trashExpiresAt" | "OR"> {
  return {
    trashExpiresAt: null,
    OR: userId
      ? [{ userId }, { isPublic: true, presentationShareId: null }]
      : [],
  };
}

export async function canReadDocument(
  documentId: string,
  identity: SessionIdentity,
) {
  const document = await db.baseDocument.findUnique({
    where: { id: documentId, ...readableDocument(identity.userId) },
    select: { id: true },
  });
  return !!document;
}

export async function canEditDocument(
  documentId: string,
  identity: SessionIdentity,
) {
  const document = await db.baseDocument.findUnique({
    where: { id: documentId, trashExpiresAt: null },
    select: { userId: true },
  });

  if (!document) {
    return false;
  }

  return document.userId === identity.userId;
}

export async function getDocumentAccessForUser(
  documentId: string,
  userId: string | null,
  userEmail: string | null,
) {
  const identity = { userId, userEmail };
  const [canRead, canEdit] = await Promise.all([
    canReadDocument(documentId, identity),
    canEditDocument(documentId, identity),
  ]);

  return { canRead, canEdit };
}

export function readableTheme(userId?: string) {
  return { OR: [{ isPublic: true }, { isAdmin: true }, ...(userId ? [{ userId }] : [])] };
}
