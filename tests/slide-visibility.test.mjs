import { createJiti } from "jiti";
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";

const load = createJiti(import.meta.url, {
  alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
  jsx: { runtime: "automatic" },
});
const { usePresentationState: store } = await load.import("@/states/presentation-state");

const slides = [
  { id: "first", hidden: true },
  { id: "a" },
  { id: "middle", hidden: true },
  { id: "b", hidden: false },
  { id: "last", hidden: true },
].map((slide) => ({ ...slide, content: [] }));

test("playback skips hidden slides at both ends and between visible slides", () => {
  const state = store.getState();
  state.hydrateSlides(slides);
  state.setCurrentSlideId("first");
  state.setIsPresenting(true);
  const current = () => store.getState().currentSlideId;
  assert.equal(current(), "a");
  state.previousSlide();
  assert.equal(current(), "a");
  state.nextSlide();
  assert.equal(current(), "b");
  state.nextSlide();
  assert.equal(current(), "b");
  state.previousSlide();
  assert.equal(current(), "a");
  state.setIsPresenting(false);
  assert.equal(store.getState().slides.length, slides.length);
  state.setCurrentSlideId("b");
  state.setIsPresenting(true);
  assert.equal(current(), "b");
  state.setIsPresenting(false);
});

test("an entirely hidden deck remains editable and never enters playback", () => {
  const state = store.getState();
  state.hydrateSlides(slides.filter((slide) => slide.hidden));
  state.setCurrentSlideId("middle");
  state.setIsPresentingLoading(true);
  state.setIsPresenting(true);
  assert.equal(store.getState().isPresenting, false);
  assert.equal(store.getState().isPresentingLoading, false);
  assert.equal(store.getState().currentSlideId, "middle");
});
