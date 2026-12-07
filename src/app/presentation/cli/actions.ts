"use server";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { createHash, randomBytes } from "node:crypto";

async function currentUserId() {
  const session = await auth();
  if (!session?.user?.id)
    throw new Error("Sign in to manage your Slides CLI token.");
  return session.user.id;
}
export async function issueToken() {
  const id = await currentUserId();
  const token = "slides_" + randomBytes(32).toString("hex");
  await db.user.update({
    where: { id },
    data: {
      slideImportTokenHash: createHash("sha256").update(token).digest("hex"),
    },
    select: { id: true },
  });
  return token;
}
export async function revokeToken() {
  const id = await currentUserId();
  await db.user.update({
    where: { id },
    data: { slideImportTokenHash: null },
    select: { id: true },
  });
}
