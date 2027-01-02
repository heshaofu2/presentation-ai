import { createJiti } from "jiti";
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
const load = createJiti(import.meta.url, {
  alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
  jsx: { runtime: "automatic" },
});
const para = (text) => ({ type: "h1", children: [{ text }] });
const base = {
  slides: ["a", "b", "c"].map((id) => ({ id, content: [para(id)] })),
  theme: "mystique",
  customThemeData: null,
  themeDataByTheme: {},
};
const deck = { mode: "deck", slideId: "a" };
const single = { mode: "slide", slideId: "a" };
const split = [
  { op: "rewrite", id: "a", xml: "<H1>同名冲突</H1>" },
  {
    op: "insert",
    after: "a",
    xml: '<H1>清洗</H1><STEPS variant="arrow"><DIV><H2>核实</H2><P>查记录</P></DIV></STEPS>',
  },
];
test("split is indivisible, theme and deletion selectable, original unchanged", async () => {
  const { compileChanges } = await load.import("@/lib/presentation/compile-changes");
  const { stage, project } = await load.import(
    "@/lib/presentation/copilot-draft",
  );
  let groups = [];
  for (const edits of [
    split,
    [{ op: "delete", id: "b" }],
    [{ op: "theme", theme: "ocean" }],
  ]) {
    const changes = await compileChanges(edits, deck, "test");
    groups = stage(base, groups, { title: edits[0].op, changes }, deck);
  }
  assert.equal(groups.length, 3);
  for (let mask = 0; mask < 8; mask++) {
    const result = project(
      base,
      groups.filter((_, i) => mask & (1 << i)),
    );
    assert.equal(result.slides.length, 3 + (mask & 1) - ((mask >> 1) & 1));
    assert.equal(
      result.slides[0].content[0].children[0].text,
      mask & 1 ? "同名冲突" : "a",
    );
    assert.equal(result.theme, mask & 4 ? "ocean" : "mystique");
    if (mask & 1) assert.equal(result.slides[1].content[1].variant, "arrow");
  }
  assert.equal(base.slides.length, 3);
  assert.throws(
    () =>
      project(
        {
          ...base,
          slides: [{ ...base.slides[0], width: "L" }, ...base.slides.slice(1)],
        },
        groups,
      ),
    /copilotStale/,
  );
  assert.throws(() => stage(base, [], groups[0], single));
  await assert.rejects(compileChanges(split, single, "test"));
  await assert.rejects(
    compileChanges(
      [{ op: "rewrite", id: "a", xml: "<H1>标题</H1><BAD/>" }],
      single,
      "test",
    ),
  );
});
test("apply, undo and redo publish one coherent presentation each", async () => {
  const { usePresentationState: s } = await load.import(
    "@/states/presentation-state",
  );
  const { usePresentationHistoryState: h } = await load.import(
    "@/states/presentation-history-state",
  );
  s.getState().hydrateSlides(base.slides);
  s.getState().setTheme("mystique");
  s.getState().setCurrentSlideId("b");
  h.getState().initializeHistory(s.getState().slides, "mystique", null);
  const seen = [];
  const off = s.subscribe(({ slides, theme, currentSlideId }) =>
    seen.push([slides.map((p) => p.id).join(""), theme, currentSlideId]),
  );
  s.getState().applyDeck({
    ...base,
    slides: base.slides.filter((p) => p.id !== "b"),
    currentSlideId: "b",
    theme: "ocean",
  });
  h.getState().undo();
  h.getState().redo();
  off();
  assert.deepEqual(seen, [
    ["ac", "ocean", "c"],
    ["abc", "mystique", "b"],
    ["ac", "ocean", "c"],
  ]);
  s.getState().applyDeck({ ...s.getState(), theme: "forest" });
  h.getState().undo();
  assert.equal(s.getState().theme, "ocean");
});

