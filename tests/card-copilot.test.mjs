import { createJiti } from "jiti";
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";

const load = createJiti(import.meta.url, {
  alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
  jsx: { runtime: "automatic" },
});
const { prepareTurn, applyOperations, commitDraft } = await load.import(
  "@/lib/presentation/card-copilot",
);
const { converse } = await load.import("@/server/card-copilot");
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
const question = "你能看到这张表格吗？";
const turn = prepareTurn(
  { slides, currentPresentationId: "deck", currentPresentationTitle: "周报" },
  current,
  { kind: "caret", paths: [[0, 1, 1, 0, 0]] },
  [],
  question,
);

test("a question sees the blank cell and previous page without a rewrite proposal", async () => {
  const result = await converse(turn, async (system, input) => {
    const data = JSON.parse(input);
    assert.equal(data.prompt, question);
    assert.equal(data.page, 2);
    assert.match(input, /按首次开发工时比较/);
    assert.equal(
      data.card.content[0].children[1].children[1].children[0].children[0].text,
      "",
    );
    assert.deepEqual(data.selection.paths, [[0, 1, 1, 0, 0]]);
    assert.match(system, /reply/);
    return JSON.stringify({ type: "reply", message: "能看到表格。" });
  });
  assert.deepEqual(result, { type: "reply", message: "能看到表格。" });
});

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
  const other = { ...slides[0], content: [para("新内容")] };
  assert.deepEqual(commitDraft([other, current], current, draft), [
    other,
    draft,
  ]);
  assert.throws(() =>
    commitDraft([{ ...current, width: "S" }], current, draft),
  );
  assert.throws(() => commitDraft([], current, draft));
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
  assert.deepEqual(reduced.content, current.content);
  const converted = applyOperations(current, [
    {
      op: "replace",
      index: 0,
      block: { type: "boxes", items: ["网页", "小程序"] },
    },
  ]);
  assert.equal(converted.content[0].type, "boxes");
  assert.deepEqual(converted.content[1], current.content[1]);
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

test("invalid proposals, unknown edits and ambiguous cross-card requests are rejected", async () => {
  const { conversation, turnResult } = await load.import(
    "@/lib/presentation/copilot-contract",
  );
  assert.ok(conversation.safeParse(turn).success);
  assert.ok(!conversation.safeParse({ ...turn, page: 1 }).success);
  for (const bad of [
    { type: "reply", message: "ok", operations: [] },
    { type: "proposal", message: "ok", operations: [] },
    {
      type: "proposal",
      message: "ok",
      operations: [{ op: "delete", index: -1 }],
    },
    {
      type: "proposal",
      message: "ok",
      operations: [{ op: "text", path: [0], value: "x", slideId: "other" }],
    },
    {
      type: "proposal",
      message: "ok",
      operations: [{ op: "background", path: [1], color: "url(a)" }],
    },
  ])
    assert.ok(!turnResult.safeParse(bad).success);
  await assert.rejects(converse(turn, async () => "{"));
  await assert.rejects(
    converse(turn, async () => JSON.stringify({ text: ["改写"] })),
  );
});

test("questions about an active draft see its contents and earlier turns", async () => {
  const draft = applyOperations(current, [
    { op: "text", path: [0, 1, 1, 0, 0], value: "低" },
  ]);
  const history = [{ role: "user", content: "先只补网页这一行", page: 2 }];
  const input = prepareTurn(
    { slides, currentPresentationId: "deck" },
    draft,
    null,
    history,
    "刚才的估算有依据吗？",
    current,
  );
  await converse(input, async (_system, raw) => {
    const data = JSON.parse(raw);
    assert.deepEqual(data.history, history);
    assert.deepEqual(data.original, current);
    assert.deepEqual(data.card, draft);
    return JSON.stringify({ type: "reply", message: "需要实际工时才能确认。" });
  });
});

test("long decks cover the last page as well as the first", async () => {
  const long = {
    ...turn,
    pages: [
      { id: "intro", content: "文".repeat(60000) },
      turn.pages[1],
      { id: "end", content: "最后一页的标准" },
    ],
  };
  const seen = [];
  const result = await converse(long, async (_system, raw) => {
    const data = JSON.parse(raw);
    if (Array.isArray(data.pages)) {
      seen.push(...data.pages);
      return data.pages.map((p) => p.content.slice(-8)).join("");
    }
    assert.match(raw, /最后一页的标准/);
    return JSON.stringify({ type: "reply", message: "已核对全文。" });
  });
  assert.equal(result.type, "reply");
  assert.equal(
    seen
      .filter((p) => p.page === 1)
      .map((p) => p.content)
      .join("").length,
    60000,
  );
  assert.ok(seen.some((p) => p.page === 3));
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
