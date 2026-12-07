import { createHash } from "node:crypto";

import {
  getSlideImageUrl,
  slideImageOwnerId,
} from "@/lib/presentation/slide-image";
import { getSlideImageType, putSlideImage } from "@/server/slide-image-storage";
import {
  getSlidesToken,
  getSlidesUser,
  readBoundedBody,
} from "@/server/slide-request";

export async function POST(request: Request) {
  const token = getSlidesToken(request);
  const user = token ? await getSlidesUser(token) : null;
  if (!user || !slideImageOwnerId.test(user.id)) {
    return Response.json(
      { code: "AUTH_REQUIRED", message: "Sign in with a Slides CLI token." },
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
    if (await putSlideImage(user.id, assetId, body, type)) {
      return Response.json({
        assetId,
        url: getSlideImageUrl(user.id, assetId),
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
