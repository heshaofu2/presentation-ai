import { createHash } from "node:crypto";

import { db } from "@/server/db";

export function getSlidesToken(request: Request) {
  return /^Bearer (slides_(?:edit_)?[a-f0-9]{64})$/i.exec(
    request.headers.get("authorization") ?? "",
  )?.[1];
}

export function getSlidesUser(token: string) {
  return db.user.findUnique({
    where: {
      hasAccess: true,
      closedAt: null,
      slideImportTokenHash: createHash("sha256").update(token).digest("hex"),
    },
    select: { id: true },
  });
}

export async function readBoundedBody(request: Request, limit: number) {
  if (!request.body || Number(request.headers.get("content-length")) > limit)
    return null;

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks, size);
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
}
