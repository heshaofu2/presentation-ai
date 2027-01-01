import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import {
  discoverSkills,
  skillMetadata,
  writeTools,
  pluginManifest,
  permissionsSchema,
  referenceName,
  type PresentationSkill,
} from "./presentation-skills";

export const maxReleaseBytes = 1024 * 1024;
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const commit = z.string().regex(/^[a-f0-9]{40}$/);
const sequence = z.number().int().positive().safe();
const manifest = pluginManifest.extend({
  name: z.literal("slides-author"),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  permissions: permissionsSchema,
});
const packet = z
  .object({
    repo: z.literal("heshaofu2/slides-author"),
    ref: z.literal("refs/heads/main"),
    commit,
    sequence,
    files: z.record(z.string(), z.string()),
    hashes: z.record(z.string(), digest),
  })
  .strict();
const version = z
  .object({
    id: digest,
    commit: commit.nullable(),
    sequence: z.number().int().nonnegative().safe(),
    permissions: permissionsSchema,
    version: z.union([manifest.shape.version, z.literal("legacy")]),
  })
  .strict();
export type PluginVersion = z.infer<typeof version>;
const registry = z
  .object({
    active: version.nullable(),
    pending: version.nullable(),
    latest: version,
    decision: z.enum(["active", "pending", "rejected"]),
  })
  .strict();
type Registry = z.infer<typeof registry>;