test("the editor supplies the same serializable rules to Copilot and XML import", async () => {
  const { componentDocs } = await load.import(
    "@/components/notebook/presentation/editor/component-dsl",
  );
  const { importSlideXml } = await load.import("@/lib/presentation/import-dsl");
  const { compileChanges } = await load.import("@/lib/presentation/compile-changes");
  const docs = componentDocs();
  const subset = componentDocs(["steps", "COLUMNS", "SLOPE", "INFOGRAPHIC"]);
  assert.deepEqual(subset.components.STEPS, docs.components.STEPS);
  assert.deepEqual(subset.components.STEPS.attributes.variant, [
    "arrow",
    "box",
  ]);
  assert.equal(subset.components.STEPS.attributes.columnSize, undefined);
  assert.ok(subset.components.COLUMNS.itemChildren.includes("IMG"));
  assert.deepEqual(subset.components.SLOPE.itemChildren, ["H4"]);
  assert.deepEqual(subset.unsupported, ["INFOGRAPHIC"]);
  assert.equal(subset.components.TIMELINE, undefined);
  for (const name of docs.components.SECTION.children)
    assert.ok(docs.components[name], name);
  for (const [tag, rule] of Object.entries(docs.components)) {
    if (!rule.example) continue;
    const example =
      "<PRESENTATION><SECTION><H1>示例</H1>" +
      rule.example +
      "</SECTION></PRESENTATION>";
    assert.ok(importSlideXml(example, 1, true)[0].content.length > 1, tag);
  }
  const xml =
    '<H1>Example</H1><TIMELINE orientation="vertical" numbered="true"><DIV><H2>Title</H2><P>Body</P></DIV></TIMELINE>';
  const [c] = await compileChanges(
    [{ op: "rewrite", id: "a", xml }],
    single,
    "owner",
  );
  assert.equal(c.page.content[1].orientation, "vertical");
  assert.deepEqual(
    c.page.content[1].children[0].children.map((n) => n.type),
    ["h2", "p"],
  );
  for (const invalid of [
    "<H2>missing title</H2>",
    "<H1>A</H1></SECTION><SECTION><H1>B</H1>",
    '<H1>A</H1><STEPS columnSize="lg"><DIV><P>bad</P></DIV></STEPS>',
  ])
    await assert.rejects(
      compileChanges(
        [{ op: "rewrite", id: "a", xml: invalid }],
        single,
        "owner",
      ),
    );
});

test("later edits on a new page stay linked, unrelated edits and hidden flags survive", async () => {
  const { stage, project } = await load.import(
    "@/lib/presentation/copilot-draft",
  );
  const { compileChanges } = await load.import("@/lib/presentation/compile-changes");
  const groups = stage(
    base,
    [],
    { title: "split", changes: await compileChanges(split, deck, "test") },
    deck,
  );
  const id = project(base, groups).slides[1].id;
  const adjusted = stage(
    base,
    groups,
    {
      title: "followup",
      changes: [
        {
          op: "edit",
          id,
          operations: [{ op: "text", ref: "t1", value: "核对" }],
        },
      ],
    },
    deck,
  );
  assert.equal(adjusted.length, 1);
  const unrelated = {
    ...base.slides[2],
    content: [para("manual")],
    hidden: true,
  };
  const updated = project(
    { ...base, slides: [base.slides[0], base.slides[1], unrelated] },
    adjusted,
  );
  assert.equal(updated.slides[1].content[0].children[0].text, "核对");
  assert.equal(updated.slides.at(-1), unrelated);
  assert.throws(
    () => project({ ...base, slides: base.slides.toReversed() }, adjusted),
    /copilotStale/,
  );
  assert.throws(() =>
    stage(
      base,
      [],
      { title: "move", changes: [{ op: "move", id: "a", after: "a" }] },
      deck,
    ),
  );
  assert.throws(() =>
    stage(
      base,
      [],
      {
        title: "empty",
        changes: base.slides.map((s) => ({ op: "delete", id: s.id })),
      },
      deck,
    ),
  );
});

