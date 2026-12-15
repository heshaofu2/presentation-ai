import { isIP } from "node:net";

import { env } from "@/env";
import { db } from "@/server/db";

const maxFailures = 5;
const windowMinutes = 15;

export function loginClient(request: Request) {
  const forwardedIp = env.PRESENTATION_TRUST_LOGIN_PROXY === "1"
    ? request.headers.get("x-forwarded-for")?.trim()
    : undefined;
  return forwardedIp && isIP(forwardedIp) ? forwardedIp : "shared";
}

export async function reserveCredentialAttempt(request: Request) {
  const key = loginClient(request);

  // Reserve a slot before hashing so concurrent failures cannot exceed the limit.
  const [attempt] = await db.$queryRaw<{ key: string; expiresAt: Date }[]>`
    WITH expired AS (
      SELECT "key"
      FROM "CredentialLoginAttempt"
      WHERE "expiresAt" <= NOW() AND "key" <> ${key}
      ORDER BY "expiresAt"
      LIMIT 32
      FOR UPDATE SKIP LOCKED
    ), pruned AS (
      DELETE FROM "CredentialLoginAttempt" AS attempt
      USING expired
      WHERE attempt."key" = expired."key"
    )
    INSERT INTO "CredentialLoginAttempt" AS attempt ("key", "attempts", "expiresAt")
    VALUES (${key}, 1, NOW() + ${windowMinutes} * INTERVAL '1 minute')
    ON CONFLICT ("key") DO UPDATE SET
      "attempts" = CASE
        WHEN attempt."expiresAt" <= NOW() THEN 1
        ELSE attempt."attempts" + 1
      END,
      "expiresAt" = CASE
        WHEN attempt."expiresAt" <= NOW() THEN EXCLUDED."expiresAt"
        ELSE attempt."expiresAt"
      END
    WHERE attempt."expiresAt" <= NOW() OR attempt."attempts" < ${maxFailures}
    RETURNING "key", "expiresAt"
  `;
  return attempt;
}

export async function releaseCredentialAttempt(attempt: { key: string; expiresAt: Date }) {
  // Return this success's slot without clearing failures from overlapping requests.
  await db.credentialLoginAttempt.updateMany({
    where: { ...attempt, attempts: { gt: 0 } },
    data: { attempts: { decrement: 1 } },
  });
}
