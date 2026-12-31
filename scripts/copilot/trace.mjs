import { mkdir, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";

// Private debugging only. No headers, tokens, hidden reasoning, or cross-run
// logging. Scope the capture to one known request ID, outside the web root.
export function traceFor(job, env = process.env) {
  const dir = env.COPILOT_TRACE_DIR;
  if (!dir || env.COPILOT_TRACE_RUN_ID !== job.id) return;
  if (!isAbsolute(dir) || !/^[-a-z0-9]+$/i.test(job.id))
    throw Error("Invalid trace destination");
  const path = join(dir, job.id);
  return async (entry) => {
    await mkdir(path, { recursive: true, mode: 0o700 });
    const body = JSON.stringify(
      entry,
      (key, value) => {
        if (
          /^(authorization|apiKey|api_key|cookie|access_token|password|secret|reasoning_content|thinkingContent)$/i.test(
            key,
          )
        )
          return "[redacted]";
        if (typeof value === "string")
          return value
            .replace(
              /Bearer\s+[^\s"\\]+|slides_(?:edit_)?[a-f0-9]{64}|sk-[\w-]{20,}/gi,
              "[redacted]",
            )
            .replace(/data:(?:image|video|audio)\/[^\s"\\]+/gi, "[media]");
        return value;
      },
      2,
    );
    await writeFile(
      join(path, `${job.attempts}-${String(entry.turn).padStart(3, "0")}.json`),
      body,
      { mode: 0o600, flag: "wx" },
    );
  };
}
