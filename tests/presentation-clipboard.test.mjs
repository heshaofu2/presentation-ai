import { ImagePlugin } from "@platejs/media/react";
import { BlockSelectionPlugin } from "@platejs/selection/react";
import { createJiti } from "jiti";
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createPlateEditor } from "platejs/react";

const load = createJiti(import.meta.url, {
  alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
  jsx: { runtime: "automatic" },
});
const { BoxGroupPlugin, BoxItemPlugin } = await load.import(
  "@/components/notebook/presentation/editor/plugins/box-plugin",
);
const {
  copyPresentationBlocks,
  copyPresentationSlides,
  pastePresentationBlocks,
  readPresentationSlides,
} = await load.import(
  "@/components/notebook/presentation/editor/utils/presentation-clipboard",
);
const { normalizePresentationSlides } = await load.import(
  "@/components/notebook/presentation/utils/normalizePresentationSlate",
);

const paragraph = (id, text) => ({ type: "p", id, children: [{ text }] });
const boxes = {
  type: "boxes",
  id: "boxes",
  boxType: "outline",
  alignment: "center",
  children: [
    {
      type: "box-item",
      id: "left",
      children: [paragraph("left-text", "Left")],
    },
    {
      type: "box-item",
      id: "right",
      icon: "star",
      children: [paragraph("right-text", "Right")],
    },
  ],
};

const createEditor = (...value) =>
  createPlateEditor({
    value: structuredClone(value),
    plugins: [BlockSelectionPlugin, BoxGroupPlugin, BoxItemPlugin, ImagePlugin],
  });

const blockSelection = (editor) =>
  editor.getApi(BlockSelectionPlugin).blockSelection;

function createClipboard() {
  const contents = new Map();
  return {
    getData: (type) => contents.get(type) ?? "",
    setData: (type, value) => contents.set(type, value),
  };
}

test("copies boxes to another slide as a block without merging into existing text", () => {
  const source = createEditor(boxes);
  const destination = createEditor(
    paragraph("before", "Keep this text"),
    paragraph("after", "Keep this too"),
  );
  const clipboard = createClipboard();
  blockSelection(source).set("boxes");
  assert.equal(copyPresentationBlocks(source, clipboard), true);

  destination.tf.select({ path: [0, 0], offset: 5 });
  assert.equal(pastePresentationBlocks(destination, clipboard, false), true);

  const [before, pasted, after] = destination.children;
  assert.deepEqual(before, paragraph("before", "Keep this text"));
  assert.deepEqual(after, paragraph("after", "Keep this too"));
  assert.equal(pasted.type, "boxes");
  assert.equal(pasted.boxType, "outline");
  assert.equal(pasted.alignment, "center");
  assert.notEqual(pasted.id, boxes.id);
  assert.equal(pasted.children.length, 2);
  assert.equal(pasted.children[1].icon, "star");
  assert.equal(pasted.children[1].children[0].children[0].text, "Right");
  assert.notEqual(pasted.children[1].id, boxes.children[1].id);
  assert.deepEqual(source.children, [boxes]);
});

test("can paste repeatedly into an empty paragraph or after a selected block", () => {
  const source = createEditor(boxes);
  const destination = createEditor(paragraph("empty", ""));
  const clipboard = createClipboard();
  blockSelection(source).set("boxes");
  copyPresentationBlocks(source, clipboard);

  destination.tf.select(destination.api.start([0]));
  assert.equal(pastePresentationBlocks(destination, clipboard, false), true);
  assert.equal(destination.children.length, 1);

  blockSelection(destination).set(destination.children[0].id);
  assert.equal(pastePresentationBlocks(destination, clipboard, true), true);
  assert.equal(destination.children.length, 2);
  assert.notEqual(destination.children[0].id, destination.children[1].id);
});

test("pasting a block keeps an empty list item intact", () => {
  const source = createEditor(boxes);
  const item = { ...paragraph("item", ""), listStyleType: "decimal" };
  const destination = createEditor(item);
  const clipboard = createClipboard();
  blockSelection(source).set("boxes");
  copyPresentationBlocks(source, clipboard);

  destination.tf.select(destination.api.start([0]));
  assert.equal(pastePresentationBlocks(destination, clipboard, false), true);
  assert.equal(destination.children[0].type, "boxes");
  assert.deepEqual(destination.children[1], item);
});

test("a copied box item pastes as a sibling inside Boxes or as its own group elsewhere", () => {
  const source = createEditor(boxes);
  const clipboard = createClipboard();
  blockSelection(source).set("right");
  assert.equal(copyPresentationBlocks(source, clipboard), true);

  source.tf.select(source.api.end([0, 0]));
  assert.equal(pastePresentationBlocks(source, clipboard, false), true);
  const items = source.children[0].children;
  assert.equal(items.length, 3);
  assert.equal(items[1].icon, "star");
  assert.notEqual(items[1].id, items[2].id);

  const destination = createEditor(paragraph("empty", ""));
  destination.tf.select(destination.api.start([0]));
  assert.equal(pastePresentationBlocks(destination, clipboard, false), true);
  assert.equal(destination.children[0].boxType, "outline");
  assert.equal(destination.children[0].children.length, 1);
  assert.equal(destination.children[0].children[0].icon, "star");
});

