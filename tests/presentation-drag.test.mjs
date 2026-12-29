import { createJiti } from "jiti";
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createPlateEditor } from "platejs/react";

const load = createJiti(import.meta.url, {
  alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
  jsx: { runtime: "automatic" },
});
const { usePresentationState } = await load.import(
  "@/states/presentation-state",
);
const dnd = "@/components/notebook/presentation/editor/dnd";
const { getDropPathFromDirection } = await load.import(
  dnd + "/utils/getDropPath",
);
const { applyDropPathResult } = await load.import(
  dnd + "/transforms/onDropNode",
);

const block = (id, text = id) => ({ id, type: "p", children: [{ text }] });
const editor = (id, ...value) => createPlateEditor({ id, value });
const item = (source, id) => ({
  editor: source,
  editorId: source.id,
  id,
  element: source.children[0],
});
function drop(target, dragItem, direction = "bottom") {
  const editors = new Set([dragItem.editor, target].filter(Boolean));
  usePresentationState
    .getState()
    .hydrateSlides(
      Array.from(editors, ({ id, children }) => ({ id, content: children })),
    );
  const result = getDropPathFromDirection(target, {
    dragItem,
    direction,
    canCreateColumns: true,
    element: target.children[0],
  });
  if (result) applyDropPathResult(target, { dragItem, result });
  return result;
}

test("moves a selection in document order without touching matching ids on the other slide", () => {
  const source = editor("a", block("x"), block("y"), block("z"));
  const target = editor("b", block("x", "keep"), block("z", "last"));
  drop(target, item(source, ["z", "x"]));
  assert.deepEqual(source.children, [block("y")]);
  assert.deepEqual(
    target.children.map((n) => n.children[0].text),
    ["keep", "x", "z", "last"],
  );
  assert.equal(new Set(target.children.map((n) => n.id)).size, 4);
});

test("invalid layout and stale selections leave both slides intact", () => {
  const source = editor("a", block("x"), block("y"));
  const target = editor("b", {
    type: "boxes",
    id: "boxes",
    children: [{ type: "box-item", id: "child", children: [block("x")] }],
  });
  const before = structuredClone([source.children, target.children]);
  assert.equal(
    getDropPathFromDirection(target, {
      direction: "bottom",
      dragItem: item(source, "x"),
      element: target.children[0].children[0],
    }),
    undefined,
  );
  drop(target, item(source, ["x", "gone"]));
  assert.deepEqual([source.children, target.children], before);
});

test("can move a whole nested component into a new column", () => {
  const boxes = {
    id: "g",
    type: "boxes",
    children: [{ type: "box-item", id: "child", children: [block("x")] }],
  };
  const source = editor("a", boxes, block("keep"));
  const target = editor("b", block("g", "other"));
  drop(target, item(source, "g"), "right");
  assert.deepEqual(source.children, [block("keep")]);
  const [group] = target.children;
  assert.equal(group.type, "column_group");
  const moved = group.children[1].children[0];
  assert.equal(moved.type, "boxes");
  assert.equal(moved.children[0].children[0].children[0].text, "x");
  assert.notEqual(moved.children[0].id, "child");
});

test("same-slide reorder and palette insertion still use their original behavior", () => {
  const target = editor("a", block("x"), block("y"));
  drop(target, { ...item(target, "y"), element: target.children[1] }, "top");
  assert.deepEqual(
    target.children.map((n) => n.id),
    ["y", "x"],
  );
  drop(target, { id: "new", element: block("new") });
  assert.equal(target.children[1].paletteDropMutable, true);
  assert.equal(target.children[1].children[0].text, "new");
});

test("a rejected insert never removes the source block", () => {
  const source = editor("a", block("x"), block("remain"));
  const target = editor("b", block("y"));
  target.tf.insertNodes = () => {};
  drop(target, item(source, "x"));
  assert.deepEqual(source.children, [block("x"), block("remain")]);
  assert.deepEqual(target.children, [block("y")]);
});

