import { createHash } from "node:crypto";
export function release(
  sequence,
  permissions = ["edit_block"],
  core = "fixture instructions " + sequence,
  extra,
) {
  const files = {
    "plugin.json": JSON.stringify({
      name: "slides-author",
      version: "1.0.0",
      skills: ["slides-author"],
      permissions,
    }),
    "skills/slides-author/SKILL.md":
      "---\nname: slides-author\ndescription: Create slides\n---\n[core](references/authoring.md)",
    "skills/slides-author/references/authoring.md": core,
  };
  if (extra) files["skills/slides-author/" + extra] = "extra";
  return {
    repo: "heshaofu2/slides-author",
    ref: "refs/heads/main",
    sequence,
    commit: sequence.toString(16).padStart(1, "0").repeat(40).slice(0, 40),
    files,
    hashes: hashes(files),
  };
}

export function hashes(files) {
  return Object.fromEntries(
    Object.entries(files).map(([name, text]) => [
      name,
      createHash("sha256").update(text).digest("hex"),
    ]),
  );
}
