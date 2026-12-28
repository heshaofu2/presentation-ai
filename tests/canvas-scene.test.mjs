import { createJiti } from "jiti";
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";

const load = createJiti(import.meta.url, {
  alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
});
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
