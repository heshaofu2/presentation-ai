import { accountInput, accountError, currentAccount } from "@/server/account-request";
import { db } from "@/server/db";

export async function POST(request: Request) {
  const input = await accountInput(request);
  if (typeof input?.requestClosure !== "boolean") return accountError("invalid");
  const user = await currentAccount();
  if (!user) return accountError("unauthorized", 401);
  const result = await db.user.updateMany({
    where: {
      id: user.id,
      sessionVersion: user.sessionVersion,
      hasAccess: true,
      closedAt: null,
    },
    data: { closureRequestedAt: input.requestClosure ? new Date() : null },
  });
  return result.count ? Response.json({ ok: true }) : accountError("unauthorized", 401);
}
