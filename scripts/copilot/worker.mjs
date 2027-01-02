import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import pg from "pg";
import { cloudModel } from "../../src/lib/ai/cloud-model.ts";
import { continueReview } from "../../src/lib/presentation/copilot-review.ts";
import * as editor from "./editor.ts";
import { createRunner } from "./loop.mjs";
import { pin, loadPinned } from "../../src/server/copilot-plugin.ts";
import { traceFor } from "./trace.mjs";

const run = createRunner(editor);
const registry = process.env.COPILOT_PLUGIN_DIR;
if (registry && process.env.COPILOT_SKILL_PATHS?.trim())
  throw Error("Configure only one Copilot plugin source");
const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 3,
  connectionTimeoutMillis: 5000,
  statement_timeout: 10000,
});
pool.on("error", (e) => console.error("copilot.db", e.code));
const model = cloudModel(process.env);
const { modelId, apiKey } = model;
const stopping = new AbortController();
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => stopping.abort());

const allowed = `EXISTS (SELECT FROM "BaseDocument" d JOIN "User" u ON u.id=d."userId"
 WHERE d.id=r."documentId" AND d."trashExpiresAt" IS NULL AND d."userId"=r."ownerId"
 AND u."closedAt" IS NULL AND u."hasAccess" AND (u."aiEnabled" OR u.role='ADMIN'))`;
async function claim() {
  const { rows } = await pool.query(
    `WITH candidate AS (
   SELECT r.id FROM "CopilotRun" r
   WHERE (status='queued' OR (status='running' AND "leaseUntil"<now()))
   AND "expiresAt">now() AND ${allowed}
   AND (snapshot->'plugin' IS NOT NULL)=$2
   ORDER BY "createdAt" LIMIT 1 FOR UPDATE SKIP LOCKED
 ) UPDATE "CopilotRun" r SET status='running', lease=$1,
    "leaseUntil"=now()+interval '60 seconds',attempts=attempts+1
 FROM candidate WHERE r.id=candidate.id RETURNING r.*`,
    [randomUUID(), Boolean(registry)],
  );
  return rows[0];
}