test("leaves regular text copy and paste to the existing editor", () => {
  const editor = createEditor(paragraph("paragraph", "Text"));
  const clipboard = createClipboard();
  blockSelection(editor).set("paragraph");
  assert.equal(copyPresentationBlocks(editor, clipboard), false);
  clipboard.setData("text/plain", "Regular clipboard data");
  assert.equal(pastePresentationBlocks(editor, clipboard, true), false);
  assert.deepEqual(editor.children, [paragraph("paragraph", "Text")]);
});

test("copies a complete editable slide with its settings and fresh IDs on each paste", () => {
  const source = {
    id: "original-slide",
    content: [paragraph("title", "Source slide"), boxes],
    aspectRatio: { type: "ratio", value: "16:9" },
    alignment: "center",
    bgColor: "#ebe9e1",
    layoutType: "right",
    rootImage: {
      query: "Example",
      url: "/api/slides/images/example-owner/example-image",
      imageSource: "upload",
      size: { w: "60%" },
    },
  };
  const original = structuredClone(source);
  const clipboard = createClipboard();
  copyPresentationSlides([source], clipboard);
  source.content[0].children[0].text = "Edited after copying";

  const [first, second] = normalizePresentationSlides([
    ...readPresentationSlides(clipboard),
    ...readPresentationSlides(clipboard),
  ]);
  assert.notEqual(first.id, original.id);
  assert.notEqual(first.id, second.id);
  assert.notEqual(first.content[1].children[1].id, boxes.children[1].id);
  assert.notEqual(
    first.content[1].children[1].id,
    second.content[1].children[1].id,
  );

  const withoutIds = (value) =>
    JSON.parse(
      JSON.stringify(value, (key, child) => (key === "id" ? undefined : child)),
    );
  assert.deepEqual(withoutIds(first), withoutIds(original));
});

test("copies slides in order and rejects an invalid batch as a whole", () => {
  const clipboard = createClipboard();
  const source = [
    { id: "b", content: [paragraph("title", "Second")] },
    { id: "a", content: [paragraph("title", "First")] },
  ];
  copyPresentationSlides(source, clipboard);
  assert.equal(clipboard.getData("text/plain"), "Second\n\nFirst");
  const pasted = normalizePresentationSlides(readPresentationSlides(clipboard));
  assert.deepEqual(
    pasted.map((s) => s.content[0].children[0].text),
    ["Second", "First"],
  );
  assert.equal(new Set([...source, ...pasted].map((s) => s.id)).size, 4);
  assert.notEqual(pasted[0].content[0].id, pasted[1].content[0].id);

  for (const invalid of [
    [],
    [source[0], null],
    [source[0], { id: "x", content: [null] }],
  ]) {
    clipboard.setData(
      "application/x-presentation-slide",
      JSON.stringify(invalid),
    );
    assert.equal(readPresentationSlides(clipboard), null);
  }
});

test("ordinary text, copied blocks and malformed slide data are not treated as slides", () => {
  const clipboard = createClipboard();
  clipboard.setData("text/plain", '{ "content": [] }');
  assert.equal(readPresentationSlides(clipboard), null);

  const source = createEditor(boxes);
  blockSelection(source).set("boxes");
  assert.equal(copyPresentationBlocks(source, clipboard), true);
  assert.equal(readPresentationSlides(clipboard), null);

  clipboard.setData("application/x-presentation-slide", "{");
  assert.equal(readPresentationSlides(clipboard), null);
  clipboard.setData(
    "application/x-presentation-slide",
    JSON.stringify({ id: "bad", content: [null] }),
  );
  assert.equal(readPresentationSlides(clipboard), null);
});

test("copies a selected uploaded image into another document without changing its asset URL or crop", () => {
  const image = {
    type: "img",
    id: "uploaded-image",
    imageSource: "upload",
    url: `/api/slides/images/source-owner/${"a".repeat(64)}`,
    width: 320,
    cropSettings: {
      objectFit: "cover",
      objectPosition: { x: 30, y: 70 },
      zoom: 1.25,
    },
    children: [{ text: "" }],
  };
  const source = createEditor(image);
  const destination = createEditor(paragraph("target", "Keep this text"));
  const clipboard = createClipboard();

  blockSelection(source).set(image.id);
  assert.equal(copyPresentationBlocks(source, clipboard), true);
  destination.tf.select(destination.api.end([0]));
  assert.equal(pastePresentationBlocks(destination, clipboard, false), true);

  assert.deepEqual(destination.children[0], paragraph("target", "Keep this text"));
  assert.notEqual(destination.children[1].id, image.id);
  assert.deepEqual({ ...destination.children[1], id: image.id }, image);
  assert.deepEqual(source.children, [image]);
});

test("uploaded edge images without a prompt keep their asset and layout on load", () => {
  const url = "/api/slides/images/owner/asset";
  for (const layoutType of ["right", "left", "vertical"]) {
    const rootImage = { url, size: { w: "50%" } };
    const [slide] = normalizePresentationSlides([
      { id: "slide", layoutType, rootImage, content: [paragraph("p", "Body")] },
    ]);
    assert.deepEqual(slide.rootImage, { ...rootImage, query: "" });
    assert.equal(slide.layoutType, layoutType);
    assert.equal(slide.content[0].children[0].text, "Body");
    assert.deepEqual(rootImage, { url, size: { w: "50%" } });
  }
  const rootImage = { url, query: "existing prompt" };
  const [slide] = normalizePresentationSlides([
    { id: "slide", rootImage, content: [paragraph("p", "Body")] },
  ]);
  assert.deepEqual(slide.rootImage, rootImage);
});
