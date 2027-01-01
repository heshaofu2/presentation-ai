import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createJiti } from "jiti";
import { release, hashes } from "./plugin-fixture.mjs";

const plugin = await createJiti(import.meta.url).import(
  "../src/server/copilot-plugin.ts",
);
async function setup(t) {
  const root = await mkdtemp(join(tmpdir(), "plugin-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}
test("first install, exact approval, hot switch, checkpoint pin, rollback and stale delivery", async (t) => {
  const dir = await setup(t);
  const first = await plugin.receive(dir, release(1));
  assert.equal(first.active, null);
  assert.equal(first.pending.commit, "1".repeat(40));
  await assert.rejects(plugin.pin(dir));
  await assert.rejects(plugin.decide(dir, "approve", "0".repeat(64)));
  await plugin.decide(dir, "approve", first.pending.id);
  const v1 = await plugin.pin(dir);
  assert.deepEqual((await plugin.receive(dir, release(1))).active, v1);
  const second = await plugin.receive(dir, release(2));
  assert.equal(second.active.commit, "2".repeat(40));
  assert.equal(
    (await plugin.loadPinned(dir, v1)).skills[0].core,
    "fixture instructions 1",
  );
  assert.equal(
    (await plugin.loadPinned(dir, await plugin.pin(dir))).skills[0].core,
    "fixture instructions 2",
  );
  await assert.rejects(plugin.receive(dir, release(1)));
  const extra = await plugin.receive(
    dir,
    release(3, ["edit_block", "insert_slide"]),
  );
  assert.deepEqual(extra.active, second.active);
  assert.deepEqual(extra.added, ["insert_slide"]);
  const next = await plugin.receive(
    dir,
    release(4, ["edit_block", "insert_slide"]),
  );
  await assert.rejects(plugin.decide(dir, "approve", extra.pending.id));
  await plugin.decide(dir, "reject", next.pending.id);
  assert.deepEqual(await plugin.pin(dir), second.active);
  const allowed = await plugin.receive(
    dir,
    release(5, ["edit_block", "insert_slide"]),
  );
  await plugin.decide(dir, "approve", allowed.pending.id);
  const revert = await plugin.receive(
    dir,
    release(6, ["edit_block"], "fixture instructions 1"),
  );
  assert.equal(
    (await plugin.loadPinned(dir, revert.active)).skills[0].core,
    "fixture instructions 1",
  );
  assert.equal(revert.active.commit, "6".repeat(40));
  assert.equal(revert.pending, null);
});
test("invalid source, tool, path, hash or reference cannot replace a valid version", async (t) => {
  const dir = await setup(t);
  const { pending } = await plugin.receive(dir, release(1));
  await plugin.decide(dir, "approve", pending.id);
  const prior = await plugin.pin(dir);
  for (const bad of [
    { ...release(2), repo: "other/repo" },
    { ...release(2), ref: "refs/heads/feat" },
    release(2, ["shell"]),
    release(2, ["edit_block"], "   "),
    release(2, ["edit_block"], "[missing](missing.md)"),
    release(2, ["edit_block"], "blocked", "scripts/run.sh"),
    release(2, ["edit_block"], "blocked", "references/../bad.md"),
    { ...release(2), hashes: {} },
  ]) {
    await assert.rejects(plugin.receive(dir, bad));
    assert.deepEqual(await plugin.pin(dir), prior);
  }
  const path = join(dir, "versions", prior.id + ".json");
  await writeFile(path, (await readFile(path, "utf8")) + " ");
  await assert.rejects(plugin.loadPinned(dir, prior));
  await assert.rejects(plugin.loadPinned(dir, { ...prior, id: "../invalid" }));
});

test("bootstrap records the actual legacy text without inventing a Git version", async (t) => {
  const source = await setup(t),
    dir = await setup(t);
  const path = join(source, "SKILL.md");
  await writeFile(
    path,
    "---\nname: slides-author\ndescription: Legacy\n---\nprevious",
  );
  const legacy = (await plugin.bootstrap(dir, source)).active;
  assert.equal(legacy.commit, null);
  await writeFile(path, "updated");
  assert.match(
    await (await plugin.loadPinned(dir, legacy)).skills[0].read(),
    /previous/,
  );
  const first = await plugin.receive(dir, release(1));
  assert.deepEqual(first.active, legacy);
  assert.deepEqual(first.added, ["edit_block"]);
  await writeFile(join(dir, "versions", first.pending.id + ".json"), "broken");
  await assert.rejects(plugin.decide(dir, "approve", first.pending.id));
  assert.deepEqual(await plugin.pin(dir), legacy);
  await plugin.decide(dir, "reject", first.pending.id);
  assert.deepEqual(await plugin.pin(dir), legacy);
});
test("additional declared skills are isolated by release including on-demand references", async (t) => {
  const dir = await setup(t);
  const bundle = (n) => {
    const v = release(n);
    const m = JSON.parse(v.files["plugin.json"]);
    m.skills.push("outline");
    v.files["plugin.json"] = JSON.stringify(m);
    v.files["skills/outline/SKILL.md"] =
      "---\nname: outline\ndescription: Outline\n---\n[Example](references/example.md)";
    v.files["skills/outline/references/example.md"] = "example " + n;
    v.hashes = hashes(v.files);
    return v;
  };
  const first = await plugin.receive(dir, bundle(1));
  await plugin.decide(dir, "approve", first.pending.id);
  const old = await plugin.pin(dir);
  await plugin.receive(dir, bundle(2));
  const previous = await plugin.loadPinned(dir, old);
  const current = await plugin.loadPinned(dir, await plugin.pin(dir));
  assert.equal(
    await previous.skills[1].read("references/example.md"),
    "example 1",
  );
  assert.equal(
    await current.skills[1].read("references/example.md"),
    "example 2",
  );
  await assert.rejects(current.skills[1].read("../authoring.md"));
});
