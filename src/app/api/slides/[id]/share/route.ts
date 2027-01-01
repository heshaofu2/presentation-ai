import { z } from "zod";

import {
  isPresentationShareId,
  presentationSharePath,
} from "@/lib/presentation/share-link";
import {
  getPresentationShareSettings,
  updatePresentationSharing,
} from "@/server/share/settings";
import {
  authorizeSlideEdit,
  slideJson as json,
  readBoundedBody,
} from "@/server/slide-request";

type Context = { params: Promise<{ id: string }> };
const mutation = z.union([
  z.object({ operation: z.enum(["enable", "disable"]) }).strict(),
  z
    .object({
      operation: z.literal("replace"),
      currentShareId: z.string().refine(isPresentationShareId),
    })
    .strict(),
]);

function settingsResponse(
  presentationId: string,
  result: Awaited<ReturnType<typeof getPresentationShareSettings>>,
) {
  if (!result.success)
    return json(
      { code: "NOT_FOUND", message: "No owned presentation with that ID." },
      404,
    );
  const { enabled, shareId } = result.settings;
  return json({
    presentationId,
    enabled,
    shareId,
    sharePath: enabled && shareId ? presentationSharePath(shareId) : null,
  });
}

export async function GET(request: Request, { params }: Context) {
  const user = await authorizeSlideEdit(request);
  if (user instanceof Response) return user;
  const { id } = await params;
  return settingsResponse(id, await getPresentationShareSettings(user.id, id));
}

export async function POST(request: Request, { params }: Context) {
  const user = await authorizeSlideEdit(request);
  if (user instanceof Response) return user;
  const { id } = await params;
  const body = await readBoundedBody(request, 1024);
  if (!body)
    return json(
      { code: "BODY_LIMIT", message: "Send up to 1 KiB of JSON." },
      413,
    );
  let raw: unknown;
  try {
    raw = JSON.parse(body.toString("utf8"));
  } catch {
    return json({ code: "INVALID_BODY", message: "Expected JSON." }, 400);
  }
  const input = mutation.safeParse(raw);
  if (!input.success)
    return json(
      { code: "INVALID_BODY", message: "Invalid sharing operation." },
      400,
    );
  const op = input.data;
  const result = await updatePresentationSharing(
    user.id,
    id,
    op.operation,
    op.operation === "replace" ? op.currentShareId : undefined,
  );
  if (!result.success && op.operation === "replace")
    return json(
      {
        code: "SHARE_CONFLICT",
        message: "Check the current share status before replacing the link.",
      },
      409,
    );
  return settingsResponse(id, result);
}
