import { createHash } from "node:crypto";
import { z } from "zod";
import type { InputJsonValue } from "@prisma/client/runtime/client";
import { db } from "@/server/db";
import { auth } from "@/server/auth";
import { getPresentationThumbnailUrl } from "@/lib/presentation/thumbnail";
import { isPresentationAutoTheme } from "@/lib/presentation/theme-resolution";
import type { PresentationPatch } from "@/lib/presentation/save-types";

const object = z.object({}).passthrough();
const patchSchema = z
  .object({
    content: z
      .object({
        slides: z.array(
          z.object({ id: z.string(), content: z.array(object) }).passthrough(),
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

const envelope = z.object({
  expected: z.string().datetime(),
  requestId: z.string().uuid(),
  patch: patchSchema,
});

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const userId = (await auth())?.user?.id;
  if (!userId)
    return Response.json({ message: "请重新登录后重试。" }, { status: 401 });
  if (
    request.headers.get("sec-fetch-site") === "cross-site" ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return Response.json({ message: "无效的保存请求。" }, { status: 400 });
  const parsed = envelope.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return Response.json({ message: "保存内容或版本无效。" }, { status: 400 });
  const { expected, requestId, patch } = parsed.data;
  const fingerprint = createHash("sha256")
    .update(JSON.stringify([expected, patch]))
    .digest("hex");
  try {
    const result = await db.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ editedAt: Date }[]>`
        SELECT "editedAt" FROM "BaseDocument" WHERE id = ${id} AND "userId" = ${userId} FOR UPDATE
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
              theme:
                theme && !isPresentationAutoTheme(theme) ? theme : undefined,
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
    });
    console.info("presentation.save", {
      id,
      requestId,
      expected,
      status: result.status,
      version: result.version,
    });
    return Response.json(result, { status: result.status });
  } catch {
    console.error("presentation.save", {
      id,
      requestId,
      expected,
      status: 500,
    });
    return Response.json({ message: "保存失败，请重试。" }, { status: 500 });
  }
}
