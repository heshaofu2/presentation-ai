import assert from "node:assert/strict";

export async function checkPresentSizing(open, query, until) {
  const heading = { type: "h1", children: [{ text: "Heading" }] };
  const rows = (length) => [
    heading,
    ...Array.from({ length }, (_, i) => ({
      type: "p",
      children: [{ text: "Row " + i }],
    })),
  ];
  const content = rows(24);
  const slides = [
    { id: "short", content: content.slice(0, 2) },
    { id: "fluid", aspectRatio: { type: "fluid" }, content },
    { id: "fixed", aspectRatio: { type: "ratio", value: "16:9" }, content },
    { id: "legacy", aspectRatio: { type: "tall" }, content: rows(80) },
  ];
  query(`INSERT INTO "BaseDocument" (id,title,type,"userId","updatedAt","documentType")
    VALUES ('test-sizing','Sizing','PRESENTATION','test-owner',now(),'presentation');
    INSERT INTO "Presentation" (id,content,outline)
    VALUES ('test-sizing','${JSON.stringify({ slides })}', '{}')`);
  const page = await open("sizing");
  const frame = (id) => page.locator(`[data-slide-frame="${id}"]`);
  const metrics = (id) =>
    frame(id).evaluate((node) => {
      const editor = node.querySelector("[data-slate-editor]");
      return {
        width: editor.getBoundingClientRect().width,
        y: node.getBoundingClientRect().y,
        scroll: node.scrollHeight - node.clientHeight,
        top: node.scrollTop,
        heading: node.querySelector(".slate-h1").getBoundingClientRect().height,
      };
    });
  await page.getByRole("button", { name: "Open presentation menu" }).click();
  await page.getByRole("menuitem", { name: "Page Setup" }).click();
  await page.getByRole("button", { name: /Default.*Fluid/ }).waitFor();
  await page.getByRole("button", { name: /Traditional.*16:9/ }).waitFor();
  assert.equal(await page.getByText("85vh").count(), 0);
  await page.getByRole("button", { name: /^Present(?: Present)?$/ }).click();
  await frame("short").locator('[data-is-presenting="true"]').waitFor();
  await page.keyboard.press("ArrowRight");
  await until(
    async () => (await metrics("fluid")).y === 0,
    "fluid slide is active",
  );
  await frame("fluid").locator(".slate-h1").hover({ trial: true });
  const short = await metrics("short");
  assert.equal(short.scroll, 0);
  assert.ok(short.width >= page.viewportSize().width - 2);
  for (const id of ["fluid", "legacy"]) {
    const size = await metrics(id);
    assert.ok(Math.abs(size.width - short.width) < 2);
    assert.ok(Math.abs(size.heading - short.heading) < 2);
    assert.ok(size.scroll > 100);
  }
  assert.ok((await metrics("legacy")).scroll > 3 * page.viewportSize().height);
  const fixed = await metrics("fixed");
  assert.equal(fixed.scroll, 0);
  assert.ok(fixed.heading < short.heading);
  await page.mouse.move(400, 350);
  // A wheel event can return before Chromium finishes scrolling. Wait for
  // the full movement before reversing direction.
  const step = 100;
  await page.mouse.wheel(0, step);
  await until(
    async () => (await metrics("fluid")).top === step,
    "wheel scrolls down",
  );
  await page.mouse.wheel(0, -step);
  await until(
    async () => (await metrics("fluid")).top === 0,
    "wheel scrolls up",
  );
  await page.mouse.wheel(0, 2000);
  await until(async () => {
    const { top, scroll } = await metrics("fluid");
    return top === scroll;
  }, "wheel reaches the bottom before changing slides");
  await page.mouse.wheel(0, 100);
  await until(
    async () => (await metrics("fixed")).y === 0,
    "next wheel advances",
  );
  await page.close();
}