test("theme-only, page move and deletion can be reviewed independently", async () => {
  const { stage, project } = await load.import(
    "@/lib/presentation/copilot-draft",
  );
  const { compileChanges } = await load.import("@/lib/presentation/compile-changes");
  let groups = [];
  for (const op of [
    { op: "move", id: "c", after: null },
    { op: "delete", id: "b" },
    { op: "theme", theme: "ocean", colors: { primary: "#234567" } },
  ]) {
    groups = stage(
      base,
      groups,
      { title: op.op, changes: await compileChanges([op], deck, "owner") },
      deck,
    );
  }
  const all = project(base, groups);
  assert.equal(all.customThemeData.colors.primary, "#234567");
  assert.deepEqual(
    all.slides.map((s) => s.id),
    ["c", "a"],
  );
  assert.deepEqual(
    project(base, [groups[0]]).slides.map((s) => s.id),
    ["c", "a", "b"],
  );
  assert.equal(project(base, [groups[1]]).theme, base.theme);
  assert.throws(
    () => project({ ...base, theme: "jade" }, [groups[2]]),
    /copilotStale/,
  );
  await assert.rejects(
    compileChanges([{ op: "theme", theme: "bad-id" }], deck, "owner"),
  );
});

test("the text editing tool rejects guessed numeric paths and accepts scoped references", async () => {
  const { editSchema } = await load.import(
    "@/lib/presentation/copilot-contract",
  );
  const input = {
    id: "a",
    operations: [{ op: "text", path: [3, 0, 1], value: "updated" }],
  };
  assert.equal(editSchema.safeParse(input).success, false);
  assert.ok(
    editSchema.safeParse({
      ...input,
      operations: [{ op: "text", ref: "t1", value: "updated" }],
    }).success,
  );
});

test("selection keeps independent page edits separate from a nearby insertion", async () => {
  const { stage, project, selectGroups } = await load.import(
    "@/lib/presentation/copilot-draft",
  );
  const { compileChanges } = await load.import("@/lib/presentation/compile-changes");
  let groups = [];
  for (const operation of [
    { op: "rewrite", id: "a", xml: "<H1>A changed</H1>" },
    { op: "insert", after: "a", xml: "<H1>B added</H1>" },
  ]) {
    groups = stage(
      base,
      groups,
      {
        title: "same label",
        changes: await compileChanges([operation], deck, "owner"),
      },
      deck,
    );
  }
  assert.equal(groups.length, 2);
  const [a, b] = groups;
  assert.deepEqual(selectGroups(groups, [b.id, a.id]), [a, b]);
  const onlyInsert = project(base, selectGroups(groups, [b.id]));
  assert.equal(onlyInsert.slides[0].content[0].children[0].text, "a");
  assert.equal(onlyInsert.slides[1].content[0].children[0].text, "B added");
  assert.throws(() => selectGroups(groups, [a.id, a.id]));
  assert.throws(() => selectGroups(groups, ["unknown"]));
});

test("review splits a group by page and preserves the insertion order for subsets", async () => {
  const { stage, project } = await load.import(
    "@/lib/presentation/copilot-draft",
  );
  const { reviewItems, selectedGroups } = await load.import(
    "@/lib/presentation/copilot-review",
  );
  const groups = stage(
    base,
    [],
    {
      title: "split",
      changes: [
        { op: "replace", id: "a", page: { id: "a", content: [para("short")] } },
        { op: "insert", after: "a", page: { content: [para("one")] } },
        { op: "insert", after: "a", page: { content: [para("two")] } },
        { op: "delete", id: "b" },
      ],
    },
    deck,
  );
  const draft = { base, groups };
  const items = reviewItems(draft);
  const [edit, first, second, remove] = items.map((item) => item.id);
  assert.equal(items.length, 4);
  const pick = (...ids) => project(base, selectedGroups(draft, ids));
  assert.deepEqual(pick(), base);
  assert.deepEqual(pick(edit, first, second, remove), project(base, groups));
  assert.deepEqual(
    pick(second).slides.map((s) => s.content[0].children[0].text),
    ["a", "two", "b", "c"],
  );
  assert.deepEqual(
    pick(edit, remove).slides.map((s) => s.id),
    ["a", "c"],
  );
  assert.deepEqual(pick(first, edit).slides[0].content, [para("short")]);
  assert.throws(() => pick("missing"));
  assert.throws(() => pick(first, first));
  const newer = structuredClone(base);
  newer.slides[0].content = [para("someone else")];
  assert.throws(() => project(newer, selectedGroups(draft, [edit])));
  assert.deepEqual(
    project(newer, selectedGroups(draft, [first])).slides[0],
    newer.slides[0],
  );
});

