import { createJiti } from "jiti";
import assert from "node:assert/strict";
import test from "node:test";
import { createEditor } from "platejs";

const load = createJiti(import.meta.url);
const { normalizeAiSelection, replaceAiTextSelection } = await load.import(
  "../src/components/plate/plugins/ai-selection.ts",
);

const block = (text) => ({ type: "p", children: [{ text }] });
const point = (blockIndex, offset) => ({ path: [blockIndex, 0], offset });

test("a full paragraph rewrite does not merge into its neighbors", () => {
  const editor = createEditor();
  editor.children = [
    block("Before"),
    block("Work in progress."),
    block("After"),
  ];
  const range = normalizeAiSelection(editor, {
    anchor: point(0, 6),
    focus: point(2, 0),
  });
  assert.deepEqual(range, { anchor: point(1, 0), focus: point(1, 17) });

  const proposal = createEditor();
  proposal.children = [block("In progress.")];
  assert.equal(replaceAiTextSelection(editor, range, proposal), true);
  assert.deepEqual(editor.children, [
    block("Before"),
    block("In progress."),
    block("After"),
  ]);
});

test("a single-paragraph selection rejects a proposal that adds paragraphs", () => {
  const editor = createEditor();
  editor.children = [block("Before | Source | after")];
  const proposal = createEditor();
  proposal.children = [block("Extra paragraph"), block("Replacement")];
  const range = { anchor: point(0, 9), focus: point(0, 15) };

  assert.equal(replaceAiTextSelection(editor, range, proposal), false);
  assert.deepEqual(editor.children, [block("Before | Source | after")]);
});
