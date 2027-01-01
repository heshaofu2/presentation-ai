import { createJiti } from "jiti";
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";

const load = createJiti(import.meta.url, {
  alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
  jsx: { runtime: "automatic" },
});
const {
  describeSlide,
  prepareSlideEdit,
  readSlides,
  slideMutation,
  slideSummary,
} = await load.import("@/lib/presentation/slide-edit");

const assetId = "b".repeat(64);
const page = {
  id: "body",
  bgColor: "#fff",
  alignment: "end",
  layoutType: "right",
  rootImage: {
    url: "/hero",
    query: "hero",
    cropSettings: { zoom: 2 },
    layoutType: "right",
  },
  content: [
    {
      type: "h1",
      id: "title",
      children: [
        { text: "原文", bold: true },
        { text: "副标题", color: "red" },
      ],
    },
    {
      type: "column",
      children: [
        { type: "p", children: [{ text: "原文" }] },
        { type: "img", url: "/inline", width: 282, children: [{ text: "" }] },
      ],
    },
  ],
};
const document = { slides: [{ id: "cover", content: [] }, page] };
const mutation = (operation) =>
  slideMutation.parse({
    expected: "2026-01-01T00:00:00.000Z",
    requestId: crypto.randomUUID(),
    slideId: "body",
    operation,
  });
const edit = (changes) =>
  prepareSlideEdit(mutation({ type: "edit", changes }), "owner");
const replace = (xml, replaceInlineImages = false) =>
  prepareSlideEdit(
    mutation({ type: "replace", xml, replaceInlineImages }),
    "owner",
  );
const text = { kind: "text", slot: "0.0", before: "原文", text: "新标题" };
const image = { kind: "image", slot: "1.1", assetId, alt: "替换图" };
const xml =
  '<PRESENTATION><SECTION id="body"><H1>新标题</H1><P>正文</P></SECTION></PRESENTATION>';

test("summary, stable targeting and rich text preservation", () => {
  assert.deepEqual(slideSummary(page, 1), {
    page: 2,
    slideId: "body",
    title: "原文副标题",
  });
  assert.deepEqual(
    describeSlide(page).map((f) => f.slot),
    ["0.0", "0.1", "1.0.0", "1.1", "root"],
  );
  const expected = structuredClone(document);
  expected.slides[1].content[0].children[0].text = "新标题";
  assert.deepEqual(edit([text]).apply(document).content, expected);
  assert.equal(page.content[0].children[0].text, "原文");
});

test("upload assets stay owner-bound and both image locations keep their geometry", () => {
  const op = edit([image, { ...image, slot: "root" }]);
  assert.deepEqual(op.assets, [assetId]);
  const result = op.apply(document).content.slides[1];
  for (const field of [result.rootImage, result.content[1].children[1]]) {
    assert.equal(field.url, "/api/slides/images/owner/" + assetId);
    assert.equal(field.imageSource, "upload");
  }
  assert.equal(result.rootImage.cropSettings.zoom, 2);
  assert.equal(result.content[1].children[1].width, 282);
});

test("reject ambiguous pages, invalid targets, and partial updates", () => {
  const original = structuredClone(document);
  for (const invalid of [
    text,
    { ...text, slot: "9" },
    { ...image, slot: "0.1" },
    { ...text, slot: "1.0.0", before: "不同" },
  ])
    assert.throws(() => edit([text, invalid]).apply(document));
  assert.throws(() => edit([{ ...text, slot: "__proto__" }]));
  assert.throws(() => edit([{ ...image, url: "https://example.com" }]));
  assert.throws(() => edit([text]).apply({ slides: [] }), {
    code: "SLIDE_NOT_FOUND",
  });
  assert.throws(() => readSlides({ slides: [page, page] }), {
    code: "AMBIGUOUS_SLIDE",
  });
  assert.deepEqual(document, original);
});

test("replace only the requested page, keeping page metadata and the original hero", () => {
  assert.throws(() => replace(xml).apply(document), { code: "INLINE_IMAGES" });
  assert.throws(() => replace(xml.replace("body", "cover")), {
    code: "WRONG_SLIDE",
  });
  assert.throws(
    () =>
      replace(
        xml.replace(
          "</PRESENTATION>",
          '<SECTION id="extra"><H1>extra</H1></SECTION></PRESENTATION>',
        ),
      ),
    { code: "PAGE_COUNT" },
  );
  const [cover, updated] = replace(xml, true).apply(document).content.slides;
  assert.deepEqual(cover, document.slides[0]);
  assert.equal(updated.content[0].children[0].text, "新标题");
  assert.deepEqual({ ...updated, content: page.content }, page);
  assert.throws(
    () =>
      replace(xml, true).apply({ slides: [{ ...page, isImageSlide: true }] }),
    { code: "IMAGE_ONLY" },
  );
});

const shape = {
  id: "label",
  type: "text",
  text: "企业机房",
  x: 10,
  y: 20,
  width: 100,
  height: 30,
  groupIds: ["private"],
  fontSize: 24,
};
const canvas = {
  type: "insert-canvas",
  previewAssetId: assetId,
  scene: {
    elements: [shape],
    appState: { viewBackgroundColor: "#ffffff" },
    files: [],
  },
};
const insert = (op = canvas) => prepareSlideEdit(mutation(op), "owner");