test("follow-up preserves declined proposals and only resets changed pages", async () => {
  const { stage, project } = await load.import(
    "@/lib/presentation/copilot-draft",
  );
  const { continueReview, workingGroups, selectedGroups, reviewItems } =
    await load.import("@/lib/presentation/copilot-review");
  const replacement = (id, text) => ({
    op: "replace",
    id,
    page: { id, content: [para(text)] },
  });
  const groups = stage(
    base,
    [],
    {
      title: "pair",
      changes: [
        replacement("a", "one"),
        replacement("b", "two"),
        replacement("c", "three"),
      ],
    },
    deck,
  );
  const selection = {
    reviewRevision: 0,
    acceptedItemIds: ["page:a", "page:c"],
    rejectedItemIds: ["page:b"],
  };
  const working = workingGroups({ base, groups }, selection);
  assert.equal(
    project(base, working).slides[1].content[0].children[0].text,
    "b",
  );
  const updated = stage(
    base,
    working,
    { title: "new", changes: [replacement("a", "updated")] },
    deck,
  );
  const result = continueReview(base, { groups, selection }, updated);
  assert.deepEqual(result.selection, {
    ...selection,
    acceptedItemIds: ["page:c"],
  });
  const next = { base, groups: result.groups };
  assert.equal(reviewItems(next).length, 3);
  assert.deepEqual(
    project(base, selectedGroups(next, ["page:b"])).slides[1].content,
    [para("two")],
  );
  const declined = {
    ...selection,
    acceptedItemIds: [],
    rejectedItemIds: ["page:a", "page:b", "page:c"],
  };
  const answer = continueReview(base, { groups, selection: declined }, []);
  assert.deepEqual(answer.selection, declined);
  assert.deepEqual(project(base, answer.groups), project(base, groups));
});

test("skipped insertion can anchor a move and cancelled additions vanish", async () => {
  const { project } = await load.import("@/lib/presentation/copilot-draft");
  const { reviewItems, selectedGroups } = await load.import(
    "@/lib/presentation/copilot-review",
  );
  const changes = [
    { op: "insert", page: { id: "temp", content: [] }, after: "a" },
    { op: "move", id: "c", after: "temp" },
    { op: "delete", id: "temp" },
  ];
  const draft = {
    base,
    groups: [{ id: "m", title: "move", changes, originals: [] }],
  };
  assert.deepEqual(
    reviewItems(draft).map((i) => i.id),
    ["page:c"],
  );
  assert.deepEqual(
    project(base, selectedGroups(draft, ["page:c"])),
    project(base, draft.groups),
  );
});

test("independent merge decisions and deletion of the last page", async () => {
  const { project, stage } = await load.import(
    "@/lib/presentation/copilot-draft",
  );
  const { selectedGroups } = await load.import(
    "@/lib/presentation/copilot-review",
  );
  const merge = stage(
    base,
    [],
    {
      title: "merge",
      changes: [
        { op: "replace", id: "a", page: { id: "a", content: [para("a+b")] } },
        { op: "delete", id: "b" },
      ],
    },
    deck,
  );
  for (const [selection, expected] of [
    [[], ["a", "b", "c"]],
    [["page:a"], ["a+b", "b", "c"]],
    [["page:b"], ["a", "c"]],
    [
      ["page:a", "page:b"],
      ["a+b", "c"],
    ],
  ]) {
    const groups = selectedGroups({ base, groups: merge }, selection);
    assert.deepEqual(
      project(base, groups).slides.map((s) => s.content[0].children[0].text),
      expected,
    );
  }
  const one = { ...base, slides: base.slides.slice(0, 1) };
  const groups = stage(
    one,
    [],
    {
      title: "replace all",
      changes: [
        { op: "insert", after: "a", page: { content: [para("new")] } },
        { op: "delete", id: "a" },
      ],
    },
    deck,
  );
  assert.throws(() =>
    project(one, selectedGroups({ base: one, groups }, ["page:a"])),
  );
});
