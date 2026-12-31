import { createJiti } from "jiti";
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";

const load = createJiti(import.meta.url, {
  alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
  jsx: { runtime: "automatic" },
});
const { stage, project } = await load.import(
  "@/lib/presentation/copilot-draft",
);
const { compileChanges } = await load.import("@/lib/presentation/compile-changes");
const { applyOperations } = await load.import(
  "@/lib/presentation/card-copilot",
);

const block = (type, id, text) => ({ type, id, children: [{ text }] });

test("card rewriting preserves rich-text marks, links, block IDs, and media", () => {
  const image = {
    ...block("img", "image", ""),
    url: "https://example.test/picture.png",
  };
  const code = {
    ...block("p", "code", ""),
    children: [{ text: "--flag", code: true }],
  };
  const content = [
    { ...block("h1", "heading", "Status"), align: "center" },
    {
      ...block("p", "body", ""),
      children: [
        { text: "We are currently ", bold: true },
        {
          type: "a",
          url: "https://example.test/plan",
          children: [{ text: "reviewing" }],
        },
      ],
    },
    image,
    code,
  ];

  const updated = applyOperations({ id: "page", content }, [
    { op: "text", path: [0, 0], value: "Progress" },
    { op: "text", path: [1, 0], value: "We are " },
    { op: "text", path: [1, 1, 0], value: "checking" },
  ]).content;
  assert.deepEqual(updated[0], {
    ...content[0],
    children: [{ text: "Progress" }],
  });
  assert.deepEqual(updated[1].children, [
    { text: "We are ", bold: true },
    {
      type: "a",
      url: "https://example.test/plan",
      children: [{ text: "checking" }],
    },
  ]);
  assert.deepEqual(updated.slice(2), [image, code]);
  assert.throws(() =>
    applyOperations({ id: "page", content }, [
      { op: "text", path: [50], value: "bad" },
    ]),
  );
});

test("partial DSL keeps neighboring blocks and media, full rewrite cannot silently remove media", async () => {
  const scope = { slideId: "page", mode: "slide" };
  const img = { ...block("img", "img", ""), url: "/image" };
  const deck = {
    slides: [
      {
        id: "page",
        content: [
          block("h1", "head", "Title"),
          block("p", "a", "A"),
          block("p", "b", "B"),
          img,
        ],
      },
    ],
    theme: "mystique",
  };
  const xml =
    '<BOXES orientation="vertical"><DIV><H2>A</H2><P>B</P></DIV></BOXES>';
  const changes = await compileChanges(
    [{ op: "rewrite", id: "page", index: 1, count: 2, xml }],
    scope,
    "me",
  );
  const result = project(
    deck,
    stage(deck, [], { title: "layout", changes }, scope),
  );
  const [heading, box, media] = result.slides[0].content;
  assert.equal(heading.id, "head");
  assert.equal(box.orientation, "vertical");
  assert.deepEqual(
    box.children[0].children.map((n) => n.type),
    ["h2", "p"],
  );
  assert.equal(media, img);
  const full = await compileChanges(
    [{ op: "rewrite", id: "page", xml: "<H1>Title</H1>" + xml }],
    scope,
    "me",
  );
  assert.throws(() =>
    stage(deck, [], { title: "replace", changes: full }, scope),
  );
});
