import { auth } from "./auth";
import { db } from "./db";
import { readBoundedBody } from "./slide-request";

export async function accountInput(request: Request) {
  // Non-simple same-origin requests only. Do not accept cross-site forms.
  if (
    request.headers.get("x-slides-account") !== "1" ||
    !request.headers.get("content-type")?.startsWith("application/json") ||
    request.headers.get("sec-fetch-site") === "cross-site"
  )
    return null;
  const body = await readBoundedBody(request, 4096);
  if (!body) return null;
  try {
    const input: unknown = JSON.parse(body.toString("utf8"));
    return input && typeof input === "object" && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export async function currentAccount() {
  const session = await auth();
  if (!session?.user.id) return null;
  return db.user.findUnique({
    where: {
      id: session.user.id,
      sessionVersion: session.user.sessionVersion,
      hasAccess: true,
      closedAt: null,
    },
    select: { id: true, phone: true, password: true, sessionVersion: true, role: true },
  });
}

export function accountError(error: string, status = 400) {
  return Response.json({ error }, { status });
}