test("append a native canvas without rebuilding the slide, or update a specific canvas in place", () => {
  const op = insert();
  assert.deepEqual(op.assets, [assetId]);
  const result = op.apply(document).content;
  const block = result.slides[1].content.at(-1);
  assert.ok(block.id);
  assert.equal(block.type, "excalidraw");
  assert.deepEqual(block.scene.elements, [shape]);
  assert.equal(block.url, "/api/slides/images/owner/" + assetId);
  assert.deepEqual(block.children, [{ text: "" }]);
  assert.deepEqual(result.slides[1].content.slice(0, -1), page.content);
  assert.deepEqual(result.slides[0], document.slides[0]);
  assert.equal(document.slides[1].content.length, 2);
  const changed = insert({
    ...canvas,
    replaceId: block.id,
    previewAssetId: "d".repeat(64),
  }).apply(result);
  assert.equal(changed.content.slides[1].content.length, 3);
  assert.equal(changed.content.slides[1].content[2].id, block.id);
  assert.notEqual(changed.content.slides[1].content[2].url, block.url);
  for (const replaceId of ["title", "unknown"])
    assert.throws(() => insert({ ...canvas, replaceId }).apply(result), {
      code: "CANVAS_NOT_FOUND",
    });
  assert.throws(() => op.apply({ slides: [{ ...page, isImageSlide: true }] }), {
    code: "IMAGE_ONLY",
  });
});

test("only use owner-bound image assets referenced by the scene", () => {
  const photo = {
    id: "photo",
    assetId: "c".repeat(64),
    mimeType: "image/png",
    created: 1,
    version: 2,
  };
  const scene = {
    ...canvas.scene,
    elements: [{ ...shape, type: "image", fileId: "photo" }],
    files: [photo],
  };
  const op = insert({ ...canvas, scene });
  assert.deepEqual(op.assets, [assetId, photo.assetId]);
  const block = op.apply(document).content.slides[1].content.at(-1);
  assert.deepEqual(block.scene.files, [
    {
      id: "photo",
      mimeType: "image/png",
      created: 1,
      version: 2,
      url: "/api/slides/images/owner/" + photo.assetId,
    },
  ]);
  for (const files of [
    [],
    [photo, photo],
    [{ ...photo, id: "other" }],
    [{ ...photo, url: "https://example.org" }],
  ])
    assert.throws(() => insert({ ...canvas, scene: { ...scene, files } }));
});

test("reject invalid or unsafe scenes before changing a document", () => {
  for (const elements of [
    [],
    [shape, shape],
    [{ ...shape, x: null }],
    [{ ...shape, isDeleted: true }],
    [{ ...shape, text: undefined }],
    [{ ...shape, type: "arrow", points: [[1, 1]] }],
    [{ ...shape, type: "iframe" }],
    [{ ...shape, link: "javascript:void(0)" }],
  ]) {
    assert.throws(() =>
      insert({ ...canvas, scene: { ...canvas.scene, elements } }),
    );
  }
  assert.throws(() =>
    insert({ ...canvas, previewAssetId: "https://example.org" }),
  );
  assert.throws(() =>
    insert({
      ...canvas,
      scene: { ...canvas.scene, appState: { collaborators: {} } },
    }),
  );
});

const pagesXml = `<PRESENTATION>
  <SECTION id="one"><H1>一</H1></SECTION>
  <SECTION id="two"><H1>二</H1><IMG asset="${assetId}" alt="图"/></SECTION>
</PRESENTATION>`;
const addPages = (position, xml = pagesXml) =>
  prepareSlideEdit(mutation({ type: "insert", position, xml }), "owner");

test("insert before or after an anchor without replacing any existing page", () => {
  const anchor = { ...page, isImageSlide: true, hidden: true };
  const original = { slides: [document.slides[0], anchor] };
  const snapshot = structuredClone(original);
  const op = addPages("before");
  assert.deepEqual(op.assets, [assetId]);
  assert.deepEqual(op.insertedSlideIds, ["one", "two"]);
  const { slides } = op.apply(original).content;
  assert.deepEqual(
    slides.map((s) => s.id),
    ["cover", "one", "two", "body"],
  );
  assert.deepEqual([slides[0], slides[3]], snapshot.slides);
  assert.equal(slides[2].rootImage.url, "/api/slides/images/owner/" + assetId);
  const single = addPages("after", xml.replace('id="body"', ""));
  const result = single.apply(original).content.slides;
  assert.deepEqual(result.slice(0, 2), snapshot.slides);
  assert.deepEqual(single.insertedSlideIds, [result[2].id]);
  assert.deepEqual(original, snapshot);
});

test("invalid insertions reject the whole batch", () => {
  const snapshot = structuredClone(document);
  assert.throws(() => addPages("over"));
  assert.throws(() => addPages("before", "<PRESENTATION/>"));
  assert.throws(
    () => addPages("before", pagesXml.replace("<H1>二</H1>", "<P>二</P>")),
    {
      code: "INVALID_PAGE_TITLE",
    },
  );
  assert.throws(() => addPages("after", pagesXml.replace("two", "one")), {
    code: "DUPLICATE_SLIDE_ID",
  });
  assert.throws(
    () => addPages("after", pagesXml.replace("two", "cover")).apply(document),
    {
      code: "DUPLICATE_SLIDE_ID",
    },
  );
  assert.throws(() => addPages("before").apply({ slides: [] }), {
    code: "SLIDE_NOT_FOUND",
  });
  assert.deepEqual(document, snapshot);
});
