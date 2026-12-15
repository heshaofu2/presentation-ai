import { normalizePhone, policyVersion } from "@/lib/account";
import { accountError, accountInput, currentAccount } from "@/server/account-request";
import { smsEnabled } from "@/server/aliyun-sms";
import { db } from "@/server/db";
import { publicSignup, requestSms } from "@/server/sms";

export async function POST(request: Request) {
  if (!smsEnabled()) return accountError("unavailable", 503);
  const input = await accountInput(request);
  if (!input) return accountError("invalid");
  const { purpose } = input;
  if (purpose !== "login" && purpose !== "old" && purpose !== "new" && purpose !== "bind") {
    return accountError("invalid");
  }

  try {
    const account = purpose === "login" ? null : await currentAccount();
    const phone = purpose === "old" ? account?.phone : normalizePhone(input.phone);
    if (purpose !== "login" && !account) return accountError("unauthorized", 401);
    if (!phone) return accountError("phone");
    const owner = await db.user.findUnique({
      where: { phone },
      select: { id: true, sessionVersion: true },
    });
    if (purpose === "login") {
      if (input.policy !== policyVersion) return accountError("policy");
      if (!owner && !publicSignup()) return accountError("closed", 403);
    } else {
      if (purpose === "bind" ? account?.phone || !account?.password : !account?.phone) {
        return accountError("invalid");
      }
      if (purpose !== "old" && owner) return accountError("occupied", 409);
    }
    const result = await requestSms(request, phone, purpose, account ?? owner, input.captcha);
    return Response.json(result, {
      status: "id" in result ? 200 : result.error === "unavailable" ? 503 : 429,
    });
  } catch {
    return accountError("unavailable", 503);
  }
}
