import assert from "node:assert/strict";
import test from "node:test";
import { run } from "../scripts/pi-p0/loop.mjs";

const slide = (id) => ({
  id,
  content: [{ type: "h1", children: [{ text: id }] }],
});
const job = {
  title: "测试",
  slides: [slide("a"), slide("b")],
  theme: "daktilo",
  page: 2,
  prompt: "给第二页补一个课堂案例",
};
const options = { modelId: "test", apiKey: "test", skills: [] };

// Exercise Pi's real streamed completions adapter. Split the tool arguments.
function chat(turns) {
  return async (input, init) => {
    const req = JSON.parse(await new Request(input, init).text());
    const reply = turns.shift();
    const turn = typeof reply === "function" ? reply(req) : reply;
    assert.equal(req.stream, true);
    assert.deepEqual(req.thinking, { type: "disabled" });
    assert.equal(req.stream_options.include_usage, true);
    const id = "tool-" + turns.length;
    const calls = Array.isArray(turn) ? turn : turn.name ? [turn] : [];
    const parts = calls.length
      ? [
          {
            role: "assistant",
            tool_calls: calls.map(({ name, args }, index) => ({
              index,
              id: id + "-" + index,
              type: "function",
              function: { name, arguments: JSON.stringify(args).slice(0, 6) },
            })),
          },
          {
            tool_calls: calls.map(({ args }, index) => ({
              index,
              function: { arguments: JSON.stringify(args).slice(6) },
            })),
          },
        ]
      : [{ role: "assistant", content: "完成" }];
    const chunks = parts.map((delta) => ({
      choices: [{ index: 0, delta, finish_reason: null }],
    }));
    chunks.push(
      {
        choices: [
          {
            index: 0,
            delta: {},
            finish_reason:
              turn.reason ?? (calls.length ? "tool_calls" : "stop"),
          },
        ],
      },
      {
        choices: [],
        usage: {
          prompt_tokens: turn.input ?? 200,
          completion_tokens: 15,
          total_tokens: (turn.input ?? 200) + 15,
          prompt_tokens_details: { cached_tokens: 100 },
        },
      },
    );
    const data = chunks
      .map(
        (x) =>
          "data: " +
          JSON.stringify({
            id,
            model: "test",
            object: "chat.completion.chunk",
            ...x,
          }) +
          "\n\n",
      )
      .join("");
    return new Response(data + "data: [DONE]\n\n", {
      headers: { "content-type": "text/event-stream" },
    });
  };
}
const rewrite = (id, xml) => ({
  name: "write_dsl",
  args: { id, xml, title: "例子" },
});
const valid = rewrite("b", "<H1>示例</H1><P>前后对比</P>");
test("Pi loop rejects unknown pages and malformed XML and resumes a committed edit once", async () => {
  let checkpoint;
  const turns = [
    rewrite("missing", "<H1>越界</H1>"),
    rewrite("b", "<INVALID/>"),
    valid,
    {},
  ];
  const opts = {
    ...options,
    fetch: chat(turns),
    save: (s) => {
      checkpoint = structuredClone(s);
      if (s.revision === 1) throw Error("worker stopped");
    },
  };
  await assert.rejects(run(job, opts), /worker stopped/);
  assert.equal(checkpoint.revision, 1);
  assert.equal(checkpoint.rounds.length, 3);
  assert.deepEqual(
    checkpoint.rounds.map((r) => r.tools[0].ok),
    [false, false, true],
  );
  const result = await run(job, { ...options, fetch: chat(turns), checkpoint });
  assert.equal(result.status, "completed");
  assert.equal(result.page.content[0].children[0].text, "示例");
  assert.equal(result.rounds.length, 4);
  assert.equal(result.revision, 1);
  assert.equal(result.rounds[0].input, 200);
  assert.equal(result.rounds[0].cached, 100);
  assert.equal(result.rounds[0].total, 215);
  assert.equal(turns.length, 0);
  assert.equal(job.slides[1].content[0].children[0].text, "b");
  await assert.rejects(
    run({ ...job, prompt: "其他" }, { ...options, checkpoint }),
    /mismatch/,
  );
});
test("truncated and stale writes do not apply", async () => {
  const r = await run(job, {
    ...options,
    fetch: chat([{ ...valid, reason: "length" }]),
  });
  assert.equal(r.revision, 0);
  assert.notEqual(r.status, "completed");
  const other = await run(job, {
    ...options,
    fetch: chat([valid, textEdit("b", "t1", "旧引用"), {}]),
  });
  assert.equal(other.revision, 1);
  assert.equal(other.rounds[1].tools[0].ok, false);
});

