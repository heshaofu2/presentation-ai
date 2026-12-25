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
