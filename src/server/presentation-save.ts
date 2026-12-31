import { type Prisma } from "@/prisma/client";
import { db } from "@/server/db";
import { type InputJsonValue } from "@prisma/client/runtime/client";
import { createHash } from "node:crypto";
import { z } from "zod";

import { type PresentationPatch } from "@/lib/presentation/save-types";
import { isPresentationAutoTheme } from "@/lib/presentation/theme-resolution";
import { getPresentationThumbnailUrl } from "@/lib/presentation/thumbnail";

const object = z.object({}).passthrough();
export const patchSchema = z
  .object({
    content: z
      .object({
        slides: z.array(
          z
            .object({
              id: z.string(),
              hidden: z.boolean().optional(),
              content: z.array(object),
            })
            .passthrough(),
        ),
        config: object.optional(),
      })
      .optional(),
    title: z.string().optional(),
    prompt: z.string().optional(),
    theme: z.string().optional(),
    outline: z.array(z.string()).optional(),
    searchResults: z.array(object).optional(),
    toolCalls: z.array(object).optional(),
    selectedChunks: z.array(object).optional(),
    imageSource: z.string().optional(),
    presentationStyle: z.string().optional(),
    customization: object.optional(),
    language: z.string().optional(),
    thumbnailUrl: z.string().nullable().optional(),
  })
  .strict()
  .refine((patch) => Object.keys(patch).length > 0);

// Resolve partial edits against the locked snapshot, only after checking retries and version.
export async function savePresentationVersion(
  id: string,
  userId: string,
  expected: string,
  requestId: string,
  input: unknown,
  resolvePatch: (content: unknown) => z.infer<typeof patchSchema>,
  transaction?: Prisma.TransactionClient,
) {
  const fingerprint = createHash("sha256")
    .update(JSON.stringify([expected, input]))
    .digest("hex");
  const commit = async (tx: Prisma.TransactionClient) => {
    const rows = await tx.$queryRaw<{ editedAt: Date }[]>`
        SELECT "editedAt" FROM "BaseDocument" WHERE id = ${id} AND "userId" = ${userId}
          AND "trashExpiresAt" IS NULL FOR UPDATE
      `;
    const current = rows[0]?.editedAt;
    if (!current) return { status: 403, message: "没有编辑权限。" };
    const receipt = await tx.presentationRevision.findUnique({
      where: { documentId_requestId: { documentId: id, requestId } },
      select: { committedAt: true, fingerprint: true },
    });
    if (receipt && receipt.fingerprint === fingerprint)
      return { status: 200, version: receipt.committedAt, current };
    if (receipt || current.getTime() !== Date.parse(expected))
      return {
        status: 409,
        message: "文稿已在其他页面更新，请刷新后继续编辑。",
      };
    const before = await tx.baseDocument.findUniqueOrThrow({
      where: { id },
      select: { title: true, thumbnailUrl: true, presentation: true },
    });
    if (!before.presentation) return { status: 404, message: "文稿不存在。" };
    const patch = resolvePatch(before.presentation.content);
    const version = new Date(Math.max(Date.now(), current.getTime() + 1));
    const {
      title,
      thumbnailUrl,
      theme,
      content,
      customization,
      searchResults,
      toolCalls,
      selectedChunks,
      ...rest
    } = patch;
    await tx.$queryRaw`SELECT set_config('presentation.versioned_save', 'on', true)`;
    await tx.baseDocument.update({
      where: { id },
      data: {
        editedAt: version,
        title,
        thumbnailUrl: content
          ? getPresentationThumbnailUrl(
              content.slides as NonNullable<
                PresentationPatch["content"]
              >["slides"],
            )
          : thumbnailUrl,
        presentation: {
          update: {
            ...rest,
            theme: theme && !isPresentationAutoTheme(theme) ? theme : undefined,
            content: content
              ? ({
                  ...(before.presentation.content as Record<
                    string,
                    InputJsonValue
                  >),
                  ...content,
                } as InputJsonValue)
              : undefined,
            customization: customization as InputJsonValue | undefined,
            searchResults: searchResults as InputJsonValue | undefined,
            toolCalls: toolCalls as InputJsonValue | undefined,
            selectedChunks: selectedChunks as InputJsonValue | undefined,
          },
        },
      },
    });
    await tx.presentationRevision.create({
      data: {
        documentId: id,
        requestId,
        fingerprint,
        previousAt: current,
        committedAt: version,
        snapshot: before as InputJsonValue,
      },
    });
    return { status: 200, version, current: version };
  };
  return transaction ? commit(transaction) : db.$transaction(commit);
}
