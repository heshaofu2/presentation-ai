import { constants } from "node:fs";
import { open, readdir, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, isAbsolute, join } from "node:path";
import { parse } from "yaml";
import { z } from "zod";

const metadata = z.object({
  name: z
    .string()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    .max(64),
  description: z.string().trim().min(1).max(1024),
});
export type PresentationSkill = z.infer<typeof metadata> & {
  read(reference?: string): Promise<string>;
};

const header = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;
const referenceName = /^references\/[\p{L}\p{N}_-][\p{L}\p{N}._-]*\.md$/u;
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

export async function discoverSkills(
  roots = configuredRoots(),
): Promise<PresentationSkill[]> {
  const skills = new Map<string, PresentationSkill>();
  for (const path of new Set(roots.slice(0, 32))) {
    try {
      const root = await realpath(path);
      const entry = join(root, "SKILL.md");
      const front = header.exec(await readMarkdown(entry, true));
      if (!front) continue;
      const meta = metadata.parse(
        parse(front[1]!, { maxAliasCount: 0, logLevel: "silent" }),
      );
      if (skills.has(meta.name)) continue;
      // Resolve the CLI manual's component links at the editor boundary.
      const editorDSL = meta.name === "slides-author";
      const adapt = (text: string) =>
        editorDSL
          ? text.replace(
              /\[[^\]\n]*\]\((?:references\/)?dsl\.md\)/g,
              "编辑器 get_component_docs",
            )
          : text;
      skills.set(meta.name, {
        ...meta,
        async read(reference) {
          const files = await references(root);
          if (reference !== undefined) {
            if (!files.includes(reference))
              throw new Error("Unknown reference");
            if (editorDSL && reference === "references/dsl.md")
              return "Use get_component_docs with the required tags for the editor's current DSL.";
            return adapt(await readMarkdown(join(root, reference)));
          }
          const source = await readMarkdown(entry);
          if (!source.startsWith(front[0])) throw new Error("Skill changed");
          return JSON.stringify({
            instructions: adapt(source.slice(front[0].length).trim()),
            references: files.filter(
              (f) => !editorDSL || f !== "references/dsl.md",
            ),
          });
        },
      });
    } catch {
      // Missing or malformed optional skills cannot block regular editing.
    }
  }
  return [...skills.values()];
}
