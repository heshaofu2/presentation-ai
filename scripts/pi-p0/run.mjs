import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { run } from "./loop.mjs";

const [file, path] = process.argv.slice(2);
if (!file || !path)
  throw Error(
    "Usage: node scripts/pi-p0/run.mjs snapshot.json checkpoint.json",
  );
const read = (source) => JSON.parse(readFileSync(source, "utf8"));
const job = read(file);
const started = Date.now();
try {
  const result = await run(job, {
    modelId: process.env.ARK_DEEPSEEK_MODEL,
    apiKey: process.env.ARK_API_KEY,
    signal: AbortSignal.timeout(120000),
    checkpoint: existsSync(path) ? read(path) : undefined,
    save: (state) => {
      const temp = path + "." + randomUUID();
      writeFileSync(temp, JSON.stringify(state), {
        mode: 0o600,
        flag: "wx",
      });
      renameSync(temp, path);
    },
  });
  console.log(JSON.stringify({ ...result, ms: Date.now() - started }));
  if (result.status !== "completed") process.exitCode = 1;
} catch (e) {
  console.error(
    "Pi probe did not finish:",
    e.name,
    e.status ?? "Check input, credentials and last successful checkpoint.",
  );
  process.exitCode = 1;
}