async function execute(job) {
  const controller = new AbortController();
  const signal = AbortSignal.any([
    stopping.signal,
    controller.signal,
    AbortSignal.timeout(480000),
  ]);
  const key = [job.id, job.lease];
  const guard = `r.id=$1 AND lease=$2 AND status='running' AND "leaseUntil">now() AND "expiresAt">now() AND ${allowed}`;
  const update = async (sql, values = []) => {
    const { rowCount } = await pool.query(
      `UPDATE "CopilotRun" r SET ${sql} WHERE ${guard}`,
      [...key, ...values],
    );
    if (!rowCount) {
      controller.abort();
      throw Error("Lease lost");
    }
  };
  let busy = false;
  const heartbeat = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await update(`"leaseUntil"=now()+interval '60 seconds'`);
    } catch {
      controller.abort();
    } finally {
      busy = false;
    }
  }, 2000);
  let progress = job.progress;
  try {
    if (job.attempts > 3) throw Error("Retries exhausted");
    const ref = job.snapshot.plugin;
    if (Boolean(registry) !== Boolean(ref))
      throw Error("Missing plugin binding");
    const plugin = registry ? await loadPinned(registry, ref) : null;
    const { previousReview, ...snapshot } = job.snapshot;
    const result = await run(
      { ...snapshot, mode: job.mode, slideId: job.slideId },
      {
        ...model,
        skills: plugin?.skills,
        permissions: plugin?.info.permissions,
        owner: job.ownerId,
        signal,
        checkpoint: job.checkpoint,
        trace: traceFor(job),
        save: async (state) => {
          signal.throwIfAborted();
          const latest = state.rounds.at(-1);
          progress = {
            turn: state.rounds.length,
            plugin: plugin?.info.commit,
            pluginDigest: plugin?.info.id,
            stopReason: state.stopReason,
            stalledTurns: state.stalledTurns,
            tool: latest.tools.at(-1)?.name,
            errorCode: latest.tools.findLast((t) => t.errorCode)?.errorCode,
            skills: state.loadedSkills,
            tokens: state.rounds.reduce((n, r) => n + r.total, 0),
          };
          await update("checkpoint=$3, progress=$4", [state, progress]);
        },
      },
    );
    signal.throwIfAborted();
    if (result.status !== "completed") {
      // Only keep numeric evidence after the browser discards the transcript.
      console.warn(
        "copilot.rounds",
        JSON.stringify({
          id: job.id,
          attempt: job.attempts,
          reason: result.stopReason,
          rounds: result.rounds.map(({ ms, input, output, cached, tools }) => ({
            ms,
            input,
            output,
            cached,
            calls: tools.length,
            slideReads: tools.filter((t) => t.name === "read_slide").length,
            outlineReads: tools.filter((t) => t.name === "read_outline").length,
          })),
        }),
      );
      throw Error("Incomplete");
    }
    // Asset storage is checked only at handoff, never by a model tool.
    if (result.assets.length) {
      const { hasSlideImage } = await import("@/server/slide-image-storage");
      for (const id of result.assets) {
        signal.throwIfAborted();
        if (!(await hasSlideImage(job.ownerId, id)))
          throw Error("Image unavailable");
      }
    }
    signal.throwIfAborted();
    const reviewed = previousReview
      ? continueReview(editor.draftBase(snapshot), previousReview, result.groups)
      : {groups: result.groups};
    const review = reviewed.groups.length > 0;
    const status = review ? "review" : "answered";
    // Publish the finished draft and retire the previous revision atomically.
    const output = {
      answer: result.answer.slice(0, 16000),
      stopReason: result.stopReason ?? result.status,
      groups: reviewed.groups,
      selectionState: reviewed.selection,
    };
    // A focused request can produce a multi-page draft. Persist the review
    // format atomically so a reopened task uses the same group controls.
    const reviewMode = reviewed.groups.some((g) =>
      g.changes.some((c) => c.op !== "replace" || c.id !== job.slideId),
    )
      ? "deck"
      : job.mode;
    const published = await pool.query(
      `WITH finished AS (
     UPDATE "CopilotRun" r SET status=$3,result=$4,mode=$5,checkpoint=NULL,lease=NULL,"leaseUntil"=NULL
      WHERE ${guard} RETURNING "parentId"
   ) UPDATE "CopilotRun" SET status='superseded',snapshot='{}',result=NULL
     WHERE id IN (SELECT "parentId" FROM finished) AND status='review'`,
      [...key, status, output, reviewMode],
    );
    console.info("copilot.finished", {
      id: job.id,
      status,
      provider: model.provider,
      modelId,
      progress,
      continued: published.rowCount,
    });
  } catch (error) {
    if (controller.signal.aborted) return;
    const status = stopping.signal.aborted ? "queued" : "failed";
    console.warn("copilot.interrupted", {
      id: job.id,
      reason: signal.aborted ? "aborted" : error.name,
      turn: progress?.turn,
      stopReason: progress?.stopReason,
      errorCode: progress?.errorCode,
      status,
    });
    await update(`status=$3,lease=NULL,"leaseUntil"=NULL`, [status]);
  } finally {
    clearInterval(heartbeat);
  }
}

const checkOnly = process.argv.includes("--check");
if (checkOnly) {
  await pool.query(
    'SELECT mode, snapshot, checkpoint, "leaseUntil" FROM "CopilotRun" LIMIT 0',
  );
  if (model.provider !== "openai" && !apiKey)
    throw Error(`Missing ${model.provider} credential`);
  if (registry) {
    const plugin = await loadPinned(registry, await pin(registry));
    console.info("copilot.plugin", plugin.info);
    const old = await pool.query(`SELECT 1 FROM "CopilotRun"
      WHERE status IN ('queued','running') AND "expiresAt">now()
      AND snapshot->'plugin' IS NULL LIMIT 1`);
    if (old.rowCount)
      throw Error("Drain previous Copilot tasks before enabling plugins");
  }
  if (process.env.COPILOT_SKILL_PATHS?.trim()) {
    const skills = await editor.discoverSkills();
    if (!skills.length) throw Error("No readable Copilot skills");
    for (const skill of skills) await skill.read();
  }
  console.info("copilot.worker: configuration and task table verified");
}

// The service can be deployed with AI disabled. Do not consume unconfigured work.
if (!apiKey) console.warn("copilot.worker: no model credentials configured");
let sweep = 0;
while (!checkOnly && !stopping.signal.aborted) {
  try {
    if (Date.now() >= sweep) {
      await pool.query(`DELETE FROM "CopilotRun" WHERE "expiresAt"<now()`);
      sweep = Date.now() + 3600000;
    }
    const job = apiKey ? await claim() : null;
    if (job) await execute(job);
    else await delay(650);
  } catch (error) {
    console.error("copilot.worker", error.code ?? error.name);
    await delay(2000);
  }
}
await pool.end();