test("moving an image into a layout and back updates both slides in one undo step", async () => {
  const { finishSlideDrop } = await load.import(dnd + "/utils/slideDrag");
  const { usePresentationHistoryState } = await load.import(
    "@/states/presentation-history-state",
  );
  const state = () => usePresentationState.getState();
  const history = () => usePresentationHistoryState.getState();
  const rootImage = { query: "", url: "/image.png" };
  const image = { ...block("image", ""), type: "img", ...rootImage };
  const a = editor("a", image, block("remain"));
  const b = editor("b", block("image", "keep"));
  state().hydrateSlides([
    {
      id: "a",
      content: a.children,
      componentComments: [{ id: "c", nodeId: "image", text: "caption", createdAt: 1 }],
    },
    { id: "b", content: b.children },
  ]);
  history().initializeHistory(state().slides);
  state().updateSlide("a", { bgColor: "#fff" });
  finishSlideDrop(item(a, "image"), "b", { rootImage, layoutType: "right" });
  assert.deepEqual(a.children, [block("remain")]);
  assert.equal(state().slides[0].componentComments, undefined);
  assert.equal(state().slides[1].componentComments[0].nodeId, null);
  assert.deepEqual(state().slides[1].rootImage, rootImage);
  assert.deepEqual(state().slides[1].content, b.children);
  history().undo();
  assert.equal(state().slides[0].content[0].type, "img");
  assert.equal(state().slides[0].bgColor, "#fff");
  assert.equal(state().slides[1].rootImage, undefined);
  history().redo();
  const dragItem = { ...item(b, "root"), element: image, isRootImage: true };
  const result = getDropPathFromDirection(a, {
    dragItem,
    direction: "top",
    element: a.children[0],
  });
  applyDropPathResult(a, { dragItem, result });
  assert.equal(state().slides[0].componentComments[0].nodeId, state().slides[0].content[0].id);
  assert.equal(state().slides[1].componentComments, undefined);
  assert.equal(state().slides[0].content[0].url, rootImage.url);
  assert.equal(state().slides[1].rootImage, undefined);
  assert.equal(state().slides[1].content[0].children[0].text, "keep");
  history().undo();
  assert.deepEqual(state().slides[1].rootImage, rootImage);
  assert.deepEqual(state().slides[0].content, [block("remain")]);
});

test("slide drop follows the pointer across unequal cards and skips unchanged positions", async () => {
  const { slideCollision } = await load.import(
    "@/hooks/presentation/usePresentationSlides",
  );
  const droppableRects = new Map([
    ["a", { left: 0, right: 300, top: 0, height: 100, bottom: 100 }],
    ["b", { left: 0, right: 300, top: 120, height: 400, bottom: 520 }],
    ["c", { left: 0, right: 300, top: 540, height: 100, bottom: 640 }],
  ]);
  const items = [...droppableRects.keys()];
  const target = (index, y, x = 150) =>
    slideCollision({
      active: {
        id: items[index],
        data: { current: { sortable: { containerId: "slides", items, index } } },
      },
      droppableRects,
      pointerCoordinates: { x, y },
    })[0]?.id;
  assert.equal(target(0, 310), undefined);
  assert.equal(target(0, 330), "b");
  assert.equal(target(0, 530), "b");
  assert.equal(target(0, 630), "c");
  assert.equal(target(2, 330), undefined);
  assert.equal(target(2, 310), "b");
  assert.equal(target(2, 110), "b");
  assert.equal(target(2, 10), "a");
  assert.equal(target(0, 630, 400), undefined);
  assert.equal(target(2, -100), undefined);
});

test("nested comments follow new ids after a cross-slide drop with collisions", () => {
  const source = editor("a", {
    id: "group",
    type: "boxes",
    children: [{ type: "box-item", id: "child", children: [block("text")] }],
  }, block("keep"));
  const target = editor("b", block("child"));
  const state = () => usePresentationState.getState();
  const note = { id: "note", nodeId: "child", text: "Review", createdAt: 1 };
  state().hydrateSlides([
    { id: "a", content: source.children, componentComments: [note] },
    { id: "b", content: target.children, componentComments: [{ ...note, id: "other" }] },
  ]);
  const dragItem = item(source, "group");
  const result = getDropPathFromDirection(target, {
    dragItem,
    direction: "bottom",
    element: target.children[0],
  });
  applyDropPathResult(target, { dragItem, result });
  const [before, after] = state().slides;
  assert.equal(before.componentComments, undefined);
  assert.notEqual(after.content[1].children[0].id, "child");
  assert.deepEqual(after.componentComments.map((c) => c.nodeId), [
    "child",
    after.content[1].children[0].id,
  ]);
});