test("a follow-up reads the preceding draft and leaves it intact for questions", async () => {
  const first = await run(job, { ...options, fetch: chat([valid, {}]) });
  const next = await run(
    { ...job, prompt: "说明改动", groups: first.groups },
    { ...options, fetch: chat([{}]) },
  );
  assert.equal(next.page.content[0].children[0].text, "示例");
  assert.equal(next.groups.length, 1);
});

const group = (changes) => ({
  name: "change_group",
  args: { title: "linked", changes },
});
const splitPage = group([
  { op: "rewrite", id: "a", xml: "<H1>part one</H1>" },
  { op: "insert", after: "a", xml: "<H1>part two</H1>" },
]);
const recolor = {
  name: "set_theme",
  args: {
    title: "color",

    theme: "ocean",
    colors: { primary: "#234567" },
  },
};

test("Pi uses deck tools and a fresh outline, preserving linked insert IDs on resume", async () => {
  const deck = { ...job, mode: "deck" };
  const reqs = [];
  const server = chat([splitPage, recolor, {}]);
  const fetch = async (input, opts) => {
    reqs.push(JSON.parse(await new Request(input, opts).text()));
    return server(input, opts);
  };
  const first = await run(deck, { ...options, fetch });
  assert.equal(first.groups.length, 2);
  assert.equal(new Set(first.groups.map((g) => g.id)).size, 2);
  assert.ok(first.groups.every((g) => g.id));
  assert.equal(first.groups[0].changes.length, 2);
  const names = reqs[0].tools.map((t) => t.function.name);
  for (const name of [
    "insert_slide",
    "move_slide",
    "delete_slide",
    "set_theme",
    "list_themes",
    "change_group",
  ])
    assert.ok(names.includes(name));
  const id = first.groups[0].changes[1].page.id;
  assert.ok(reqs[1].messages.at(-1).content.includes(id));
  const next = await run(
    { ...deck, slideId: id, groups: [first.groups[0]] },
    { ...options, fetch: chat([rewrite(id, "<H1>edited</H1>"), {}]) },
  );
  assert.equal(next.groups.length, 1);
  assert.equal(next.groups[0].changes[1].page.id, id);
  assert.equal(next.groups[0].changes.length, 2);
  assert.equal(
    next.groups[0].changes[1].page.content[0].children[0].text,
    "edited",
  );
  assert.doesNotMatch(JSON.stringify(next.groups), /part two/);
  assert.equal(next.page.content[0].children[0].text, "edited");
  assert.notEqual(next.groups[0].id, first.groups[0].id);
});

test("Pi rejects failed group atomically and overlapping writes, allowing splits from a page", async () => {
  const bad = group([
    { op: "delete", id: "b" },
    { op: "delete", id: "a" },
  ]);
  const rejected = await run(
    { ...job, mode: "deck" },
    { ...options, fetch: chat([bad, [splitPage, splitPage], {}]) },
  );
  assert.equal(rejected.revision, 1);
  assert.deepEqual(
    rejected.rounds.flatMap((t) => t.tools.map((x) => x.ok)),
    [false, true, false],
  );
  const single = await run(job, { ...options, fetch: chat([splitPage, {}]) });
  assert.equal(single.revision, 1);
  assert.equal(single.groups.length, 1);
});

test("deck feedback refreshes the outline and supplies editor examples on invalid nesting", async () => {
  const turns = [
    splitPage,
    {
      name: "write_dsl",
      args: {
        id: "b",

        title: "Bad",
        xml: "<H1>Steps</H1><STEPS><STEP>x</STEP></STEPS>",
      },
    },
    {},
  ];
  const seen = [];
  const fake = chat(turns);
  const result = await run(
    { ...job, mode: "deck" },
    {
      ...options,
      fetch: async (i, o) => {
        seen.push(JSON.parse(await new Request(i, o).text()).messages);
        return fake(i, o);
      },
    },
  );
  assert.equal(result.revision, 1);
  const last = seen.at(-1);
  assert.match(JSON.stringify(last.at(-1)), /DIV/);
  const raw = last.find((m) => m.role === "user").content;
  const current = JSON.parse(typeof raw === "string" ? raw : raw[0].text);
  assert.equal(current.total, 3);
  assert.ok(!("revision" in current));
  assert.equal(current.outline[1].summary.includes("part two"), true);
});

