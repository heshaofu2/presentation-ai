import { H1Plugin } from "@platejs/basic-nodes/react";
import { createJiti } from "jiti";
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createPlateEditor, createPlatePlugin } from "platejs/react";

const load = createJiti(import.meta.url, {
  alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
});
const { PresentationHeadingBreakPlugin } = await load.import(
  "@/components/notebook/presentation/editor/plugins/presentation-heading-break-plugin",
);

const title = "直接给客户交付结果";
const block = (type, id, text = "") => ({ type, id, children: [{ text }] });
const createEditor = (...value) =>
  createPlateEditor({
    value,
    plugins: [
      H1Plugin.configure({ rules: { break: { empty: "reset" } } }),
      createPlatePlugin({ key: "presentation-title", node: { isElement: true } }),
      PresentationHeadingBreakPlugin,
    ],
  });

test("Enter at the end of a slide heading reuses the following empty paragraph", () => {
  for (const type of ["h1", "presentation-title"]) {
    const heading = block(type, "heading", title);
    const empty = block("p", "empty");
    const body = block("p", "body", "Keep this text");
    const editor = createEditor(heading, empty, body);

    editor.tf.select(editor.api.end([0]));
    editor.tf.insertBreak();

    assert.deepEqual(editor.children, [heading, empty, body]);
    assert.deepEqual(editor.selection?.focus, { path: [1, 0], offset: 0 });
  }
});

test("Enter at the end of a slide heading creates one paragraph when needed", () => {
  for (const following of [
    [],
    [block("p", "body", "Keep this text")],
    [{ ...block("p", "indented"), indent: 1 }],
    [{ ...block("p", "numbered"), listStyleType: "decimal" }],
  ]) {
    const editor = createEditor(block("h1", "heading", title), ...following);

    editor.tf.select(editor.api.end([0]));
    editor.tf.insertBreak();

    assert.equal(editor.children.length, following.length + 2);
    assert.equal(editor.children[1].type, "p");
    assert.equal(editor.api.string([1]), "");
    assert.deepEqual(editor.children.slice(2), following);
    assert.deepEqual(editor.selection?.focus, { path: [1, 0], offset: 0 });
  }
});

test("Enter inside a heading still splits the text", () => {
  const editor = createEditor(block("h1", "heading", title), block("p", "empty"));

  editor.tf.select({ path: [0, 0], offset: 2 });
  editor.tf.insertBreak();

  assert.equal(editor.api.string([0]), "直接");
  assert.equal(editor.api.string([1]), "给客户交付结果");
  assert.equal(editor.children[2].id, "empty");
});

test("Enter on an empty heading still resets it to a paragraph", () => {
  const editor = createEditor(block("h1", "heading"), block("p", "empty"));

  editor.tf.select(editor.api.start([0]));
  editor.tf.insertBreak();

  assert.deepEqual(editor.children.map(({ type }) => type), ["p", "p"]);
  assert.deepEqual(editor.selection?.focus, { path: [0, 0], offset: 0 });
});
