import { createHash } from "node:crypto";

import {
  getSlideImageUrl,
  slideImageOwnerId,
} from "@/lib/presentation/slide-image";
import { getSessionIdentity } from "@/server/share/authorization";
import { getSlideImageType, putSlideImage } from "@/server/slide-image-storage";
import {
  getSlidesToken,
  getSlidesUser,
  readBoundedBody,
} from "@/server/slide-request";

export async function POST(request: Request) {
  const token = getSlidesToken(request);
  // Browser uploads require a custom header. Cross-origin forms cannot set it.
  const userId = request.headers.has("authorization")
    ? token && (await getSlidesUser(token))?.id
    : request.headers.get("x-slide-upload") === "1"
      ? (await getSessionIdentity()).userId
      : null;
  if (!userId || !slideImageOwnerId.test(userId)) {
    return Response.json(
      { code: "AUTH_REQUIRED", message: "Sign in to upload a slide image." },
      { status: 401 },
    );
  }
  const body = await readBoundedBody(request, 8 * 1024 * 1024);
  if (!body) {
    return Response.json(
      { code: "IMAGE_SIZE", message: "Send an image of at most 8 MiB." },
      { status: 413 },
    );
  }

  const type = getSlideImageType(body);
  if (!type) {
    return Response.json(
      { code: "INVALID_IMAGE", message: "Upload a PNG, JPEG, or WebP image." },
      { status: 415 },
    );
  }

  const assetId = createHash("sha256").update(body).digest("hex");
  try {
    if (await putSlideImage(userId, assetId, body, type)) {
      return Response.json({
        assetId,
        url: getSlideImageUrl(userId, assetId),
        contentType: type,
      });
    }
  } catch {
    return Response.json(
      {
        code: "IMAGE_UPLOAD_FAILED",
        message: "Unable to write image storage. Retry this upload.",
      },
      { status: 502 },
    );
  }
  return Response.json(
    {
      code: "IMAGE_STORAGE_UNAVAILABLE",
      message: "Slides image storage is unavailable.",
    },
    { status: 503 },
  );
}
