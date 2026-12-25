"use server";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { createHash, randomBytes } from "node:crypto";

async function currentUser() {
  const session = await auth();
  if (!session?.user?.id)
    throw new Error("Sign in to manage your Slides CLI token.");
  return { id: session.user.id, sessionVersion: session.user.sessionVersion, hasAccess: true };
}
export async function issueToken(allowEdit = false) {
  const where = await currentUser();
  const token =
    (allowEdit === true ? "slides_edit_" : "slides_") +
    randomBytes(32).toString("hex");
  await db.user.update({
    where,
    data: {
      slideImportTokenHash: createHash("sha256").update(token).digest("hex"),
    },
    select: { id: true },
  });
  return token;
}
export async function revokeToken() {
  const where = await currentUser();
  await db.user.update({
    where,
    data: { slideImportTokenHash: null },
    select: { id: true },
  });
}
