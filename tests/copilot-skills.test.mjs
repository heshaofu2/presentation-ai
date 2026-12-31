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
