// Run inside the candidate/live container. Never send probe credentials off loopback.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import pg from "pg";
import { hashPassword } from "../src/server/password.js";

const port = Number(process.env.PORT || 3000);
const origin = `http://127.0.0.1:${port}`;
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
const userId = `release-${randomUUID()}`;
const email = `${userId}@example.invalid`;
const password = randomBytes(24).toString("hex");
const token = `slides_edit_${randomBytes(32).toString("hex")}`;
const cookies = new Map();

async function request(path, options = {}) {
  const response = await fetch(origin + path, {
    ...options,
    headers: {
      cookie: Array.from(cookies.values()).join("; "),
      ...options.headers,
    },
    redirect: "manual",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
  for (const cookie of response.headers.getSetCookie()) {
    const pair = cookie.split(";")[0];
    cookies.set(pair.split("=")[0], pair);
  }
  return response;
}

async function probe() {
  const { csrfToken } = await (await request("/api/auth/csrf")).json();
  await request("/api/auth/callback/credentials", {
    method: "POST",
    headers: { "X-Auth-Return-Redirect": "1" },
    body: new URLSearchParams({
      csrfToken,
      email,
      password,
      callbackUrl: "/presentation",
    }),
  });
  const session = await (await request("/api/auth/session")).json();
  if (session?.user?.id !== userId) throw new Error("Release login failed");

  const authorization = `Bearer ${token}`;
  const created = await request("/api/slides", {
    method: "POST",
    headers: {
      authorization,
      "Content-Type": "application/json",
      "Idempotency-Key": userId,
    },
    body: JSON.stringify({
      title: "Release probe",
      xml: "<PRESENTATION><SECTION><H1>Probe</H1></SECTION></PRESENTATION>",
    }),
  });
  const { presentationId } = await created.json();
  const read = async () =>
    (
      await request(`/api/slides/${presentationId}`, {
        headers: { authorization },
      })
    ).json();
  const initial = await read();
  if (!initial.version || initial.pageCount !== 1)
    throw new Error("Document creation failed");
  const title = "Release probe saved";
  await request(`/api/presentation/${presentationId}/save`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      expected: initial.version,
      requestId: randomUUID(),
      patch: { title },
    }),
  });
  if ((await read()).title !== title)
    throw new Error("Document readback failed");
  const dashboard = await request("/presentation");
  await dashboard.text();
  const { rows } = await client.query(
    `
    SELECT b.id, b.title FROM "BaseDocument" b JOIN "Presentation" p USING(id)
    WHERE b."userId"=$1 AND b.type='PRESENTATION' AND b."trashExpiresAt" IS NULL
    ORDER BY b."updatedAt" DESC LIMIT 10`,
    [userId],
  );
  if (
    rows.length !== 1 ||
    rows[0].id !== presentationId ||
    rows[0].title !== title
  ) {
    throw new Error("Document list mismatch");
  }
}

try {
  await client.connect();
  await client.query(
    `
    INSERT INTO "User" (id, email, password, "hasAccess", "slideImportTokenHash")
    VALUES ($1, $2, $3, true, $4)`,
    [
      userId,
      email,
      await hashPassword(password),
      createHash("sha256").update(token).digest("hex"),
    ],
  );
  let removed;
  try {
    await probe();
  } finally {
    // All probe documents, save revisions and import receipts cascade from this user.
    removed = await client.query(
      'DELETE FROM "User" WHERE id=$1 AND email=$2',
      [userId, email],
    );
  }
  if (removed.rowCount !== 1)
    throw new Error("Could not remove release fixture");
  console.log("Release login, create, save, readback and cleanup passed");
} catch (error) {
  console.error("Release probe failed", error.code ?? error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
