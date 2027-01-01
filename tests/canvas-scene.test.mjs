import { createJiti } from "jiti";
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";

const load = createJiti(import.meta.url, {
  alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
});
const { getCanvasSummary } = await load.import("@/lib/presentation/canvas-summary");
const { saveCanvasFiles, uploadCanvasImage } = await load.import("@/lib/presentation/canvas-scene");

test("reused image references survive a scene edit without duplicate or unused assets", async () => {
  const retained = { id: "photo", version: 1, url: "/photo" };
  const removed = { id: "removed", url: "/removed" };
  const image = { type: "image", fileId: retained.id };
  const files = { photo: { ...retained, dataURL: "unused for an existing image" } };
  assert.deepEqual(await saveCanvasFiles([image, image], files, [removed, retained]), [retained]);
  assert.deepEqual(await saveCanvasFiles([], files, [retained]), []);
});

test("a missing pasted image prevents committing an incomplete scene", async () => {
  await assert.rejects(saveCanvasFiles([{ type: "image", fileId: "photo" }], {}, []), /missing/);
});

test("browser uploads reject storage failures and can be retried", async t => {
  const image = new Blob(["image"], { type: "image/png" });
  const post = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "/api/slides/images");
    assert.equal(options.method, "POST");
    assert.equal(options.headers["x-slide-upload"], "1");
    assert.equal(options.body, image);
    return Response.json({ url: "/stored-preview" });
  });
  post.mock.mockImplementationOnce(async () => new Response(null, { status: 503 }));
  await assert.rejects(uploadCanvasImage(image), /saveFailed/);
  assert.equal(await uploadCanvasImage(image), "/stored-preview");
});

test("canvas summary reads nonempty live labels in order without modifying the canvas", () => {
  const canvas = {
    type: "excalidraw",
    url: "/preview",
    scene: {
      elements: [
        { type: "text", text: "  浏览器 " },
        { type: "arrow", text: "geometry" },
        { type: "text", text: "已删除", isDeleted: true },
        { type: "text", text: "  " },
        { type: "text", text: "服务器" },
      ],
      files: [{ url: "/attachment" }],
    },
  };
  const original = structuredClone(canvas);
  assert.equal(getCanvasSummary(canvas), "浏览器 / 服务器");
  assert.deepEqual(canvas, original);
});

test("canvas summary handles missing scenes and bounds long text", () => {
  assert.equal(getCanvasSummary({ type: "excalidraw", url: "/preview" }), "");
  assert.equal(getCanvasSummary({ scene: { elements: [] } }), "");
  const text = "字".repeat(1200);
  const canvas = { scene: { elements: [{ type: "text", text }] } };
  assert.equal(getCanvasSummary(canvas), text);
  canvas.scene.elements.push({ type: "text", text: "其他文字" });
  assert.equal(getCanvasSummary(canvas), text + "…");
});