test("long deck edits exceed twelve turns and preserve the chosen focus", async () => {
  const slides = Array.from({ length: 24 }, (_, i) => slide("p" + i));
  const edits = slides.map(({ id }, index) => ({
    name: "write_dsl",
    args: { id, title: "Page " + index, xml: "<H1>Changed</H1>" },
  }));
  const r = await run(
    { ...job, slides, mode: "deck" },
    { ...options, fetch: chat([...edits, {}]) },
  );
  assert.equal(r.status, "completed");
  assert.equal(r.groups.length, 24);
  assert.equal(r.page.id, "p1");
});

test("Pi advertises Skill metadata in both scopes and reads only requested sources", async () => {
  for (const mode of ["slide", "deck"]) {
    const requested = [];
    const calls = [];
    const read = async (reference) => {
      requested.push(reference);
      return reference
        ? "specific reference"
        : JSON.stringify({
            instructions: "only after load",
            references: ["references/a.md"],
          });
    };
    const skills = [
      { name: "writing", description: "Teaching examples", read },
    ];
    const provider = chat([
      { name: "load_skill", args: { name: "writing" } },
      {
        name: "load_skill",
        args: { name: "writing", reference: "references/a.md" },
      },
      { name: "get_component_docs", args: { tags: ["STEPS"] } },
      {},
    ]);
    const result = await run(
      { ...job, mode },
      {
        ...options,
        skills,
        fetch: async (i, o) => {
          calls.push(await new Request(i, o).text());
          return provider(i, o);
        },
      },
    );
    assert.match(calls[0], /Teaching examples/);
    assert.doesNotMatch(calls[0], /only after load|specific reference/);
    assert.match(calls[1], /only after load/);
    assert.doesNotMatch(calls[1], /specific reference/);
    assert.match(calls[2], /specific reference/);
    assert.match(calls[3], /variant.*arrow/);
    assert.deepEqual(requested, [undefined, "references/a.md"]);
    assert.equal(result.revision, 0);
  }
});

test("Pi changes order, removes a page and reports IDs from the shared tool set", async () => {
  const result = await run(
    { ...job, mode: "deck" },
    {
      ...options,
      fetch: chat([
        { name: "list_themes", args: {} },
        {
          name: "move_slide",
          args: { id: "b", after: null, title: "move" },
        },
        {
          name: "delete_slide",
          args: { id: "a", title: "remove" },
        },
        {
          name: "insert_slide",
          args: { after: "b", xml: "<H1>New</H1>", title: "add" },
        },
        {},
      ]),
    },
  );
  assert.equal(result.revision, 3);
  assert.equal(result.page.id, "b");
  assert.ok(result.rounds.flatMap((r) => r.tools).every((t) => t.ok));
});

