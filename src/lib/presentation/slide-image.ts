export const slideImageId = /^[a-f0-9]{64}$/;
export const slideImageOwnerId = /^[a-zA-Z0-9_-]{1,100}$/;

export function getSlideImageUrl(userId: string, assetId: string) {
  return `/api/slides/images/${userId}/${assetId}`;
}
