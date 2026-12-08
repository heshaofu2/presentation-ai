import { createJiti } from "jiti";
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";

const load = createJiti(import.meta.url, {
  alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
  jsx: { runtime: "automatic" },
});
const { describeCardLayout, getCardText, reflowCard, rewriteCardText } =
  await load.import("@/lib/presentation/card-edit");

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

  assert.deepEqual(getCardText(content), [
    "Status",
    "We are currently ",
    "reviewing",
  ]);
  const updated = rewriteCardText(content, ["Progress", "We are", "checking"]);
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
  assert.throws(() => rewriteCardText(content, ["Missing segments"]));
});

test("layout moves text into editable boxes without rebuilding the source blocks", () => {
  const title = block("h1", "heading", "Title");
  const first = block("p", "first", "First");
  const second = block("p", "second", "Second");
  const image = {
    ...block("img", "image", ""),
    url: "https://example.test/picture.png",
  };
  const content = [title, first, second, image];

  assert.deepEqual(describeCardLayout(content), [
    { text: "First" },
    { text: "Second" },
  ]);
  const [heading, box, media] = reflowCard(content, {
    orientation: "horizontal",
    boxType: "outline",
  });
  assert.equal(heading, title);
  assert.equal(media, image);
  assert.equal(box.type, "boxes");
  assert.equal(box.orientation, "horizontal");
  assert.deepEqual(
    box.children.map((item) => item.children),
    [[first], [second]],
  );
  const [, restyled] = reflowCard([heading, box, media], {
    orientation: "vertical",
    boxType: "sideline",
  });
  assert.equal(restyled.id, box.id);
  assert.equal(restyled.children, box.children);
  assert.equal(restyled.orientation, "vertical");
});