function capture(turns, seen) {
  const reply = chat(turns);
  return async (url, opts) => {
    const payload = JSON.parse(await new Request(url, opts).text());
    const text = payload.messages.find((m) => m.role === "user").content;
    seen.push({
      payload,
      task: JSON.parse(typeof text === "string" ? text : text[0].text).task,
    });
    return reply(url, opts);
  };
}
test("keep Skill guidance, DSL evidence and task state after editing another page", async () => {
  const seen = [];
  const turns = [
    { name: "load_skill", args: { name: "writing" } },
    { name: "get_component_docs", args: { tags: ["STEPS"] } },
    { name: "read_slide", args: { id: "b" } },
    rewrite("a", "<H1>one</H1>"),
    { name: "write_dsl", args: { ...valid.args } },
    {},
  ];
  const r = await run(
    { ...job, mode: "deck" },
    {
      ...options,
      skills: [
        {
          name: "writing",
          description: "Write",
          read: async () =>
            JSON.stringify({ instructions: "Short emphatic text" }),
        },
      ],
      fetch: capture(turns, seen),
    },
  );
  assert.equal(r.status, "completed");
  assert.match(JSON.stringify(seen[4].payload.messages), /Short emphatic text/);
  assert.match(JSON.stringify(seen[4].payload.messages), /STEPS variant/);
  assert.ok(
    seen[4].payload.messages.some(
      (m) => m.role === "tool" && String(m.content).includes('"id":"b"'),
    ),
  );
  assert.deepEqual(
    seen[5].task.pages.map((p) => p.id),
    ["a", "b"],
  );
  assert.equal(seen[5].task.pages[0].blocks[0].text, "one");
  assert.equal(seen[5].task.pages[1].blocks.length, 2);
  assert.equal(r.stopReason, "model");
});
test("duplicate protection survives recovery and never labels a guard stop as a model answer", async () => {
  const read = { name: "read_slide", args: { id: "a" } };
  const turns = [valid, read, read, read, read, read, {}];
  let checkpoint;
  await assert.rejects(
    run(
      { ...job, mode: "deck" },
      {
        ...options,
        fetch: chat(turns),
        save: (s) => {
          if (s.rounds.length === 3) {
            checkpoint = structuredClone(s);
            throw Error("restart");
          }
        },
      },
    ),
    /restart/,
  );
  const seen = [];
  const r = await run(
    { ...job, mode: "deck" },
    { ...options, checkpoint, fetch: capture(turns, seen) },
  );
  assert.equal(r.status, "stalled");
  assert.deepEqual(r.groups, []);
  assert.equal(r.stopReason, "no_progress");
  assert.equal(r.revision, 1);
  assert.ok(seen[0].task.stalledTurns >= 1);
  assert.ok(turns.length > 0);
});
test("distinct pages, read windows and a new revision remain useful", async () => {
  const reads = ["a", "b", "a", "b"].map((id, i) => ({
    name: "read_slide",
    args: { id, start: Math.floor(i / 2) },
  }));
  const r = await run(
    { ...job, mode: "deck" },
    { ...options, fetch: chat([...reads, valid, reads[1], {}]) },
  );
  assert.equal(r.status, "completed");
  assert.equal(r.rounds[5].tools[0].ok, true);
  assert.equal(r.rounds[5].tools[0].repeat, false);
});

