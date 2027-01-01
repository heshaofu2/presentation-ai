import { constants } from "node:fs";
import { open, readdir, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, isAbsolute, join } from "node:path";
import { parse } from "yaml";
import { z } from "zod";

export const writeTools = z.enum([
  "edit_block",
  "write_dsl",
  "insert_slide",
  "delete_slide",
  "move_slide",
  "set_theme",
]);
export const permissionsSchema = z
  .array(writeTools)
  .max(writeTools.options.length);
const metadata = z.object({
  name: z
    .string()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    .max(64),
  description: z.string().trim().min(1).max(1024),
});
export type PresentationSkill = z.infer<typeof metadata> & {
  core?: string;
  permissions?: z.infer<typeof permissionsSchema>;
  read(reference?: string): Promise<string>;
};

const header = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;
export const referenceName =
  /^references\/[\p{L}\p{N}_-][\p{L}\p{N}._-]*\.md$/u;
const maxBytes = 32 * 1024;

// A configured root may be an installation symlink. Files below it may not
// redirect the reader, even when the references directory itself is a link.
async function readMarkdown(path: string, metadataOnly = false) {
  const file = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > maxBytes)
      throw new Error("Invalid Skill file");
    const buf = Buffer.alloc(metadataOnly ? 4096 : maxBytes + 1);
    const { bytesRead } = await file.read(buf);
    if (bytesRead > maxBytes) throw new Error("Skill file too large");
    return buf.toString("utf8", 0, bytesRead);
  } finally {
    await file.close();
  }
}

async function references(root: string) {
  const dir = join(root, "references");
  if ((await realpath(dir).catch(() => null)) !== dir) return [];
  const files = await readdir(dir, { withFileTypes: true });
  return files
    .filter((f) => f.isFile())
    .map((f) => "references/" + f.name)
    .filter((name) => name.length <= 180 && referenceName.test(name))
    .sort()
    .slice(0, 64);
}

function configuredRoots() {
  const paths = process.env.COPILOT_SKILL_PATHS;
  if (paths !== undefined)
    return paths
      .split(delimiter)
      .map((p) => p.trim())
      .filter(isAbsolute);
  // A developer's other installed skills are private unless explicitly enabled.
  return process.env.NODE_ENV === "development"
    ? [join(homedir(), ".agents/skills/slides-author")]
    : [];
}

export const pluginManifest = z
  .object({
    name: metadata.shape.name,
    version: z.string().min(1).max(64),
    skills: z.array(metadata.shape.name).min(1).max(32),
    permissions: permissionsSchema.optional(),
  })
  .strict();

export function skillMetadata(source: string) {
  const front = header.exec(source);
  if (!front) throw Error("Missing skill metadata");
  const meta = metadata.parse(
    parse(front[1]!, { maxAliasCount: 0, logLevel: "silent" }),
  );
  return { meta, front, body: source.slice(front[0].length).trim() };
}

async function readSkill(
  root: string,
  expected?: string,
): Promise<PresentationSkill> {
  const entry = join(root, "SKILL.md");
  const source = await readMarkdown(entry, !expected);
  const { meta, front } = skillMetadata(source);
  if (expected && meta.name !== expected)
    throw Error("Skill directory mismatch");

  const editorDSL = meta.name === "slides-author";
  const corePath = "references/authoring.md";
  if (expected || editorDSL) {
    const files = await references(root);
    if (expected) {
      for (const link of source.matchAll(/\]\((references\/[^)#]+)[^)]*\)/g))
        if (!files.includes(link[1]!)) throw Error("Missing skill reference");
    }
    if (
      editorDSL &&
      (expected || files.includes(corePath) || source.includes(corePath))
    ) {
      if (!files.includes(corePath))
        throw Error("Missing slides-author guidance");
      const core = await readMarkdown(join(root, corePath));
      if (!core.trim()) throw Error("Empty slides-author guidance");
      // A source checkout may also contain host-specific CLI instructions.
      // Freeze only the portable authoring rules for this run.
      return {
        ...meta,
        core,
        async read(reference) {
          if (reference === corePath) return core;
          if (reference !== undefined) throw Error("Unknown reference");
          return JSON.stringify({ instructions: core, references: [] });
        },
      };
    }
  }
  // Legacy standalone installs may still link to the CLI's static DSL manual.
  const adapt = (text: string) =>
    editorDSL
      ? text.replace(
          /\[[^\]\n]*\]\((?:references\/)?dsl\.md\)/g,
          "编辑器 get_component_docs",
        )
      : text;
  const skill: PresentationSkill = {
    ...meta,
    async read(reference) {
      const files = await references(root);
      if (reference !== undefined) {
        if (!files.includes(reference)) throw Error("Unknown reference");
        if (editorDSL && reference === "references/dsl.md")
          return "Use get_component_docs with the required tags for the editor's current DSL.";
        return adapt(await readMarkdown(join(root, reference)));
      }
      const current = await readMarkdown(entry);
      if (!current.startsWith(front[0])) throw Error("Skill changed");
      return JSON.stringify({
        instructions: adapt(current.slice(front[0].length).trim()),
        references: files.filter(
          (f) => !editorDSL || f !== "references/dsl.md",
        ),
      });
    },
  };
  return skill;
}

export async function discoverSkills(
  roots = configuredRoots(),
): Promise<PresentationSkill[]> {
  const skills = new Map<string, PresentationSkill>();
  for (const path of new Set(roots.slice(0, 32))) {
    const root = await realpath(path).catch(() => null);
    if (!root) continue;
    const files = await readdir(root).catch(() => [] as string[]);
    if (!files.includes("plugin.json")) {
      // Missing or malformed optional standalone skills do not block editing.
      const skill = await readSkill(root).catch(() => null);
      if (skill && !skills.has(skill.name)) skills.set(skill.name, skill);
      continue;
    }
    // A configured bundle is a unit. Never silently activate a partial package.
    const config = pluginManifest.parse(
      JSON.parse(await readMarkdown(join(root, "plugin.json"))),
    );
    for (const name of config.skills) {
      const dir = join(root, "skills", name);
      if (skills.has(name) || (await realpath(dir)) !== dir)
        throw Error("Invalid plugin directory");
      const skill = await readSkill(dir, name);
      if (name === "slides-author") skill.permissions = config.permissions;
      skills.set(name, skill);
    }
  }
  return [...skills.values()];
}
