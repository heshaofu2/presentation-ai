import { text } from "node:stream/consumers";
import pg from "pg";

const [command, id] = process.argv.slice(2);
const fields = `id, role, "hasAccess", "aiEnabled", "dataRegion", locale,
  CASE WHEN phone IS NOT NULL THEN left(phone,6)||'****'||right(phone,4) END AS phone,
  CASE WHEN email IS NOT NULL THEN left(email,1)||'***@'||split_part(email,'@',2) END AS email,
  "closureRequestedAt", "closedAt"`;
const changes = new Map([
  ["enable", '"hasAccess" = true'],
  [
    "disable",
    '"hasAccess" = false, "sessionVersion" = "sessionVersion"+1, "slideImportTokenHash" = NULL',
  ],
  ["ai-on", '"aiEnabled" = true'],
  ["ai-off", '"aiEnabled" = false'],
  ["reject-closure", '"closureRequestedAt" = NULL'],
]);

async function manage(client) {
  if (command === "sms") {
    return client.query(`SELECT state, count(*) AS requests FROM "SmsChallenge"
      WHERE "createdAt" > now() - interval '24 hours' GROUP BY state`);
  }
  if (command === "pending") {
    return client.query(
      `SELECT ${fields} FROM "User" WHERE "closureRequestedAt" IS NOT NULL ORDER BY "closureRequestedAt"`,
    );
  }
  if (command === "lookup" && !process.stdin.isTTY) {
    const value = (await text(process.stdin)).trim().toLowerCase();
    if (!value) throw new Error();
    const phone = /^1[3-9]\d{9}$/.test(value) ? "+86" + value : value;
    return client.query(`SELECT ${fields} FROM "User" WHERE email=$1 OR phone=$2`, [
      value,
      phone,
    ]);
  }
  if (!id) throw new Error();
  if (command === "show") return client.query(`SELECT ${fields} FROM "User" WHERE id=$1`, [id]);
  if (changes.has(command)) {
    return client.query(
      `UPDATE "User" SET ${changes.get(command)}, "updatedAt"=now()
      WHERE id=$1 AND "closedAt" IS NULL RETURNING ${fields}`,
      [id],
    );
  }
  if (command !== "approve-closure") throw new Error();

  await client.query("BEGIN");
  try {
    const result = await client.query(
      `UPDATE "User" SET "closedAt"=now(), "closureRequestedAt"=NULL,
      phone=NULL, "phoneVerifiedAt"=NULL, email=NULL, "emailVerified"=NULL, password=NULL,
      "slideImportTokenHash"=NULL, "hasAccess"=false, "aiEnabled"=false, "sessionVersion"="sessionVersion"+1,
      name=NULL, image=NULL, headline=NULL, bio=NULL, interests='{}', location=NULL, website=NULL, "updatedAt"=now()
      WHERE id=$1 AND "closureRequestedAt" IS NOT NULL AND "closedAt" IS NULL AND role='USER'
      RETURNING ${fields}`,
      [id],
    );
    if (result.rowCount !== 1) throw new Error();
    await client.query('DELETE FROM "Account" WHERE "userId"=$1', [id]);
    await client.query('UPDATE "BaseDocument" SET "isPublic"=false WHERE "userId"=$1', [id]);
    await client.query('UPDATE "CustomTheme" SET "isPublic"=false WHERE "userId"=$1', [id]);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error();
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const result = await manage(client);
    if (!result.rowCount && command !== "pending" && command !== "sms") throw new Error();
    console.table(result.rows);
  } finally {
    await client.end();
  }
}
main().catch(() => {
  console.error("Account operation failed. Check database, ID and eligibility.");
  console.error(
    "Usage: account.mjs lookup < stdin | pending | sms | show|enable|disable|ai-on|ai-off|reject-closure|approve-closure USER_ID",
  );
  process.exitCode = 1;
});
