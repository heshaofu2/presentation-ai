import { createJiti } from "jiti";
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";

const load = createJiti(import.meta.url, {
  alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
  jsx: { runtime: "automatic" },
});
const { applyOperations } = await load.import(
  "@/lib/presentation/card-copilot",
);
const { indexedCard, stage, project } = await load.import(
  "@/lib/presentation/copilot-draft",
);
const { compileChanges } = await load.import("@/lib/presentation/compile-changes");
const para = (text) => ({ type: "p", children: [{ text, bold: true }] });
const row = (type, names) => ({
  type: "tr",
  children: names.map((text) => ({ type, children: [para(text)] })),
});
const table = {
  type: "table",
  id: "options",
  colSizes: [200, 220],
  children: [row("th", ["方案", "开发成本"]), row("td", ["网页", ""])],
};
const slides = [
  { id: "intro", content: [para("按首次开发工时比较")] },
  { id: "card", content: [table, para("为周报选两个候选方案。")] },
];
const current = slides[1];
function edit(card, operations) {
  const deck = { slides: [card], theme: "mystique" };
  const groups = stage(
    deck,
    [],
    { title: "edit", changes: [{ op: "edit", id: card.id, operations }] },
    { mode: "slide", slideId: card.id },
  );
  return project(deck, groups).slides[0];
}
test("successive edits preserve marks, neighbouring content and the original until apply", () => {
  const first = applyOperations(current, [
    { op: "text", path: [0, 1, 1, 0, 0], value: "待估算" },
  ]);
  const draft = applyOperations(first, [
    { op: "background", path: [0, 0, 1], color: "#eeeeff" },
  ]);
  assert.deepEqual(
    draft.content[0].children[1].children[1].children[0],
    para("待估算"),
  );
  assert.equal(draft.content[0].children[0].children[1].background, "#eeeeff");
  assert.deepEqual(draft.content[1], current.content[1]);
  assert.equal(table.children[1].children[1].children[0].children[0].text, "");
  assert.equal(current.content[0], table);
});

test("table edits and component conversion are scoped and atomic", () => {
  const result = applyOperations(current, [
    { op: "insertColumn", path: [0], index: 2, values: ["维护成本", "低"] },
    {
      op: "insertRow",
      path: [0],
      index: 2,
      values: ["小程序", "待估算", "中"],
    },
  ]);
  assert.equal(result.content[0].colSizes.length, 3);
  assert.equal(
    result.content[0].children[2].children[2].children[0].children[0].text,
    "中",
  );
  const reduced = applyOperations(result, [
    { op: "deleteRow", path: [0], index: 2 },
    { op: "deleteColumn", path: [0], index: 2 },
  ]);
  assert.deepEqual(reduced.content, [
    { ...table, colSizes: [(200 * 620) / 420, (220 * 620) / 420] },
    current.content[1],
  ]);
  assert.throws(() =>
    applyOperations(current, [{ op: "deleteColumn", path: [0], index: 10 }]),
  );
  assert.throws(() =>
    applyOperations(current, [{ op: "text", path: [0, 9], value: "bad" }]),
  );
  assert.throws(() =>
    applyOperations(current, [
      { op: "insertRow", path: [0], index: 0, values: ["bad"] },
    ]),
  );
});

test("invalid tool arguments and out-of-scope requests are rejected", async () => {
  const scope = { mode: "slide", slideId: "card" };
  for (const operations of [
    [],
    [{ op: "delete", index: -1 }],
    [{ op: "text", path: [0], value: "x", slideId: "other" }],
    [{ op: "background", path: [1], color: "url(a)" }],
  ]) {
    await assert.rejects(
      compileChanges([{ op: "edit", id: "card", operations }], scope, "owner"),
    );
  }
  await assert.rejects(
    compileChanges([{ op: "delete", id: "card" }], scope, "owner"),
  );
  await assert.rejects(
    compileChanges(
      [{ op: "rewrite", id: "other", xml: "<H1>bad</H1>" }],
      scope,
      "owner",
    ),
  );
});

