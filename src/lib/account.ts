export const policyVersion = "2026-12-15";

export function normalizePhone(value: unknown) {
  if (typeof value !== "string") return null;
  const digits = value.trim().replace(/^\+86/, "");
  return /^1[3-9]\d{9}$/.test(digits) ? "+86" + digits : null;
}

export function maskedPhone(phone: string | null) {
  return phone ? phone.slice(0, 6) + "****" + phone.slice(-4) : null;
}

export type SmsPurpose = "login" | "bind" | "old" | "new";

export function returnPath(target: string | null) {
  try {
    const base = "https://slides.invalid";
    const url = new URL(target || "/presentation", base);
    if (
      url.origin === base &&
      !url.pathname.startsWith("//") &&
      !/^\/(api|auth)(\/|$)/.test(url.pathname)
    ) {
      return url.pathname + url.search + url.hash;
    }
  } catch {
    // Malformed callback URLs fall back to the workbench.
  }
  return "/presentation";
}
