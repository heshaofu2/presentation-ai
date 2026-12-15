import { normalizePhone } from "@/lib/account";
import { accountError, accountInput, currentAccount } from "@/server/account-request";
import {
  reserveCredentialAttempt,
  releaseCredentialAttempt,
} from "@/server/credential-login-limiter";
import { db } from "@/server/db";
import { MAX_PASSWORD_BYTES, verifyPassword } from "@/server/password";
import { consumeSms } from "@/server/sms";

export async function POST(request: Request) {
  const input = await accountInput(request);
  const phone = normalizePhone(input?.phone);
  if (!input || !phone) return accountError("phone");
  const user = await currentAccount();
  if (!user) return accountError("unauthorized", 401);
  if (user.phone === phone) return accountError("occupied", 409);
  try {
    if (!user.phone || user.role === "ADMIN") {
      const password = input.password;
      if (
        !user.password ||
        typeof password !== "string" ||
        !password ||
        Buffer.byteLength(password) > MAX_PASSWORD_BYTES
      )
        return accountError("password");
      const attempt = await reserveCredentialAttempt(request);
      if (!attempt) return accountError("limited", 429);
      if (!(await verifyPassword(password, user.password))) return accountError("password");
      await releaseCredentialAttempt(attempt);
    }
    if (
      user.phone &&
      !(await consumeSms(user.phone, "old", user, input.oldChallenge, input.oldCode))
    ) {
      return accountError("oldCode");
    }
    if (
      !(await consumeSms(phone, user.phone ? "new" : "bind", user, input.challenge, input.code))
    ) {
      return accountError("code");
    }
    const result = await db.user.updateMany({
      where: {
        id: user.id,
        phone: user.phone,
        hasAccess: true,
        sessionVersion: user.sessionVersion,
        role: user.role,
      },
      data: {
        phone,
        phoneVerifiedAt: new Date(),
        ...(user.phone ? { sessionVersion: { increment: 1 }, slideImportTokenHash: null } : {}),
      },
    });
    if (!result.count) return accountError("unauthorized", 401);
    return Response.json({ changed: Boolean(user.phone) });
  } catch (e) {
    if (e && typeof e === "object" && "code" in e && e.code === "P2002") {
      return accountError("occupied", 409);
    }
    return accountError("unavailable", 503);
  }
}
