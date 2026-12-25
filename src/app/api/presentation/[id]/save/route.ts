import { auth } from "@/server/auth";
import {
  patchSchema,
  savePresentationVersion,
} from "@/server/presentation-save";
import { z } from "zod";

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
  try {
    const result = await savePresentationVersion(
      id,
      userId,
      expected,
      requestId,
      patch,
      () => patch,
    );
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
