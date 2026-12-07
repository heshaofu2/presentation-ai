import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";

import { getObjectStorage } from "@/server/object-storage";

const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const jpegSignature = Buffer.from([255, 216, 255]);

export const slideImageTypes = ["image/png", "image/jpeg", "image/webp"];

export function getSlideImageType(body: Buffer) {
  if (body.subarray(0, 8).equals(pngSignature)) return "image/png";
  if (body.subarray(0, 3).equals(jpegSignature)) return "image/jpeg";
  if (
    body.toString("ascii", 0, 4) === "RIFF" &&
    body.toString("ascii", 8, 12) === "WEBP"
  )
    return "image/webp";
  return null;
}

function slideImageKey(userId: string, assetId: string) {
  return `slide-images/${userId}/${assetId}`;
}

export function isMissingSlideImage(error: unknown) {
  return (
    error instanceof Error && ["NotFound", "NoSuchKey"].includes(error.name)
  );
}

export async function putSlideImage(
  userId: string,
  assetId: string,
  body: Buffer,
  type: string,
) {
  const storage = getObjectStorage();
  if (!storage) return false;
  await storage.client.send(
    new PutObjectCommand({
      Bucket: storage.bucket,
      Key: slideImageKey(userId, assetId),
      Body: body,
      ContentType: type,
    }),
  );
  return true;
}

export async function hasSlideImage(userId: string, assetId: string) {
  const storage = getObjectStorage();
  if (!storage) return false;
  try {
    await storage.client.send(
      new HeadObjectCommand({
        Bucket: storage.bucket,
        Key: slideImageKey(userId, assetId),
      }),
    );
    return true;
  } catch (error) {
    if (isMissingSlideImage(error)) return false;
    throw error;
  }
}

export async function getSlideImage(userId: string, assetId: string) {
  const storage = getObjectStorage();
  if (!storage) return null;
  return storage.client.send(
    new GetObjectCommand({
      Bucket: storage.bucket,
      Key: slideImageKey(userId, assetId),
    }),
  );
}
