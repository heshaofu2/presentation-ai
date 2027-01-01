import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { chromium } from "playwright-core";

const origin = process.env.AUTOSAVE_TEST_ORIGIN;
assert.match(origin, /^http:\/\/localhost:\d+$/);
assert.match(process.env.AUTOSAVE_TEST_DB, /^presentation-save-test-/);
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
const id = "s_" + randomBytes(16).toString("hex");
const docId = "reading-" + id;
const paragraph = (text) => ({ type: "p", children: [{ text }] });
const slides = [
  {
    id: "intro",
    aspectRatio: { type: "ratio", value: "16:9" },
    content: [
      { type: "h1", children: [{ text: "Reading" }] },
      {
        type: "column_group",
        children: ["Left", "Right"].map((text) => ({
          type: "column",
          width: "50%",
          children: [paragraph(text)],
        })),
      },
    ],
  },
  { id: "secret", hidden: true, content: [paragraph("Not shared")] },
  {
    id: "long",
    content: Array.from({ length: 65 }, (_, i) => paragraph("Line " + i)),
  },
  { id: "last", content: [paragraph("Last")] },
];

try {
  await db.query(
    `INSERT INTO "BaseDocument"
    (id,title,type,"userId","documentType","updatedAt","presentationShareId","presentationShareEnabled")
    VALUES ($1,'Reading test','PRESENTATION','test-owner','presentation',now(),$2,true)`,
    [docId, id],
  );
  await db.query(
    `INSERT INTO "Presentation" (id,content,outline) VALUES ($1,$2,'{}')`,
    [docId, JSON.stringify({ slides })],
  );
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    locale: "en-US",
  });
  await page.goto(origin + "/share/presentation/" + id, { timeout: 90000 });
  const left = page.getByText("Left", { exact: true });
  const right = page.getByText("Right", { exact: true });
  await page.locator('[data-slide-frame="intro"] [data-reflow]').waitFor();
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.locator("[data-slide-frame]").count(), 3);
  assert.ok(
    (await left.boundingBox()).height >= 14,
    "Body text should remain readable",
  );
  assert.ok(
    (await right.boundingBox()).y > (await left.boundingBox()).y,
    "Stack columns",
  );
  const viewport = page.locator("[data-reading-mode]");
  assert.equal(await viewport.getAttribute("data-reading-mode"), "paged");
  const changeMode = async (name) => {
    await page.touchscreen.tap(100, 24);
    await page.getByRole("button", { name, exact: true }).tap();
  };
  await changeMode("Continuous scroll");
  await page.locator('[data-reading-mode="continuous"]').waitFor();
  await page.reload();
  await page.locator('[data-reading-mode="continuous"]').waitFor();
  assert.equal(await page.getByRole("application").count(), 0);
  await page
    .locator('[data-slide-frame="intro"] [data-reflow]')
    .scrollIntoViewIfNeeded();
  await page.evaluate(() => document.fonts.ready);
  const sharedBounds = await viewport.boundingBox();
  const sharedColumn = await right.boundingBox();
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForFunction(() => {
    const grid = document.querySelector("[data-presentation-column-grid]");
    return grid && grid.children[1].getBoundingClientRect().x > 300;
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page
    .locator('[data-slide-frame="intro"] [data-reflow]')
    .scrollIntoViewIfNeeded();
  const line = page.getByText("Line 30", { exact: true });
  await line.evaluate((node) => node.scrollIntoView({ block: "center" }));
  await page.locator('[data-slide-frame="long"].z-999').waitFor();
  for (const [width, height] of [
    [844, 390],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction((width) => {
      const editor = document.querySelector(
        '[data-slide-frame="long"] [data-slate-editor]',
      );
      return Math.abs(editor.getBoundingClientRect().width - width) < 3;
    }, width);
    await page.waitForFunction(
      (node) => {
        const top = node.getBoundingClientRect().top;
        return (
          top > 0 &&
          top < window.innerHeight &&
          node.closest("[data-slide-frame]").classList.contains("z-999")
        );
      },
      await line.elementHandle(),
      { timeout: 5000 },
    );
  }
  const before = (await line.boundingBox()).y;
  await changeMode("Page by page");
  await page.locator('[data-reading-mode="paged"]').waitFor();
  assert.ok(
    Math.abs((await line.boundingBox()).y - before) < 5,
    "Retain reading position",
  );
  const cdp = await page.context().newCDPSession(page);
  for (const [type, x] of [
    ["touchStart", 50],
    ["touchMove", 140],
    ["touchMove", 300],
    ["touchEnd", null],
  ]) {
    await cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: x ? [{ x, y: 400 }] : [],
    });
  }
  await cdp.detach();
  await page.locator('[data-slide-frame="last"].z-999').waitFor();
  // The author and visitor use the same layout and the browser preference.
  await changeMode("Continuous scroll");
  const author = page;
  const path = "/presentation/" + docId;
  await author.goto(origin + "/auth/signin?lang=en&callbackUrl=" + path);
  await author.getByLabel("Email").fill("test@example.test");
  await author.getByLabel("Password").fill("local-only-test-password");
  await author.getByRole("button", { name: "Sign in", exact: true }).click();
  await author.waitForURL(origin + path, { timeout: 90000 });
  await author.locator('[contenteditable="true"] .slate-p').first().waitFor();
  await author.getByRole("button", { name: /^Present(?: Present)?$/ }).click();
  const reading = author.locator('[data-reading-mode="continuous"]');
  await reading.waitFor();
  await reading
    .locator('[data-slide-frame="intro"] [data-reflow]')
    .scrollIntoViewIfNeeded();
  assert.deepEqual(await reading.boundingBox(), sharedBounds);
  await author.evaluate(() => document.fonts.ready);
  const authored = await reading
    .getByText("Right", { exact: true })
    .boundingBox();
  assert.ok(Math.abs(authored.width - sharedColumn.width) < 1);
  assert.ok(Math.abs(authored.y - sharedColumn.y) < 2);
  assert.equal(await reading.locator('[data-slide-frame="secret"]').count(), 0);
  await author
    .locator(".theme-background .animate-spin")
    .first()
    .waitFor({ state: "hidden" });
  await author.keyboard.press("PageDown");
  await author.waitForFunction(
    () => document.querySelector("[data-reading-mode]").scrollTop > 100,
  );
  await author.keyboard.press("Escape");
  await author.locator('[contenteditable="true"] .slate-p').first().waitFor();
  await author.setViewportSize({ width: 1200, height: 820 });
  await author
    .getByRole("button", { name: "Record presentation" })
    .click({ timeout: 5000 });
  await author.locator('[data-reading-mode="paged"]').waitFor();
  assert.equal(await author.locator("[data-reflow]").count(), 0);
  console.log(
    "PASS responsive reading, persistence, rotation, position, author parity and recording entry",
  );
} finally {
  await browser.close();
  await db.query('DELETE FROM "BaseDocument" WHERE id=$1', [docId]);
  await db.end();
}
