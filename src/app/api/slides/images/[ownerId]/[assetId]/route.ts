import {
  getSlideImageUrl,
  slideImageId,
  slideImageOwnerId,
} from "@/lib/presentation/slide-image";
import { db } from "@/server/db";
import { getSessionIdentity } from "@/server/share/authorization";
import {
  getSlideImage,
  isMissingSlideImage,
  slideImageTypes,
} from "@/server/slide-image-storage";

const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ ownerId: string; assetId: string }> },
) {
  const { ownerId, assetId } = await params;
  if (!slideImageOwnerId.test(ownerId) || !slideImageId.test(assetId)) {
    return new Response(null, { status: 404, headers });
  }

  const { userId } = await getSessionIdentity();
  if (userId !== ownerId) {
    const url = getSlideImageUrl(ownerId, assetId);
    const matches = await db.$queryRaw<{ found: number }[]>`
      SELECT 1 AS found
      FROM "BaseDocument" document
      JOIN "Presentation" presentation ON presentation.id = document.id
      WHERE document."userId" = ${ownerId}
        AND document."isPublic" AND document."trashExpiresAt" IS NULL
        AND jsonb_path_exists(
          presentation.content,
          'lax $.slides[*].** ? (@.url == $url)',
          jsonb_build_object('url', ${url}::text),
          true
        )
      LIMIT 1
    `;
    if (!matches.length) return new Response(null, { status: 404, headers });
  }

  try {
    const result = await getSlideImage(ownerId, assetId);
    if (!result?.Body || !slideImageTypes.includes(result.ContentType ?? "")) {
      return new Response(null, { status: 404, headers });
    }
    return new Response(result.Body.transformToWebStream(), {
      headers: { ...headers, "Content-Type": result.ContentType! },
    });
  } catch (error) {
    return new Response(null, {
      status: isMissingSlideImage(error) ? 404 : 502,
      headers,
    });
  }
}
