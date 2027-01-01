import { build } from "esbuild";

// The worker runs outside Next's React server loader. It never runs in a client.
await build({
  entryPoints: {
    copilot: "scripts/copilot/worker.mjs",
    plugin: "scripts/copilot/plugin.mjs",
  },
  outdir: "build",
  outExtension: { ".js": ".mjs" },
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  banner: {
    js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);',
  },
  plugins: [
    {
      name: "node-server-only",
      setup(b) {
        b.onResolve({ filter: /^server-only$/ }, () => ({
          path: "server-only",
          namespace: "marker",
        }));
        b.onLoad({ filter: /.*/, namespace: "marker" }, () => ({
          contents: "",
        }));
      },
    },
  ],
});