function checkLinks(content: string, refs: Map<string, string>, main: boolean) {
  for (const match of content.matchAll(/\]\(([^)#]+)[^)]*\)/g)) {
    const link = match[1]!;
    if (link.startsWith("https://")) continue;
    if (!refs.has(main ? link : "references/" + link))
      throw Error("Missing plugin reference");
  }
}

// Validate the entire in-memory bundle. No archive paths are extracted and
// on-demand reads resolve against these exact bytes throughout the task.
function decode(raw: string) {
  if (Buffer.byteLength(raw) > maxReleaseBytes) throw Error("Oversized plugin");
  const { commit, sequence, files, hashes } = packet.parse(JSON.parse(raw));
  const paths = Object.keys(files);
  if (paths.length !== Object.keys(hashes).length)
    throw Error("Invalid plugin inventory");
  for (const file of paths) {
    const body = files[file]!;
    if (
      hash(body) !== hashes[file] ||
      Buffer.byteLength(body) > 32768 ||
      !body.trim() ||
      body.includes("\0")
    )
      throw Error("Invalid plugin file");
  }
  const config = manifest.parse(JSON.parse(files["plugin.json"]!));
  if (
    !config.skills.includes("slides-author") ||
    new Set(config.skills).size !== config.skills.length ||
    new Set(config.permissions).size !== config.permissions.length
  )
    throw Error("Invalid plugin manifest");
  const unused = new Set(paths);
  unused.delete("plugin.json");
  const skills: PresentationSkill[] = config.skills.map((name) => {
    const prefix = "skills/" + name + "/";
    const entry = prefix + "SKILL.md";
    const { meta, body } = skillMetadata(files[entry] ?? "");
    if (meta.name !== name || !body) throw Error("Invalid plugin skill");
    unused.delete(entry);
    const refs = new Map<string, string>();
    for (const file of paths) {
      if (!file.startsWith(prefix)) continue;
      const path = file.slice(prefix.length);
      if (!referenceName.test(path) || path.length > 180) continue;
      refs.set(path, files[file]!);
      unused.delete(file);
    }
    if (refs.size > 64) throw Error("Too many references");
    checkLinks(body, refs, true);
    for (const ref of refs.values()) checkLinks(ref, refs, false);
    const core =
      name === "slides-author"
        ? refs.get("references/authoring.md")
        : undefined;
    if (name === "slides-author" && (!core || refs.size !== 1))
      throw Error("Expected only portable slides-author guidance");
    return {
      ...meta,
      core,
      async read(reference?: string) {
        if (reference === undefined)
          return JSON.stringify({
            instructions: body,
            references: [...refs.keys()],
          });
        const text = refs.get(reference);
        if (text === undefined) throw Error("Unknown reference");
        return text;
      },
    };
  });
  if (unused.size) throw Error("Unexpected plugin files");
  return {
    info: {
      id: hash(raw),
      commit,
      sequence,
      version: config.version,
      permissions: config.permissions,
    },
    skills,
  };
}

async function state(dir: string) {
  return registry.parse(
    JSON.parse(await readFile(join(dir, "registry.json"), "utf8")),
  );
}
export async function pin(dir: string) {
  const { active } = await state(dir);
  if (!active) throw Error("Plugin is not approved");
  return active;
}

export async function loadPinned(dir: string, ref: unknown) {
  const expected = version.parse(ref);
  const raw = await readFile(
    join(dir, "versions", expected.id + ".json"),
    "utf8",
  );
  if (hash(raw) !== expected.id) throw Error("Pinned plugin digest mismatch");
  if (expected.version === "legacy") {
    const data = JSON.parse(raw);
    const skill: PresentationSkill = {
      name: "slides-author",
      description: data.description,
      async read(ref) {
        if (ref === undefined) return data.main;
        if (!Object.hasOwn(data.refs, ref))
          throw Error("Unknown legacy reference");
        return data.refs[ref];
      },
    };
    return { info: expected, skills: [skill] };
  }
  const release = decode(raw);
  if (!isDeepStrictEqual(release.info, expected))
    throw Error("Pinned plugin mismatch");
  return release;
}

function status(s: Registry) {
  const added =
    s.pending?.permissions.filter(
      (p) =>
        s.active?.version === "legacy" || !s.active?.permissions.includes(p),
    ) ?? [];
  return { ...s, added };
}
export async function inspect(dir: string) {
  const current = await state(dir);
  if (current.active) await loadPinned(dir, current.active);
  if (current.pending) await loadPinned(dir, current.pending);
  return status(current);
}

// The host serializes receive/approve/reject under one lock. Readers only
// observe complete states. Keep immutable versions for queued runs and retries.
async function publish(dir: string, next: Registry) {
  const tmp = join(dir, randomUUID() + ".tmp");
  await writeFile(tmp, JSON.stringify(next), { flag: "wx", mode: 0o644 });
  await rename(tmp, join(dir, "registry.json"));
  return status(next);
}
export async function receive(dir: string, input: unknown) {
  const raw = JSON.stringify(input);
  const { info } = decode(raw);
  const previous = await state(dir).catch((e: NodeJS.ErrnoException) => {
    if (e.code !== "ENOENT") throw e;
    return null;
  });
  if (previous) {
    if (previous.latest.id === info.id) return inspect(dir);
    if (previous.latest.sequence >= info.sequence)
      throw Error("Stale plugin release");
  }
  const active = previous?.active ?? null;
  const approval =
    !active ||
    active.version === "legacy" ||
    info.permissions.some((p) => !active.permissions.includes(p));
  await storeVersion(dir, info, raw);
  return publish(dir, {
    latest: info,
    active: approval ? active : info,
    pending: approval ? info : null,
    decision: approval ? "pending" : "active",
  });
}

export async function decide(
  dir: string,
  action: "approve" | "reject",
  id: string,
) {
  const current = await state(dir);
  const pending = current.pending;
  if (!pending || pending.id !== id || current.latest.id !== id)
    throw Error("Approval does not match candidate");
  if (action === "approve") await loadPinned(dir, pending);
  return publish(dir, {
    ...current,
    active: action === "approve" ? pending : current.active,
    pending: null,
    decision: action === "approve" ? "active" : "rejected",
  });
}

// Only the host bootstrap command can snapshot previously mounted material.
// Hash the documents actually exposed by the legacy reader, without inventing a Git SHA.
export async function bootstrap(dir: string, legacy: string) {
  const [skill] = await discoverSkills([legacy]);
  if (skill?.name !== "slides-author")
    throw Error("Invalid legacy installation");
  const main = await skill.read();
  const refs: Record<string, string> = {};
  for (const ref of JSON.parse(main).references)
    refs[ref] = await skill.read(ref);
  const raw = JSON.stringify({ description: skill.description, main, refs });
  const info: PluginVersion = {
    id: hash(raw),
    version: "legacy",
    sequence: 0,
    commit: null,
    permissions: [...writeTools.options],
  };
  await storeVersion(dir, info, raw);
  await writeFile(
    join(dir, "registry.json"),
    JSON.stringify({
      latest: info,
      active: info,
      pending: null,
      decision: "active",
    }),
    { flag: "wx", mode: 0o644 },
  );
  return inspect(dir);
}

async function storeVersion(dir: string, info: PluginVersion, raw: string) {
  const versions = join(dir, "versions");
  await mkdir(versions, { recursive: true });
  const tmp = join(versions, randomUUID() + ".tmp");
  await writeFile(tmp, raw, { flag: "wx", mode: 0o644 });
  await rename(tmp, join(versions, info.id + ".json"));
}
