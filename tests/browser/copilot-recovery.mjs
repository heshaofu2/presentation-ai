import { current, publish } from "./plugin-fixture.mjs";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import http from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import pg from "pg";
assert.ok(process.env.AUTOSAVE_TEST_DB?.startsWith("presentation-save-test-"));
if (
  !/^postgresql:\/\/test:test@127\.0\.0\.1:\d+\/test$/.test(
    process.env.DATABASE_URL,
  )
)
  throw Error();
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const snapshot = {
  plugin: current(),
  slides: [
    { id: "one", content: [{ type: "h1", children: [{ text: "before" }] }] },
  ],
  page: 1,
  prompt: "restore",
  theme: "daktilo",
};
await db.query(
  `insert into "CopilotRun" (id,"ownerId","slideId","documentId",fingerprint,"baseVersion",snapshot,"expiresAt") values ('recovery','test-owner','one','test-1','test',now(),$1,now()+interval '1 hour')`,
  [snapshot],
);
const read = async () =>
  (await db.query('select * from "CopilotRun" where id=$1', ["recovery"]))
    .rows[0];
const readLive = async () =>
  (await db.query(`select content from "Presentation" where id='test-1'`))
    .rows[0].content;
const live = await readLive();
// Hang after the private checkpoint is durable, before handoff.
let count = 0;
const server = http.createServer(async (req, res) => {
  const raw = [];
  for await (const b of req) raw.push(b);
  const body = JSON.parse(Buffer.concat(raw));
  const last = body.messages.at(-1);
  count++;
  assert.ok(body.messages[0].content.includes("fixture instructions 1"));
  if (count === 2) return;
  const tool = last.role === "user";
  const delta = tool
    ? {
        role: "assistant",
        tool_calls: [
          {
            index: 0,
            id: "one",
            type: "function",
            function: {
              name: "write_dsl",
              arguments: JSON.stringify({
                title: "demo",
                id: "one",
                xml: "<H1>after</H1>",
              }),
            },
          },
        ],
      }
    : { role: "assistant", content: "completed" };
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  for (const c of [
    { delta, finish_reason: null },
    {
      delta: {},
      finish_reason: tool ? "tool_calls" : count === 5 ? "length" : "stop",
    },
  ])
    res.write(
      "data: " +
        JSON.stringify({
          model: body.model,
          id: "r",
          choices: [{ index: 0, ...c }],
        }) +
        "\n\n",
    );
  res.end("data: [DONE]\n\n");
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const start = () =>
  spawn(process.execPath, ["build/copilot.mjs"], {
    env: {
      ...process.env,
      OPENAI_BASE_URL: "http://127.0.0.1:" + server.address().port + "/v1",
      ARK_DEEPSEEK_MODEL: "",
      OPENAI_API_KEY: "test",
      COPILOT_SKILL_PATHS: "",
    },
    stdio: "inherit",
  });
let child = start();
try {
  for (let i = 0; i < 100 && count !== 2; i++) await delay(100);
  assert.equal(count, 2);
  child.kill("SIGKILL");
  await once(child, "exit");
  publish(2);
  const prior = await read();
  assert.equal(prior.checkpoint.revision, 1);
  assert.equal(prior.result, null);
  assert.deepEqual(await readLive(), live);
  await db.query(
    `update "CopilotRun" set "leaseUntil"=now()-interval '1 second' where id='recovery'`,
  );
  child = start();
  for (let i = 0; i < 100 && (await read()).status !== "review"; i++)
    await delay(100);
  const after = await read();
  assert.equal(after.status, "review");
  assert.equal(after.attempts, 2);
  assert.equal(after.progress.pluginDigest, snapshot.plugin.id);
  console.log("PASS restarted worker uses pinned v1 after publishing v2");
  assert.equal(after.result.answer, "completed");
  assert.equal(after.result.groups.length, 1);
  assert.equal(after.result.groups[0].id, prior.checkpoint.groups[0].id);
  const [change] = after.result.groups[0].changes;
  assert.equal(change.op, "replace");
  assert.equal(change.page.id, "one");
  assert.equal(change.page.content[0].children[0].text, "after");
  assert.equal(count, 3);
  assert.equal(after.checkpoint, null);
  assert.deepEqual(await readLive(), live);
  // A second task makes the same edit but the model output is truncated.
  await db.query(
    `update "CopilotRun" set status='queued',attempts=0,result=NULL,progress=NULL where id='recovery'`,
  );
  for (let i = 0; i < 100 && (await read()).status !== "failed"; i++)
    await delay(100);
  const failed = await read();
  assert.equal(failed.status, "failed");
  assert.equal(failed.checkpoint.revision, 1);
  assert.equal(failed.result, null);
  assert.deepEqual(await readLive(), live);
  console.log("PASS no workspace published on interruption or truncation");
  console.log(
    "PASS forced worker termination, expired lease, checkpoint replay, one edit",
  );
} finally {
  if (child.exitCode === null && child.signalCode === null) {
    const exited = once(child, "exit");
    child.kill("SIGTERM");
    await exited;
  }
  server.closeAllConnections();
  server.close();
  await db.query("DELETE FROM \"CopilotRun\" WHERE id='recovery'");
  await db.end();
}