test("only compatible charts can be converted, and styling or moving does not erase data", () => {
  const chart = {
    type: "chart-bar",
    data: [{ label: "A", value: 1 }],
    children: [{ text: "" }],
  };
  const base = { ...current, content: [chart, para("保留")] };
  const draft = applyOperations(base, [
    { op: "chart", path: [0], type: "chart-line" },
    { op: "move", index: 0, to: 1 },
    { op: "layout", width: "L", alignment: "center" },
  ]);
  assert.equal(draft.content[1].type, "chart-line");
  assert.deepEqual(draft.content[1].data, chart.data);
  assert.equal(draft.width, "L");
  assert.throws(() =>
    applyOperations(base, [{ op: "chart", path: [0], type: "chart-bubble" }]),
  );
  assert.equal(base.content[0].type, "chart-bar");
});

test("a structural edit never corrupts a merged table", () => {
  const merged = structuredClone(current);
  merged.content[0].children[0].children[0].colSpan = 2;
  assert.throws(
    () =>
      applyOperations(merged, [{ op: "deleteColumn", path: [0], index: 0 }]),
    /copilotMerged/,
  );
});

const splitColumn = {
  op: "insertColumn",
  path: [0],
  index: 2,
  values: ["后续维护", ""],
};

test("invalid paths can be corrected from the actual textRef without guessing a neighbour", () => {
  for (const path of [
    [0, 0, 1, 0, 0, 0],
    [0, 0, 0, 1, 0, 0, 0],
  ]) {
    assert.throws(() =>
      edit(current, [{ op: "text", path, value: "bad" }, splitColumn]),
    );
  }
  const ref =
    indexedCard(current).card.content[0].children[0].children[1].children[0]
      .children[0].textRef;
  const change = { op: "text", ref, value: "首次开发" };
  const draft = edit(current, [change, splitColumn]);
  assert.deepEqual(
    draft.content[0].children[0].children.map(
      (n) => n.children[0].children[0].text,
    ),
    ["方案", "首次开发", "后续维护"],
  );
  assert.throws(() => edit(current, [{ ...splitColumn, index: 0 }, change]));
  assert.throws(() => edit(current, [{ ...change, ref: "missing" }]));
});

test("text references identify individual leaves in multiple and nested tables, including blanks", async () => {
  const nested = structuredClone(table);
  nested.children[0].children[1].children[0].children.push({
    text: "单位",
    italic: true,
  });
  const card = {
    ...current,
    content: [para("标题"), table, { type: "column", children: [nested] }],
  };
  const before = structuredClone(card);
  const data = indexedCard(card);
  const first = data.card.content[1];
  const second = data.card.content[2].children[0];
  const leaf = (t, r, c, i = 0) =>
    t.children[r].children[c].children[0].children[i];
  const refs = [
    leaf(first, 1, 1),
    leaf(second, 1, 1),
    leaf(second, 0, 1),
    leaf(second, 0, 1, 1),
  ].map((n) => n.textRef);
  assert.ok(refs.every(Boolean));
  assert.equal(new Set(refs).size, refs.length);
  const draft = edit(card, [
    { op: "text", ref: refs[1], value: "待估算" },
    { op: "text", ref: refs[3], value: "工时" },
  ]);
  assert.deepEqual(draft.content[1], table);
  assert.deepEqual(
    draft.content[2].children[0].children[0].children[1].children[0].children,
    [
      { text: "开发成本", bold: true },
      { text: "工时", italic: true },
    ],
  );
  assert.deepEqual(
    draft.content[2].children[0].children[1].children[1].children[0],
    para("待估算"),
  );
  assert.deepEqual(card, before);
  assert.ok(!JSON.stringify(draft).includes("textRef"));
});
