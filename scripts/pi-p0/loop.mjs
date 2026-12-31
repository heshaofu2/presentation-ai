import { createJiti } from "jiti";
import { fileURLToPath } from "node:url";
import { createRunner } from "../copilot/loop.mjs";

const load = createJiti(import.meta.url, {
  alias: { "@": fileURLToPath(new URL("../../src", import.meta.url)) },
  jsx: { runtime: "automatic" },
});

export const run = createRunner(await load.import("../copilot/editor.ts"));
