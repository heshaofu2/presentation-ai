import { createHmac, randomUUID } from "node:crypto";
import { create as createCaptcha } from "svg-captcha";
import { normalizePhone, policyVersion, type SmsPurpose } from "@/lib/account";
import { checkCode, sendCode, smsEnabled } from "./aliyun-sms";
import { loginClient } from "./credential-login-limiter";
import { db } from "./db";

const minute = 60_000;
const hour = 60 * minute;

function digest(value: string) {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("Missing auth secret");
  return createHmac("sha256", secret).update(value).digest("hex");
}

type Owner = { id: string; sessionVersion: number };
function scope(purpose: SmsPurpose, user: Owner | null) {
  return user ? purpose + ":" + user.id + ":" + user.sessionVersion : "login:new";
}

export function publicSignup() {
  return process.env.PRESENTATION_PUBLIC_SIGNUP === "1";
}

export async function requestSms(
  request: Request,
  phone: string,
  purpose: SmsPurpose,
  owner: Owner | null,
  answer: unknown,
) {
  const phoneKey = digest(phone);
  const ipKey = digest(loginClient(request));
  const challengeScope = scope(purpose, owner);
  const key = digest(ipKey + challengeScope);
  const daily = Number(process.env.PRESENTATION_SMS_DAILY_LIMIT || 200);
  if (!Number.isSafeInteger(daily) || daily < 1) return { error: "unavailable" };

  const result = await db.$transaction(async (tx) => {
    // One short critical section shares the global budget across all app workers.
    // Provider requests happen after commit so remote latency never holds this lock.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(193654, 8601)`;
    const now = Date.now();
    const dayAgo = new Date(now - 24 * hour);
    await tx.smsChallenge.deleteMany({ where: { createdAt: { lt: dayAgo } } });
    const total = await tx.smsChallenge.count();
    const recent = { createdAt: { gt: new Date(now - hour) } };
    const ipCount = await tx.smsChallenge.count({ where: { ipKey, ...recent } });
    const sent = await tx.smsChallenge.findMany({
      where: { phoneKey },
      select: { createdAt: true },
    });
    if (
      total >= daily ||
      ipCount >= 30 ||
      sent.length >= 10 ||
      sent.filter((c) => +c.createdAt > now - hour).length >= 5 ||
      sent.some((c) => +c.createdAt > now - minute)
    )
      return { error: "limited" };

    if (ipCount >= 5 || sent.length >= 2) {
      await tx.smsCaptcha.deleteMany({ where: { expiresAt: { lte: new Date(now) } } });
      const previous = await tx.smsCaptcha.findUnique({ where: { key } });
      if (
        !previous ||
        typeof answer !== "string" ||
        previous.answerHash !==
          digest(ipKey + phoneKey + challengeScope + answer.trim().toLowerCase())
      ) {
        const image = createCaptcha({ size: 5, noise: 3, ignoreChars: "0oO1ilI" });
        const proof = {
          answerHash: digest(ipKey + phoneKey + challengeScope + image.text.toLowerCase()),
          expiresAt: new Date(now + 3 * minute),
        };
        await tx.smsCaptcha.upsert({
          where: { key },
          create: { key, ...proof },
          update: proof,
        });
        return {
          error: "captcha",
          captcha: "data:image/svg+xml;base64," + Buffer.from(image.data).toString("base64"),
        };
      }
      await tx.smsCaptcha.delete({ where: { key } });
    }

    const id = randomUUID();
    await tx.smsChallenge.updateMany({
      where: { phoneKey, scope: challengeScope, state: { in: ["sent", "pending"] } },
      data: { state: "expired" },
    });
    await tx.smsChallenge.create({
      data: { id, phoneKey, ipKey, scope: challengeScope, state: "pending" },
    });
    if (total + 1 === Math.ceil(daily * 0.8) || total + 1 === daily) {
      console.warn("SMS rolling daily budget", { reserved: total + 1, daily });
    }
    return { id };
  });
  if (!result.id) return result;
  const sent = await sendCode(phone, purpose).catch(() => false);
  const updated = await db.smsChallenge.updateMany({
    where: { id: result.id, state: "pending" },
    data: { state: sent ? "sent" : "failed" },
  });
  if (!sent || !updated.count) {
    console.warn("SMS delivery request failed");
    return { error: "unavailable" };
  }
  return result;
}

export async function consumeSms(
  phone: string,
  purpose: SmsPurpose,
  user: Owner | null,
  id: unknown,
  code: unknown,
) {
  if (
    !smsEnabled() ||
    typeof id !== "string" ||
    id.length !== 36 ||
    typeof code !== "string" ||
    !/^\d{6}$/.test(code)
  )
    return false;

  const where = {
    id,
    scope: scope(purpose, user),
    phoneKey: digest(phone),
    state: "sent",
    createdAt: { gt: new Date(Date.now() - 5 * minute) },
  };
  // Reserve before contacting the provider. Only one successful caller can consume the code.
  const slot = await db.smsChallenge.updateMany({
    where: { ...where, attempts: { lt: 5 } },
    data: { attempts: { increment: 1 } },
  });
  if (!slot.count || !(await checkCode(phone, purpose, code).catch(() => false))) return false;
  const consumed = await db.smsChallenge.updateMany({
    where: { ...where, createdAt: { gt: new Date(Date.now() - 5 * minute) } },
    data: { state: "used" },
  });
  return consumed.count === 1;
}

export function canLoginWithSms(user: {
  id: string;
  role: string;
  hasAccess: boolean;
  closedAt: Date | null;
  phone: string | null;
  phoneVerifiedAt: Date | null;
}) {
  return Boolean(
    user.hasAccess &&
      !user.closedAt &&
      user.phone &&
      user.phoneVerifiedAt &&
      (user.role !== "ADMIN" || user.id === process.env.PRESENTATION_ADMIN_SMS_USER_ID),
  );
}

export async function loginWithSms(input: Partial<Record<string, unknown>>) {
  const phone = normalizePhone(input.phone);
  if (!phone || input.policy !== policyVersion) return null;
  const select = {
    id: true,
    email: true,
    name: true,
    image: true,
    hasAccess: true,
    role: true,
    sessionVersion: true,
    phone: true,
    phoneVerifiedAt: true,
    closedAt: true,
  };
  const existing = await db.user.findUnique({ where: { phone }, select });
  if (!(await consumeSms(phone, "login", existing, input.challenge, input.code))) return null;
  if (existing) return canLoginWithSms(existing) ? existing : null;
  if (!publicSignup()) return null;
  const now = new Date();
  return db.user.create({
    data: {
      phone,
      phoneVerifiedAt: now,
      consentVersion: policyVersion,
      consentAt: now,
      hasAccess: true,
      role: "USER",
      aiEnabled: false,
    },
    select,
  });
}