test("trace preserves tool pairing, revision changes and independent stop evidence", async (t) => {
  const { traceFor } = await import("../scripts/copilot/trace.mjs");
  const { mkdtemp, readFile, rm, stat } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = await mkdtemp(join(tmpdir(), "pi-trace-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const context = { id: "local-test", attempts: 1 };
  const env = { COPILOT_TRACE_DIR: dir, COPILOT_TRACE_RUN_ID: context.id };
  assert.equal(traceFor(context, {}), undefined);
  assert.equal(traceFor({ ...context, id: "unrelated" }, env), undefined);
  const secret = "Bearer " + "test".repeat(12);
  await run(
    { ...job, prompt: "Draft a title " + secret },
    { ...options, fetch: chat([valid, {}]), trace: traceFor(context, env) },
  );
  const file = join(dir, context.id, "1-001.json");
  const raw = await readFile(file, "utf8");
  assert.ok(!raw.includes(secret));
  assert.equal((await stat(file)).mode & 0o077, 0);
  const first = JSON.parse(raw);
  assert.equal(first.request.parallel_tool_calls, false);
  assert.equal(first.response.content[0].id, first.tools[0].id);
  assert.equal(first.before, 0);
  assert.equal(first.after, 1);
  assert.equal(first.stopReason, "running");
  const end = JSON.parse(
    await readFile(join(dir, context.id, "1-002.json"), "utf8"),
  );
  assert.equal(end.stopReason, "model");
  assert.equal(end.tools.length, 0);
});

test("total-token budget is distinct from successful completion", async () => {
  const fake = chat([valid, {}]);
  const r = await run(job, {
    ...options,
    fetch: async (i, o) => {
      const res = await fake(i, o);
      return new Response(
        (await res.text())
          .replace('"prompt_tokens":200', '"prompt_tokens":300000')
          .replace('"total_tokens":215', '"total_tokens":300015'),
        { headers: res.headers },
      );
    },
  });
  assert.equal(r.stopReason, "token_limit");
  assert.equal(r.rounds.length, 1);
  assert.equal(r.groups.length, 0);
  assert.equal(r.page, undefined);
});

function textEdit(id, ref, value) {
  return {
    name: "edit_block",
    args: { id, title: "change", operations: [{ op: "text", ref, value }] },
  };
}

test("one model response edits two independent pages without a model-side revision", async () => {
  const seen = [];
  const jobCopy = structuredClone({ ...job, mode: "deck" });
  const before = structuredClone(jobCopy);
  const result = await run(jobCopy, {
    ...options,
    fetch: capture([[rewrite("a", "<H1>first</H1>"), valid], {}], seen),
  });
  assert.deepEqual(
    result.rounds[0].tools.map((t) => t.ok),
    [true, true],
  );
  assert.equal(result.groups.length, 2);
  assert.equal(result.revision, 2);
  assert.equal(result.stopReason, "model");
  assert.deepEqual(jobCopy, before);
  for (const { payload } of seen)
    assert.doesNotMatch(JSON.stringify(payload), /revision|STALE_REF/i);
  assert.deepEqual(
    seen[1].task.pages.map((p) => p.id),
    ["a", "b"],
  );
});

test("overlap inside a batch cannot overwrite earlier work; a fresh turn can edit it", async () => {
  const rejected = rewrite("b", "<H1>stale</H1>");
  const r = await run(job, {
    ...options,
    fetch: chat([[valid, rejected], rewrite("b", "<H1>fresh</H1>"), {}]),
  });
  assert.deepEqual(
    r.rounds.map((t) => t.tools.map((c) => c.ok)),
    [[true, false], [true], []],
  );
  assert.equal(r.page.content[0].children[0].text, "fresh");
});
test("the worker operates on a private snapshot while the live source changes", async () => {
  const source = structuredClone({ ...job, mode: "deck" });
  const provider = chat([valid, {}]);
  let n = 0;
  const r = await run(source, {
    ...options,
    fetch: async (i, o) => {
      if (!n++) source.slides[0].content[0].children[0].text = "live edit";
      else assert.doesNotMatch(await new Request(i, o).text(), /live edit/);
      return provider(i, o);
    },
  });
  assert.equal(r.groups.length, 1);
  assert.equal(source.slides[1].content[0].children[0].text, "b");
});
test("a rewritten slide gets new text handles and another page retains its valid handle", async () => {
  const seen = [];
  const r = await run(
    { ...job, mode: "deck" },
    {
      ...options,
      fetch: capture(
        [
          valid,
          [textEdit("b", "t1", "wrong"), textEdit("a", "t1", "stable")],
          { name: "read_slide", args: { id: "b" } },
          (req) => {
            const read = JSON.parse(req.messages.at(-1).content);
            const ref = read.content[0].children[0].textRef;
            assert.notEqual(ref, "t1");
            return textEdit("b", ref, "correct");
          },
          {},
        ],
        seen,
      ),
    },
  );
  assert.deepEqual(
    r.rounds[1].tools.map((t) => t.ok),
    [false, true],
  );
  assert.equal(r.page.content[0].children[0].text, "correct");
});

test("failed layout writes get editor guidance and a simpler recovery path before the guard stops", async () => {
  const seen = [];
  const invalid = rewrite(
    "b",
    "<H1>举个例子</H1><BEFORE-AFTER><H3>改动前</H3></BEFORE-AFTER>",
  );
  const nested = rewrite("b", "<H1>举个例子</H1><P>改动前<CODE>old</CODE></P>");
  const r = await run(job, {
    ...options,
    fetch: capture([invalid, nested, valid, {}], seen),
  });
  assert.match(seen[0].payload.messages[0].content, /BEFORE-AFTER\(2×DIV\)/);
  assert.match(
    seen[1].task.lastError,
    /<BEFORE-AFTER><DIV>.*<\/DIV><DIV>.*<\/DIV><\/BEFORE-AFTER>/,
  );
  assert.match(seen[2].task.notice, /edit_block/);
  assert.equal(seen[3].task.notice, undefined);
  assert.equal(r.status, "completed");
  assert.equal(r.groups.length, 1);
  assert.equal(r.rounds[0].tools[0].errorCode, "INVALID_NESTING");
});

test("three rejected layouts stop without publishing or including user content in diagnostics", async () => {
  const bad = rewrite("b", "<H1>private title</H1><PRIVATE/>");
  const r = await run(job, { ...options, fetch: chat([bad, bad, bad]) });
  assert.equal(r.stopReason, "no_progress");
  assert.deepEqual(r.groups, []);
  assert.equal(r.rounds.at(-1).tools[0].errorCode, "UNSUPPORTED_TAG");
  assert.doesNotMatch(JSON.stringify(r.rounds), /private/i);
});

test("page, selection and header have identical tools and can all split one page", async () => {
  let expectedTools;
  const core = "Keep all guidance. " + "x".repeat(1450) + " END_OF_CORE";
  for (const entry of [
    { mode: "deck" },
    { mode: "slide" },
    {
      mode: "slide",
      selection: {
        kind: "text",
        paths: [
          [0, 0],
          [0, 0],
        ],
        offsets: [0, 1],
        text: "a",
      },
    },
  ]) {
    const seen = [];
    const result = await run(
      { ...job, ...entry, page: 1, prompt: "把这一页拆成三页" },
      {
        ...options,
        skills: [
          {
            name: "slides-author",
            description: "Write",
            core,
            read: () => {
              throw Error("unexpected load");
            },
          },
        ],
        fetch: capture(
          [
            group([
              ...splitPage.args.changes,
              { op: "insert", after: "a", xml: "<H1>part three</H1>" },
            ]),
            {},
          ],
          seen,
        ),
      },
    );
    const tools = seen[0].payload.tools.map((t) => t.function.name);
    expectedTools ??= tools;
    assert.deepEqual(tools, expectedTools);
    assert.ok(tools.includes("change_group"));
    assert.ok(!tools.includes("load_skill"));
    for (const { payload } of seen) {
      assert.equal(
        JSON.stringify(payload.messages).split("END_OF_CORE").length,
        2,
      );
      const user = payload.messages.find((m) => m.role === "user").content;
      assert.deepEqual(
        JSON.parse(typeof user === "string" ? user : user[0].text).loadedSkills,
        ["slides-author"],
      );
    }
    assert.equal(result.status, "completed");
    assert.equal(result.groups.length, 1);
    assert.equal(result.groups[0].changes.length, 3);
    const [, second, third] = result.groups[0].changes;
    assert.equal(second.after, "a");
    assert.equal(third.after, second.page.id);
    assert.equal(job.slides.length, 2);
  }
});

test("a restricted plugin cannot insert pages via a nested group", async () => {
  const seen = [];
  const result = await run(job, {
    ...options,
    permissions: ["write_dsl"],
    fetch: capture([splitPage, valid, {}], seen),
  });
  const tools = seen[0].payload.tools.map((t) => t.function.name);
  assert.ok(!tools.includes("insert_slide"));
  assert.ok(!tools.includes("set_theme"));
  assert.ok(tools.includes("change_group"));
  assert.equal(result.rounds[0].tools[0].ok, false);
  assert.equal(result.groups.length, 1);
  assert.equal(result.groups[0].changes[0].id, "b");
});

test("review sees diagram text and image markers, never the drawing payload in the outline or tool responses", async () => {
  const scene = {
    elements: [
      { type: "text", text: "主要流程" },
      { type: "text", text: "deleted-label", isDeleted: true },
      { type: "line", points: ["geometry".repeat(14000)] },
    ],
    files: [{ dataURL: "attachment-secret" }],
  };
  const drawing = {
    type: "excalidraw",
    scene,
    url: "preview-secret",
    children: [{ text: "" }],
  };
  const s = slide("b");
  s.content.push(
    drawing,
    { type: "img", children: [{ text: "" }] },
    ...Array.from({ length: 5 }, () => ({
      type: "p",
      children: [{ text: "内容" }],
    })),
    { type: "p", children: [{ text: "尾部要点" }] },
  );
  for (const mode of ["deck", "slide"]) {
    const seen = [];
    const result = await run(
      {
        ...job,
        mode,
        prompt: "看看还有什么需要补充的内容吗？",
        slides: [slide("a"), s],
      },
      {
        ...options,
        fetch: capture([{ name: "read_slide", args: { id: "b" } }, {}], seen),
      },
    );
    assert.equal(result.rounds[0].tools[0].ok, true);
    const first = seen[0].payload.messages.find(
      (m) => m.role === "user",
    ).content;
    const context = JSON.parse(
      typeof first === "string" ? first : first[0].text,
    );
    if (mode === "deck") {
      assert.match(context.outline[1].summary, /主要流程/);
      assert.match(context.outline[1].summary, /图片/);
      assert.match(context.outline[1].summary, /尾部要点/);
    }
    const body = JSON.stringify(seen);
    assert.doesNotMatch(
      body,
      /geometry|deleted-label|preview-secret|attachment-secret/,
    );
    const read = JSON.parse(seen[1].payload.messages.at(-1).content);
    assert.match(JSON.stringify(read), /主要流程/);
    assert.equal(read.content[0].children[0].textRef, "t1");
    assert.deepEqual(result.page.content[1], drawing);
    assert.deepEqual(result.groups, []);
  }
});

test("one streamed request counts once even with multiple tools per round", async () => {
  const slides = Array.from({ length: 26 }, (_, i) => slide("p" + i));
  const turns = Array.from({ length: 13 }, (_, i) =>
    [0, 1].map((n) => ({
      name: "read_slide",
      args: { id: slides[2 * i + n].id },
    })),
  );
  const seen = [];
  const result = await run(
    { ...job, slides, mode: "deck" },
    { ...options, fetch: capture([...turns, {}], seen) },
  );
  assert.equal(seen.length, 14);
  assert.equal(result.rounds.length, 14);
  assert.equal(result.rounds.flatMap((r) => r.tools).length, 26);
  assert.equal(result.stopReason, "model");
});

test("deck review distinguishes empty paragraphs, media and truncated text up front", async () => {
  const slides = [slide("a"), slide("b"), slide("c")];
  slides[0].content.push({ type: "p", children: [{ text: "  " }] });
  slides[1].content.push({ type: "img", children: [{ text: "" }] });
  slides[2].content.push({ type: "p", children: [{ text: "x".repeat(500) }] });
  const seen = [];
  await run(
    { ...job, mode: "deck", slides },
    {
      ...options,
      fetch: capture([{}], seen),
    },
  );
  const text = seen[0].payload.messages.find((m) => m.role === "user").content;
  const { outline } = JSON.parse(
    typeof text === "string" ? text : text[0].text,
  );
  assert.equal(outline[0].summary, "[h1] a\n[p:empty]");
  assert.equal(outline[1].summary, "[h1] b\n[img] [图片]");
  assert.equal(outline[2].truncated, true);
});

test("a serial deck review reserves a final answer before exhausting the cumulative budget", async () => {
  const slides = Array.from({ length: 26 }, (_, i) => slide("p" + i));
  const seen = [];
  const turns = slides.map(
    ({ id }) =>
      (req) =>
        req.tools ? { name: "read_slide", args: { id }, input: 12000 } : {},
  );
  const result = await run(
    { ...job, prompt: "整份文稿还缺什么？", mode: "deck", slides },
    { ...options, fetch: capture(turns, seen) },
  );
  assert.equal(result.stopReason, "budget_answer");
  assert.equal(result.status, "completed");
  assert.ok(result.answer);
  assert.deepEqual(result.groups, []);
  assert.ok(result.rounds.reduce((n, r) => n + r.total, 0) < 256000);
  const last = seen.at(-1).payload;
  assert.equal(last.tools, undefined);
  assert.equal(last.parallel_tool_calls, undefined);
  assert.match(JSON.stringify(last.messages), /未覆盖/);
  assert.ok(last.messages.some((m) => m.role === "tool"));
});

test("an edit after expensive reads still gets the tools to finish its draft", async () => {
  const turns = [
    valid,
    ...["a", "b", "a", "b"].map((id, i) => ({
      name: "read_slide",
      args: { id, start: Math.floor(i / 2) },
      input: 50000,
    })),
    rewrite("a", "<H1>next</H1>"),
    {},
  ];
  const seen = [];
  const r = await run(job, { ...options, fetch: capture(turns, seen) });
  assert.ok(
    seen.at(-2).payload.tools.some((t) => t.function.name === "write_dsl"),
  );
  assert.equal(r.stopReason, "model");
  assert.equal(r.revision, 2);
});

test("a tool call returned during the reserved answer cannot write a draft", async () => {
  const turns = Array.from({ length: 4 }, (_, start) => ({
    name: "read_slide",
    args: { id: "a", start },
    input: 50000,
  }));
  const result = await run(job, {
    ...options,
    fetch: chat([...turns, valid]),
  });
  assert.equal(result.stopReason, "token_limit");
  assert.equal(result.rounds.at(-1).tools[0].ok, false);
  assert.equal(result.revision, 0);
  assert.deepEqual(result.groups, []);
});
