import { createJiti } from "jiti";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const load = createJiti(import.meta.url, {
  alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
  jsx: { runtime: "automatic" },
});
const { discoverSkills } = await load.import("@/server/presentation-skills");
async function fixture(t, name = "writing") {
  const root = await mkdtemp(join(tmpdir(), "copilot-skills-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "references"));
  const header =
    "---\nname: " +
    name +
    "\ndescription: >-\n  Prepare a slide\n  for a lesson\n---\n";
  await writeFile(
    join(root, "SKILL.md"),
    header + "original instructions [DSL](references/dsl.md)",
  );
  await writeFile(join(root, "references", "example.md"), "reference only");
  return { root, header };
}

test("only metadata appears before load; instruction and reference are read separately", async (t) => {
  const { root, header } = await fixture(t);
  const skills = await discoverSkills([root]);
  assert.equal(skills.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(skills)), [
    { name: "writing", description: "Prepare a slide for a lesson" },
  ]);
  await writeFile(join(root, "SKILL.md"), header + "updated instructions");
  const doc = await skills[0].read();
  assert.match(doc, /updated instructions/);
  assert.doesNotMatch(doc, /reference only/);
  assert.match(doc, /references\/example.md/);
  assert.match(await skills[0].read("references/example.md"), /reference only/);
});

test("invalid skills, path traversal, scripts, links and oversized references stay inaccessible", async (t) => {
  const { root } = await fixture(t);
  const bad = await fixture(t, "bad");
  await writeFile(join(bad.root, "SKILL.md"), "---\nname: nope\n---\nsecret");
  await writeFile(join(root, "secret.md"), "private");
  await symlink(join(root, "secret.md"), join(root, "references", "alias.md"));
  await writeFile(join(root, "references", "large.md"), "x".repeat(80000));
  const skills = await discoverSkills([bad.root, root, root]);
  assert.equal(skills.length, 1);
  for (const reference of [
    "../secret.md",
    "references/../secret.md",
    "references/alias.md",
    "scripts/task.mjs",
    "references/large.md",
    "/etc/passwd",
  ]) {
    await assert.rejects(skills[0].read(reference));
  }
  await rm(join(root, "references"), { recursive: true });
  await symlink(root, join(root, "references"));
  await assert.rejects(skills[0].read("references/secret.md"));
});

test("slides-author delegates its DSL reference to editor rules", async (t) => {
  const { root } = await fixture(t, "slides-author");
  await writeFile(join(root, "references", "dsl.md"), "stale rules");
  const [skill] = await discoverSkills([root]);
  const doc = await skill.read();
  assert.doesNotMatch(doc, /dsl\.md/);
  assert.match(doc, /get_component_docs/);
  const output = await skill.read("references/dsl.md");
  assert.doesNotMatch(output, /stale rules/);
  assert.match(output, /get_component_docs/);
});

test("read-only plugin discovers a second skill and validates shared core links", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "copilot-plugin-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const root = join(dir, "skills", "slides-author");
  const extra = join(dir, "skills", "outline");
  await mkdir(join(root, "references"), { recursive: true });
  await mkdir(extra);
  await writeFile(
    join(root, "SKILL.md"),
    "---\nname: slides-author\ndescription: Write\n---\n[Core](references/authoring.md)",
  );
  await writeFile(
    join(extra, "SKILL.md"),
    "---\nname: outline\ndescription: Outline\n---\nOn demand",
  );
  const manifest = join(dir, "plugin.json");
  const writeManifest = (skills) =>
    writeFile(
      manifest,
      JSON.stringify({ name: "slides-author", version: "1.0.0", skills }),
    );
  await writeManifest(["slides-author", "outline"]);
  await assert.rejects(discoverSkills([dir]));
  await writeFile(join(root, "references/authoring.md"), "Keep this core");
  const found = await discoverSkills([dir]);
  assert.deepEqual(
    found.map((s) => s.name),
    ["slides-author", "outline"],
  );
  assert.equal(found[0].core, "Keep this core");
  await assert.rejects(found[0].read("scripts/slides.mjs"));
  await writeManifest(["../other"]);
  await assert.rejects(discoverSkills([dir]));
  await symlink(extra, join(dir, "skills", "outside"));
  await writeManifest(["outside"]);
  await assert.rejects(discoverSkills([dir]));
});

test("standalone authoring and packaged authoring expose the same guidance, never the local CLI", async (t) => {
  const { root } = await fixture(t, "slides-author");
  const corePath = "references/authoring.md";
  const core = "Use a before/after comparison";
  await writeFile(join(root, corePath), core);
  await writeFile(join(root, "references/cli.md"), "PRIVATE_CLI");
  await writeFile(
    join(root, "SKILL.md"),
    "---\nname: slides-author\ndescription: Write\n---\n[Core](references/authoring.md) [PRIVATE_CLI](references/cli.md)",
  );
  const [direct] = await discoverSkills([root]);
  assert.equal(direct.core, core);
  assert.doesNotMatch(await direct.read(), /PRIVATE_CLI|cli\.md/);
  await assert.rejects(direct.read("references/cli.md"));
  await writeFile(join(root, corePath), "New version");
  assert.equal(await direct.read(corePath), core);
  const [updated] = await discoverSkills([root]);
  assert.equal(updated.core, "New version");
});
