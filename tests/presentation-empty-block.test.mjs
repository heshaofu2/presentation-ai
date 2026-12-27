import { DatePlugin } from "@platejs/date/react";
import { createJiti } from "jiti";
import assert from "node:assert/strict";
import test from "node:test";
import { createPlateEditor } from "platejs/react";

const load = createJiti(import.meta.url);
const { isEmptyTextBlock } = await load.import(
  "../src/components/notebook/presentation/editor/utils/empty-text-block",
);
const { replaceFocusedEmptyParagraph } = await load.import(
  "../src/components/notebook/presentation/editor/utils/paletteDrop",
);

const empty = { type: "p", children: [{ text: "" }] };
const inline = (type) => ({
  type: "p",
  children: [{ text: "" }, { type, children: [{ text: "" }] }, { text: "" }],
});

test("only plain empty paragraphs and headings qualify as empty text blocks", () => {
  assert.ok(isEmptyTextBlock(empty));
  assert.ok(isEmptyTextBlock({ ...empty, type: "h1" }));
  for (const block of [
    { ...empty, type: "img" },
    { ...empty, listStyleType: "decimal" },
    { ...empty, indent: 1 },
    { ...empty, children: [{ text: "　" }] },
    { ...empty, children: [{ text: " " }] },
    ...["date", "mention", "inline_equation", "slash_input"].map(inline),
  ]) {
    assert.equal(isEmptyTextBlock(block), false, JSON.stringify(block));
  }
});

test("the palette preserves a date but replaces a genuinely empty paragraph", () => {
  for (const block of [inline("date"), empty]) {
    const editor = createPlateEditor({
      value: [structuredClone(block)],
      plugins: [DatePlugin],
    });
    editor.tf.select(editor.api.start([0]));
    const before = structuredClone(editor.children);
    const inserted = replaceFocusedEmptyParagraph(editor, {
      type: "p",
      children: [{ text: "Inserted" }],
    });
    if (block === empty) {
      assert.ok(inserted);
      assert.equal(editor.api.string([0]), "Inserted");
    } else {
      assert.equal(inserted, null);
      assert.deepEqual(editor.children, before);
    }
  }
});
