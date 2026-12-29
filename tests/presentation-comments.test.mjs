import { createJiti } from "jiti";
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";

const load = createJiti(import.meta.url, {
  alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
  jsx: { runtime: "automatic" },
});
const { usePresentationState } = await load.import(
  "@/states/presentation-state",
);
const { withoutComponentComments } = await load.import(
  "@/lib/presentation/component-comments",
);
const { copyPresentationSlides, duplicatePresentationSlide, readPresentationSlides } = await load.import(
  "@/components/notebook/presentation/editor/utils/presentation-clipboard",
);
const block = (id) => ({ id, type: "p", children: [{ text: id }] });
const comment = (nodeId) => ({
  id: String(nodeId),
  nodeId,
  text: "private",
  createdAt: 100,
});
const slide = {
  id: "one",
  content: [{ type: "box-item", id: "outer", children: [block("inner")] }],
  rootImage: { query: "picture" },
  componentComments: [comment("inner"), comment(null)],
};

test("tracks nested blocks and layout media through edits and removes deleted anchors", () => {
  const state = usePresentationState.getState();
  state.hydrateSlides([slide, { ...slide, id: "two" }]);
  state.updateSlide("one", { content: [block("new"), ...slide.content] });
  const comments = () =>
    usePresentationState.getState().slides.map((s) => s.componentComments);
  assert.deepEqual(comments(), [
    slide.componentComments,
    slide.componentComments,
  ]);
  state.updateSlide("one", { rootImage: undefined });
  assert.deepEqual(comments()[0], [comment("inner")]);
  state.updateSlide("one", { content: [block("new")] });
  assert.deepEqual(comments(), [undefined, slide.componentComments]);
});

test("read-only content and copied cards exclude private comments without mutating the owner", () => {
  const publicContent = withoutComponentComments({
    slides: [slide],
    config: { width: 42 },
  });
  assert.equal(JSON.stringify(publicContent).includes("private"), false);
  assert.equal(publicContent.config.width, 42);
  assert.deepEqual(publicContent.slides[0].content, slide.content);
  for (const cards of [[slide], [slide, { ...slide, id: "two" }]]) {
    copyPresentationSlides(cards, {
      setData: (_, data) => assert(!data.includes("private")),
    });
    const pasted = readPresentationSlides({ getData: () => JSON.stringify(cards) });
    assert.equal(pasted.length, cards.length);
    assert.ok(pasted.every((card) => !card.componentComments));
  }
  assert.equal(duplicatePresentationSlide(slide).componentComments, undefined);
  assert.equal(slide.componentComments.length, 2);
});

test("ignores malformed comments and missing targets in imported slides", () => {
  const state = usePresentationState.getState();
  state.hydrateSlides([
    {
      ...slide,
      componentComments: [
        null,
        {},
        comment("gone"),
        { ...comment("inner"), text: " " },
        comment("inner"),
      ],
    },
  ]);
  assert.deepEqual(
    usePresentationState.getState().slides[0].componentComments,
    [comment("inner")],
  );
});

test("undo and redo restore the right comments after edits on different slides", async () => {
  const { usePresentationHistoryState } = await load.import(
    "@/states/presentation-history-state",
  );
  const state = () => usePresentationState.getState();
  const history = () => usePresentationHistoryState.getState();
  state().hydrateSlides(
    ["a", "b"].map((id) => ({ id, content: [block("p")] })),
  );
  history().initializeHistory(state().slides);
  state().updateSlide("a", { componentComments: [comment("p")] });
  state().updateSlide("b", { componentComments: [comment("p")] });
  history().undo();
  assert.deepEqual(
    state().slides.map((s) => s.componentComments),
    [[comment("p")], undefined],
  );
  history().redo();
  assert.deepEqual(state().slides[1].componentComments, [comment("p")]);
  state().updateSlide("b", { componentComments: [] });
  history().undo();
  assert.deepEqual(state().slides[1].componentComments, [comment("p")]);
  history().redo();
  assert.equal(state().slides[1].componentComments, undefined);
  history().clearHistory();
});

test("Copilot receives slide content without private comments from the draft or original", async () => {
  const { prepareTurn } = await load.import("@/lib/presentation/card-copilot");
  const turn = prepareTurn(
    { slides: [slide, { ...slide, id: "two" }], currentPresentationId: "doc" },
    slide,
    null,
    [],
    "Review",
    slide,
  );
  assert.equal(JSON.stringify(turn).includes("private"), false);
  assert.deepEqual(turn.card.content, slide.content);
  assert.equal(slide.componentComments.length, 2);
});
