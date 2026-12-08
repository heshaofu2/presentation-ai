import {
  PathApi,
  RangeApi,
  TextApi,
  type SlateEditor,
  type TRange,
} from "platejs";

export function normalizeAiSelection(editor: SlateEditor, range: TRange) {
  const [start, end] = RangeApi.edges(range);
  const selectedText = Array.from(
    editor.api.nodes({ at: range, match: TextApi.isText, mode: "lowest" }),
  ).flatMap(([node, path]) => {
    if (!TextApi.isText(node)) return [];
    const from = PathApi.equals(start.path, path) ? start.offset : 0;
    const to = PathApi.equals(end.path, path) ? end.offset : node.text.length;
    return from < to ? [{ path, from, to }] : [];
  });
  const first = selectedText[0];
  const last = selectedText.at(-1);
  if (!first || !last) return range;

  return {
    anchor: { path: first.path, offset: first.from },
    focus: { path: last.path, offset: last.to },
  };
}

export function replaceAiTextSelection(
  editor: SlateEditor,
  selection: TRange,
  proposal: SlateEditor,
) {
  const [start, end] = RangeApi.edges(selection);
  const first = editor.api.block({ at: start });
  const last = editor.api.block({ at: end });
  const output = proposal.children;

  if (first && last && PathApi.equals(first[1], last[1])) {
    const [block] = output;
    if (output.length !== 1 || !block) return false;
    const [text] = block.children;
    if (
      block.children.length === 1 &&
      TextApi.isText(text) &&
      Object.keys(text).length === 1
    ) {
      editor.tf.insertText(text.text, { at: selection });
    } else {
      editor.tf.insertFragment(block.children, { at: selection });
    }
    return true;
  }

  if (
    output.length < 2 ||
    output.length !== editor.api.fragment(selection).length
  ) {
    return false;
  }
  editor.tf.insertFragment(output, { at: selection });
  return true;
}
