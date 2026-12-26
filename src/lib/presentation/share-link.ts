const shareIdPrefix = "s_";
const shareIdPattern = /^s_[a-f0-9]{32}$/;

export function newPresentationShareId() {
  return shareIdPrefix + crypto.randomUUID().replaceAll("-", "");
}

export function isPresentationShareId(value: string) {
  return shareIdPattern.test(value);
}

const sharePathPrefix = "/share/presentation/";

export function presentationSharePath(id: string) {
  return sharePathPrefix + id;
}

export function isPublicPresentationPath(path: string) {
  const pathPrefix = sharePathPrefix + shareIdPrefix;
  return (
    path.startsWith(pathPrefix) &&
    !path.slice(pathPrefix.length).replace(/\/$/, "").includes("/")
  );
}
