import { componentDocs } from "@/components/notebook/presentation/editor/component-dsl";
import { SlideInputError } from "@/lib/presentation/import-dsl";
import {
  describeSlide,
  prepareSlideEdit,
  readSlides,
  slideMutation,
  slideSummary,
} from "@/lib/presentation/slide-edit";
import { db } from "@/server/db";
import { savePresentationVersion } from "@/server/presentation-save";
import { movePresentationsToTrash } from "@/server/presentation-trash";
import { hasSlideImage } from "@/server/slide-image-storage";
import {
  getSlidesToken,
  getSlidesUser,
  readBoundedBody,
} from "@/server/slide-request";

type Context = { params: Promise<{ id: string }> };
function json(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
async function authorize(request: Request) {
  const token = getSlidesToken(request);
  const user = token && (await getSlidesUser(token));
  if (!user)
    return json(
      { code: "INVALID_TOKEN", message: "Sign in with a CLI token." },
      401,
    );
  if (!token.startsWith("slides_edit_"))
    return json(
      {
        code: "EDIT_SCOPE_REQUIRED",
        message:
          "Enable reading and editing at /presentation/cli and run slides login again.",
      },
      403,
    );
  return user;
}
function failure(error: unknown) {
  if (error instanceof SlideInputError)
    return json(
      { code: error.code, message: error.message, path: error.path },
      422,
    );
  console.error(
    "Slides edit failed",
    error instanceof Error ? error.name : "unknown",
  );
  return json(
    { code: "EDIT_FAILED", message: "Retry with the same request ID." },
    500,
  );
}
export async function GET(request: Request, { params }: Context) {
  try {
    const user = await authorize(request);
    if (user instanceof Response) return user;
    const { id } = await params;
    // A single snapshot binds positional slots and slide order to the returned version.
    const [doc] = await db.$queryRaw<
      { title: string; editedAt: Date; content: unknown }[]
    >`
      SELECT b.title,b."editedAt",p.content FROM "BaseDocument" b
      JOIN "Presentation" p ON p.id=b.id WHERE b.id=${id} AND b."userId"=${user.id}
        AND b."trashExpiresAt" IS NULL
    `;
    if (!doc)
      return json(
        { code: "NOT_FOUND", message: "No owned presentation with that ID." },
        404,
      );
    const slides = readSlides(doc.content);
    const info = {
      presentationId: id,
      editUrl: "/presentation/" + id,
      title: doc.title,
      version: doc.editedAt,
      pageCount: slides.length,
    };
    const slideId = new URL(request.url).searchParams.get("slide");
    if (slideId === null)
      return json({ ...info, slides: slides.map(slideSummary), dsl: componentDocs() });
    const index = slides.findIndex((s) => s.id === slideId);
    const slide = slides[index];
    if (!slide)
      return json(
        { code: "SLIDE_NOT_FOUND", message: "Read the latest slide list." },
        404,
      );
    return json({
      ...info,
      page: index + 1,
      slide,
      fields: describeSlide(slide),
    });
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    const user = await authorize(request);
    if (user instanceof Response) return user;
    const { id } = await params;
    const body = await readBoundedBody(request, 1024 * 1024);
    if (!body)
      return json(
        { code: "BODY_LIMIT", message: "Send up to 1 MiB of JSON." },
        413,
      );
    let raw: unknown;
    try {
      raw = JSON.parse(body.toString("utf8"));
    } catch {
      return json({ code: "INVALID_BODY", message: "Expected JSON." }, 400);
    }
    const parsed = slideMutation.safeParse(raw);
    if (!parsed.success)
      return json(
        {
          code: "INVALID_BODY",
          message: parsed.error.issues
            .map((i) => i.path.join(".") + " " + i.message)
            .join(", "),
        },
        400,
      );
    const { expected, requestId, slideId, operation } = parsed.data;
    const { assets, apply, insertedSlideIds } = prepareSlideEdit(
      parsed.data,
      user.id,
    );
    const found = await Promise.all(
      assets.map((asset) => hasSlideImage(user.id, asset)),
    );
    if (found.includes(false))
      return json(
        {
          code: "IMAGE_NOT_FOUND",
          message: "Upload the image with this account first.",
        },
        422,
      );
    const saved = await savePresentationVersion(
      id,
      user.id,
      expected,
      requestId,
      { slideId, operation },
      apply,
    );
    if (saved.status !== 200)
      return json(
        {
          code: saved.status === 409 ? "VERSION_CONFLICT" : "NOT_EDITABLE",
          message: saved.message,
        },
        saved.status,
      );
    return json({
      presentationId: id,
      editUrl: "/presentation/" + id,
      slideId,
      insertedSlideIds,
      version: saved.version,
      current: saved.current,
      requestId,
    });
  } catch (error) {
    return failure(error);
  }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    const user = await authorize(request);
    if (user instanceof Response) return user;
    const { id } = await params;
    const { count, trashExpiresAt } = await movePresentationsToTrash(user.id, [
      id,
    ]);
    if (count > 0) return json({ presentationId: id, trashExpiresAt });

    const trashed = await db.baseDocument.findFirst({
      where: {
        id,
        userId: user.id,
        type: "PRESENTATION",
        trashExpiresAt: { gt: new Date() },
      },
      select: { trashExpiresAt: true },
    });
    if (trashed) return json({ presentationId: id, ...trashed });
    return json(
      { code: "NOT_FOUND", message: "No owned presentation with that ID." },
      404,
    );
  } catch (error) {
    console.error(
      "Slides trash failed",
      error instanceof Error ? error.name : "unknown",
    );
    return json(
      { code: "TRASH_FAILED", message: "Failed to move presentation to Trash." },
      500,
    );
  }
}
