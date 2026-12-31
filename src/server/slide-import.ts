import { componentDocs, MAX_IMPORT_PAGES } from "@/components/notebook/presentation/editor/component-dsl";
import { importSlideXml, SlideInputError } from "@/lib/presentation/import-dsl";
import { createUserPresentation } from "@/server/create-presentation";
import { db } from "@/server/db";
import { hasSlideImage } from "@/server/slide-image-storage";
import {
  getSlidesToken,
  getSlidesUser,
  readBoundedBody,
} from "@/server/slide-request";
import { createHash } from "node:crypto";
import { z } from "zod";

const sha256 = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const validation = z
  .object({
    xml: z.string().min(1),
    pages: z.number().int().min(1).max(MAX_IMPORT_PAGES).optional(),
    requireH1: z.boolean().optional(),
  })
  .strict();
const creation = validation.extend({
  title: z.string().trim().min(1).max(300),
  language: z.string().trim().min(1).max(35).default("zh"),
  theme: z.string().trim().min(1).max(100).default("mystique"),
});

function error(status: number, code: string, message: string) {
  return Response.json({ code, message }, { status });
}

async function readBody(request: Request) {
  if (!request.body)
    throw new SlideInputError("INVALID_BODY", "Expected a JSON object.");
  const body = await readBoundedBody(request, 1024 * 1024);
  if (!body) throw new SlideInputError("BODY_LIMIT", "Request exceeds 1 MiB.");
  try {
    return JSON.parse(body.toString("utf8")) as unknown;
  } catch {
    throw new SlideInputError("INVALID_BODY", "Expected JSON.");
  }
}

export async function slideImport(request: Request, create: boolean) {
  const token = getSlidesToken(request);
  if (!token)
    return error(401, "AUTH_REQUIRED", "Sign in with a CLI token.");
  const user = await getSlidesUser(token);
  if (!user)
    return error(
      401,
      "INVALID_TOKEN",
      "The CLI token is invalid or revoked.",
    );
  try {
    const raw = await readBody(request);
    const input = (create ? creation : validation).parse(raw);
    const images = { ownerId: user.id, pages: new Map<string, number>() };
    const slides = importSlideXml(
      input.xml,
      input.pages,
      input.requireH1,
      images,
    );
    await Promise.all(
      [...images.pages].map(async ([assetId, page]) => {
        if (!(await hasSlideImage(user.id, assetId))) {
          throw new SlideInputError(
            "IMAGE_NOT_FOUND",
            "Upload this image with the current account first.",
            page,
            "SECTION/IMG",
          );
        }
      }),
    );
    const slideIds = slides.map((slide) => slide.id);
    if (!create)
      return Response.json({ pageCount: slides.length, slideIds, dsl: componentDocs() });
    const { title, language, theme } = creation.parse(raw);
    const requestKey = request.headers.get("idempotency-key") ?? "";
    if (!/^[\w-]{1,128}$/.test(requestKey))
      return error(400, "REQUEST_KEY_REQUIRED", "Supply an Idempotency-Key.");
    const fingerprint = sha256(
      JSON.stringify([title, language, theme, input.xml, input.pages]),
    );
    const key = { userId: user.id, requestKey };
    const findReceipt = () =>
      db.slideImport.findUnique({
        where: { userId_requestKey: key },
        include: { document: { select: { trashExpiresAt: true } } },
      });
    function result(documentId: string, ids: string[], status: number) {
      return Response.json(
        {
          presentationId: documentId,
          editUrl: "/presentation/" + documentId,
          pageCount: ids.length,
          slideIds: ids,
        },
        { status },
      );
    }
    function replay(receipt: {
      documentId: string;
      fingerprint: string;
      slideIds: string[];
      document: { trashExpiresAt: Date | null };
    }) {
      if (receipt.document.trashExpiresAt)
        return error(409, "IN_TRASH", "Restore the presentation from Trash or use a new request key.");
      return receipt.fingerprint === fingerprint
        ? result(receipt.documentId, receipt.slideIds, 200)
        : error(
            409,
            "REQUEST_KEY_CONFLICT",
            "This request key was used with different content.",
          );
    }
    const original = await findReceipt();
    if (original) return replay(original);
    try {
      const doc = await createUserPresentation(
        user.id,
        { title, language, theme, content: { slides } },
        { requestKey, fingerprint, slideIds },
      );
      return result(doc.id, slideIds, 201);
    } catch (cause) {
      if (
        cause &&
        typeof cause === "object" &&
        "code" in cause &&
        cause.code === "P2002"
      ) {
        const receipt = await findReceipt();
        if (receipt) return replay(receipt);
      }
      throw cause;
    }
  } catch (cause) {
    if (cause instanceof SlideInputError)
      return Response.json(
        {
          code: cause.code,
          message: cause.message,
          slide: cause.slide || undefined,
          path: cause.path || undefined,
          dsl: create ? undefined : componentDocs(cause.path.split("/").filter(Boolean)),
        },
        { status: cause.code === "BODY_LIMIT" ? 413 : 422 },
      );
    if (cause instanceof z.ZodError)
      return error(
        400,
        "INVALID_BODY",
        cause.issues.map((i) => i.path.join(".") + " " + i.message).join(", "),
      );
    console.error(
      "Slide import failed",
      cause instanceof Error ? cause.name : "Unknown error",
    );
    return error(
      500,
      "IMPORT_FAILED",
      "Unable to complete this import. Retry with the same request key.",
    );
  }
}
