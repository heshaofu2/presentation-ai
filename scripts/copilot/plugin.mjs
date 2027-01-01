import {
  bootstrap,
  decide,
  inspect,
  maxReleaseBytes,
  receive,
} from "../../src/server/copilot-plugin.ts";

async function readPacket() {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > maxReleaseBytes) throw Error("Oversized plugin");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

async function main() {
  const dir = process.env.COPILOT_PLUGIN_DIR;
  if (!dir) throw Error("Missing COPILOT_PLUGIN_DIR");
  const [action, id] = process.argv.slice(2);
  switch (action) {
    case "bootstrap":
      return bootstrap(dir, "/legacy");
    case "receive":
      return receive(dir, await readPacket());
    case "status":
      return inspect(dir);
    case "approve":
    case "reject":
      return decide(dir, action, id);
    default:
      throw Error("Unknown plugin command");
  }
}
try {
  console.log(JSON.stringify(await main(), null, 2));
} catch (error) {
  // Never echo incoming files, front matter or credentials.
  console.error(
    "copilot.plugin:",
    error.constructor === Error
      ? error.message
      : "Invalid plugin release or inaccessible registry",
  );
  process.exitCode = 1;
}
