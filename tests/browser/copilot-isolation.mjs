import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import pg from "pg";
import { request } from "playwright-core";

const baseURL = process.env.AUTOSAVE_TEST_ORIGIN;
assert.match(baseURL, /^http:\/\/localhost:\d+$/);
assert.match(
  process.env.DATABASE_URL,
  /^postgresql:\/\/test:test@127\.0\.0\.1:\d+\/test$/,
);
assert.ok(process.env.AUTOSAVE_TEST_DB?.startsWith("presentation-save-test-"));
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const accounts = [];
const runs = "/api/copilot/runs";
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
  "base64",
);

async function create() {
  const id = randomUUID(),
    email = id + "@example.test";
  const api = await request.newContext({ baseURL });
  accounts.push({ api, id });
  await db.query(
    `INSERT INTO "User" (id,email,password,"hasAccess","aiEnabled")
 SELECT $1,$2,password,true,true FROM "User" WHERE id='test-owner'`,
    [id, email],
  );
  const { csrfToken } = await (await api.get("/api/auth/csrf")).json();
  await api.post("/api/auth/callback/credentials", {
    form: {
      csrfToken,
      email,
      password: "local-only-test-password",
      callbackUrl: "/presentation",
    },
    headers: { "X-Auth-Return-Redirect": "1" },
  });
  assert.equal((await (await api.get("/api/auth/session")).json()).user.id, id);
  const documentId = randomUUID();
  const { rows } = await db.query(
    `INSERT INTO "BaseDocument" (id,title,type,"userId","updatedAt","documentType")
 VALUES ($1,'Same title','PRESENTATION',$2,now(),'presentation') RETURNING "editedAt" AT TIME ZONE 'UTC' AS stamp`,
    [documentId, id],
  );
  const content = {
    slides: Array.from({ length: 26 }, (_, i) => ({
      id: "p" + (i + 1),
      content: [{ type: "h1", children: [{ text: id }] }],
    })),
  };
  await db.query(
    `INSERT INTO "Presentation" (id,content,outline) VALUES ($1,$2,'{}')`,
    [documentId, content],
  );
  const file = await api.post("/api/slides/images", {
    headers: { "X-Slide-Upload": "1" },
    data: png,
  });
  assert.equal(file.status(), 200);
  const { url, assetId } = await file.json();
  const data = {
    id: randomUUID(),
    documentId,
    slideId: "p24",
    baseVersion: rows[0].stamp.toISOString(),
    mode: "slide",
    operation: "conversation",
    prompt: "拆为三页",
    history: [],
  };
  assert.equal((await api.post(runs, { data })).status(), 202);
  return { api, data, content, url, assetId, path: runs + "/" + data.id };
}
async function read(id) {
  return (
    await db.query('SELECT content FROM "Presentation" WHERE id=$1', [id])
  ).rows[0].content;
}

try {
  const a = await create(),
    b = await create();
  assert.equal(a.assetId, b.assetId);
  assert.notEqual(a.url, b.url);
  for (const [me, other] of [
    [a, b],
    [b, a],
  ]) {
    const { api } = me;
    assert.equal((await api.get(me.url)).status(), 200);
    assert.equal((await api.get(other.url)).status(), 404);
    assert.equal((await api.get(other.path)).status(), 404);
    assert.equal(
      (
        await api.get(other.path, { headers: { accept: "text/event-stream" } })
      ).status(),
      404,
    );
    assert.deepEqual(
      await (
        await api.get(runs + "?documentId=" + other.data.documentId)
      ).json(),
      [],
    );
    for (const action of ["apply", "discard", "cancel"])
      assert.equal(
        (await api.post(other.path + "/" + action, { data: {} })).status(),
        404,
      );
    let task;
    for (let i = 0; i < 100; i++) {
      task = await (await api.get(me.path)).json();
      if (task.status === "review") break;
      await delay(100);
    }
    assert.equal(task.status, "review");
    assert.equal(task.mode, "deck");
    assert.equal(task.groups.length, 1);
    assert.deepEqual(await read(me.data.documentId), me.content);
    me.choice = {
      baseVersion: task.baseVersion,
      groupIds: [task.groups[0].id],
    };
  }
  assert.equal(
    (await a.api.post(a.path + "/discard", { data: {} })).status(),
    200,
  );
  assert.deepEqual(await read(a.data.documentId), a.content);
  assert.equal((await b.api.get(b.url)).status(), 200);
  for (let i = 0; i < 2; i++)
    assert.equal(
      (await b.api.post(b.path + "/apply", { data: b.choice })).status(),
      200,
    );
  const { slides } = await read(b.data.documentId);
  assert.equal(slides.length, 28);
  assert.deepEqual(
    slides.slice(23, 26).map((s) => s.content[0].children[0].text),
    ["Part one", "Part two", "Part three"],
  );
  assert.deepEqual(
    [...slides.slice(0, 23), ...slides.slice(26)],
    b.content.slides.filter((s) => s.id !== "p24"),
  );
  console.log(
    "PASS two owners, private assets, SSE, draft isolation, discard and 26→28 idempotent split",
  );
} finally {
  for (const { id, api } of accounts) {
    await api.dispose();
    await db.query('DELETE FROM "User" WHERE id=$1', [id]);
  }
  await db.end();
}
