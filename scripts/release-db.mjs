import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import pg from "pg";

const directory = new URL("../prisma/release/", import.meta.url);
const digest = (data) => createHash("sha256").update(data).digest("hex");

async function migrations() {
  const files = (await readdir(directory)).sort();
  if (!files.length) throw new Error("No release migrations found");
  return Promise.all(
    files.map(async (name, index) => {
      const match = /^(\d{4})-[a-z0-9-]+\.(safe|backup)\.sql$/.exec(name);
      if (!match || Number(match[1]) !== index + 1) {
        throw new Error(`Missing or invalid migration at ${name}`);
      }
      const sql = await readFile(new URL(name, directory), "utf8");
      if (!sql.trim() || /^\s*(BEGIN|COMMIT|ROLLBACK)\s*;/im.test(sql)) {
        throw new Error(`Expected a nonempty transaction body in ${name}`);
      }
      return {
        name,
        sql,
        checksum: digest(sql),
        backup: match[2] === "backup",
      };
    }),
  );
}

async function verify(client) {
  // Exercise the columns needed for login, document lists, sharing and versioned saves.
  await client.query(`
    SELECT u."aiEnabled", u."sessionVersion", u."closedAt", b."editedAt", b."trashExpiresAt",
           b."presentationShareId", b."presentationShareEnabled", p.content, r."requestId", f.id
    FROM "User" u JOIN "BaseDocument" b ON u.id=b."userId"
    JOIN "Presentation" p ON p.id=b.id
    LEFT JOIN "PresentationRevision" r ON r."documentId"=b.id
    LEFT JOIN "FavoriteDocument" f ON f."documentId"=b.id LIMIT 0
  `);
  await client.query('SELECT status, mode, snapshot, "leaseUntil" FROM "CopilotRun" LIMIT 0');
  const index = await client.query(`
    SELECT 1 FROM pg_index
    WHERE indexrelid='"BaseDocument_presentationShareId_key"'::regclass
      AND indisunique AND indisvalid
  `);
  if (!index.rowCount) throw new Error("Missing valid unique sharing index");
  const guards = await client.query(`
    SELECT 1 FROM pg_trigger WHERE tgenabled IN ('O', 'A') AND (
      (tgrelid='"Presentation"'::regclass AND tgname='require_versioned_content')
      OR (tgrelid='"BaseDocument"'::regclass AND tgname='require_versioned_title')
    )
  `);
  if (guards.rowCount !== 2) throw new Error("Missing versioned save guards");
}

async function run(client, action, backupPlan) {
  const files = await migrations();
  await client.query("BEGIN");
  await client.query("SET LOCAL lock_timeout = '5s'");
  await client.query("SET LOCAL statement_timeout = '90s'");
  await client.query("SELECT pg_advisory_xact_lock(893724512)");
  await client.query(`
    CREATE SCHEMA IF NOT EXISTS presentation_release;
    CREATE TABLE IF NOT EXISTS presentation_release.migrations (
      name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  const { rows } = await client.query(
    "SELECT name, checksum FROM presentation_release.migrations ORDER BY name",
  );
  for (const [i, row] of rows.entries()) {
    if (files[i]?.name !== row.name || files[i].checksum !== row.checksum) {
      throw new Error(`Migration history mismatch at ${row.name}`);
    }
  }
  const pending = files.slice(rows.length);
  const plan = pending.some((file) => file.backup)
    ? digest(pending.map((file) => file.checksum).join(","))
    : "safe";
  if (action === "plan") {
    await client.query("ROLLBACK");
    console.log(plan);
    return;
  }
  if (action === "check" && pending.length)
    throw new Error("Pending database migrations");
  if (plan !== "safe" && backupPlan !== plan)
    throw new Error("This migration requires a fresh backup");
  for (const { name, sql, checksum } of pending) {
    console.log("Applying", name);
    await client.query(sql);
    await client.query(
      "INSERT INTO presentation_release.migrations(name, checksum) VALUES ($1,$2)",
      [name, checksum],
    );
  }
  await verify(client);
  await client.query("COMMIT");
  console.log("Release database verified");
}

const [action, backupPlan] = process.argv.slice(2);
if (
  !["plan", "migrate", "check"].includes(action) ||
  !process.env.DATABASE_URL
) {
  throw new Error("Expected plan, migrate or check and DATABASE_URL");
}
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
try {
  await client.connect();
  await run(client, action, backupPlan);
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  console.error("Database release failed", error.code ?? error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
