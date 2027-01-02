import sharp from "sharp";

import {
  getSlideImageUrl,
  slideImageId,
  slideImageOwnerId,
} from "@/lib/presentation/slide-image";
import { isPresentationShareId } from "@/lib/presentation/share-link";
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

async function mobilePreview(original: Uint8Array) {
  const maxEdge = 1280;
  try {
    const image = sharp(original, { limitInputPixels: 40_000_000 });
    const { width, height, pages } = await image.metadata();
    if ((pages ?? 1) > 1 || Math.max(width, height) <= maxEdge) return original;
    return await image
      .autoOrient()
      .resize(maxEdge, maxEdge, { fit: "inside", withoutEnlargement: true })
      .toBuffer();
  } catch {
    // Keep the authorized original when a preview cannot be decoded.
    return original;
  }
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ ownerId: string; assetId: string }> },
) {
  const { ownerId, assetId } = await params;
  if (!slideImageOwnerId.test(ownerId) || !slideImageId.test(assetId)) {
    return new Response(null, { status: 404, headers });
  }

  const query = new URL(request.url).searchParams;
  const shareId = query.get("share");
  if (shareId !== null && !isPresentationShareId(shareId)) {
    return new Response(null, { status: 404, headers });
  }

  const userId = shareId === null ? (await getSessionIdentity()).userId : null;
  if (shareId === null && !userId) return new Response(null, { status: 404, headers });

  if (shareId !== null || userId !== ownerId) {
    const url = getSlideImageUrl(ownerId, assetId);
    const matches = await db.$queryRaw<{ found: number }[]>`
      SELECT 1 AS found
      FROM "BaseDocument" document
      JOIN "Presentation" presentation ON presentation.id = document.id
      CROSS JOIN LATERAL (
        SELECT jsonb_path_query_array(
          presentation.content, 'lax $.slides[*] ? (!exists(@.hidden) || @.hidden != true)'
        ) AS slides
      ) visible
      WHERE document."userId" = ${ownerId}
        AND document."trashExpiresAt" IS NULL
        AND document."presentationShareId" IS NOT DISTINCT FROM ${shareId}::text
        AND CASE WHEN ${shareId}::text IS NULL THEN document."isPublic" AND jsonb_path_exists(
          visible.slides,
          'lax $[*].** ? (@.url == $url)',
          jsonb_build_object('url', ${url}::text),
          true
        ) ELSE document."presentationShareEnabled" AND jsonb_path_exists(
          jsonb_build_array(
            visible.slides,
            presentation.content->'config'->'backgroundImageUrl',
            presentation.customization->'pageBackground'->'imageUrl',
            presentation.customization->'themeData'->'background'->'imageUrl',
            presentation.customization->'themeDataByTheme'->presentation.theme->'background'->'imageUrl'
          ),
          'lax $.** ? (@ == $url)',
          jsonb_build_object('url', ${url}::text),
          true
        ) END
      LIMIT 1
    `;
    if (!matches.length) return new Response(null, { status: 404, headers });
  }

  try {
    const result = await getSlideImage(ownerId, assetId);
    if (!result?.Body || !slideImageTypes.includes(result.ContentType ?? "")) {
      return new Response(null, { status: 404, headers });
    }
    if (query.get("size") === "mobile") {
      const body = await mobilePreview(await result.Body.transformToByteArray());
      return new Response(new Uint8Array(body), {
        headers: { ...headers, "Content-Type": result.ContentType! },
      });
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
