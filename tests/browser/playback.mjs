import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { chromium } from "playwright-core";
import sharp from "sharp";

const origin = process.env.AUTOSAVE_TEST_ORIGIN;
assert.match(origin, /^http:\/\/localhost:\d+$/);
assert.match(process.env.AUTOSAVE_TEST_DB, /^presentation-save-test-/);
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
const share = "s_" + randomBytes(16).toString("hex");
const id = "playback-" + share;
const phone = {
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  locale: "en-US",
};
const shared = origin + "/share/presentation/" + share;
const owner = await browser.newPage(phone);
const visitor = await browser.newPage(phone);
// Ignore the transient hidden copy of the initial slides during streaming.
const reading = (page) => page.locator("[data-reading-mode]:visible");
const frame = (page, n) =>
  reading(page).locator(`[data-slide-frame="s${n}"].z-999`);
const jump = async (page, n) => {
  await page
    .getByRole("button", { name: "Go to slide " + n, exact: true })
    .click();
  await frame(page, n).waitFor();
};
const checkWindow = async (page) => {
  const count = await reading(page).locator("[data-slate-editor]").count();
  assert.ok(
    count > 0 && count <= 5,
    `Expected 1–5 mounted editors, got ${count}`,
  );
  assert.equal(
    await page.getByRole("button", { name: /^Go to slide / }).count(),
    35,
  );
};
try {
  await owner.goto(origin + "/auth/signin?lang=en&callbackUrl=/presentation");
  await owner.getByLabel("Email").fill("test@example.test");
  await owner.getByLabel("Password").fill("local-only-test-password");
  await owner.getByRole("button", { name: "Sign in", exact: true }).click();
  await owner.waitForURL(origin + "/presentation", { timeout: 90000 });
  const data = await sharp({
    create: { width: 3200, height: 1600, channels: 3, background: "red" },
  })
    .png()
    .toBuffer();
  const upload = await owner.request.post(origin + "/api/slides/images", {
    headers: { "x-slide-upload": "1", "content-type": "image/png" },
    data,
  });
  assert.equal(upload.status(), 200);
  const { url } = await upload.json();
  const slides = Array.from({ length: 35 }, (_, index) => ({
    id: "s" + (index + 1),
    content: [
      { type: "h1", children: [{ text: "Page " + (index + 1) }] },
      ...(index === 16
        ? [{ type: "img", url, query: "Wide photo", children: [{ text: "" }] }]
        : []),
    ],
  }));
  slides.splice(16, 0, {
    id: "hidden",
    hidden: true,
    content: [{ type: "p", children: [{ text: "Private" }] }],
  });
  await db.query(
    `INSERT INTO "BaseDocument" (id,title,type,"userId","documentType","updatedAt","presentationShareId","presentationShareEnabled")
    VALUES ($1,'Playback','PRESENTATION','test-owner','presentation',now(),$2,true)`,
    [id, share],
  );
  await db.query(
    `INSERT INTO "Presentation" (id,content,outline) VALUES ($1,$2,'{}')`,
    [id, JSON.stringify({ slides })],
  );
  const requests = [];
  visitor.on("request", (req) => {
    if (req.url().includes(url)) requests.push(req.url());
  });
  await visitor.goto(shared, { timeout: 90000 });
  await frame(visitor, 1).locator("[data-reflow]").waitFor();
  await checkWindow(visitor);
  assert.equal(requests.length, 0);
  for (let n = 2; n <= 16; n++) {
    await visitor.keyboard.press("ArrowRight");
    await frame(visitor, n).waitFor();
    await checkWindow(visitor);
  }
  await jump(visitor, 17);
  const photo = frame(visitor, 17).getByAltText("Wide photo");
  await photo.waitFor();
  await photo.evaluate((img) => img.decode());
  assert.deepEqual(
    await photo.evaluate((img) => [img.naturalWidth, img.naturalHeight]),
    [1280, 640],
  );
  const preview = await photo.evaluate((img) => img.currentSrc);
  assert.equal(
    (await visitor.request.get(origin + url + "?size=mobile")).status(),
    404,
  );
  const original = await owner.request.get(origin + url);
  assert.deepEqual(await original.body(), data);
  assert.ok(
    requests.every((u) => new URL(u).searchParams.get("share") === share),
  );
  await visitor.reload();
  await frame(visitor, 17).waitFor();
  for (let n = 18; n <= 35; n++) {
    await visitor.keyboard.press("ArrowRight");
    await frame(visitor, n).waitFor();
    await checkWindow(visitor);
  }
  await visitor.touchscreen.tap(100, 24);
  await visitor.getByRole("button", { name: "Continuous scroll" }).tap();
  await visitor.locator('[data-reading-mode="continuous"]').waitFor();
  await jump(visitor, 14);
  await visitor.waitForFunction(() => {
    const el = document.querySelector('[data-slide-frame="s14"]');
    return el && Math.abs(el.getBoundingClientRect().top) < 3;
  });
  assert.ok(
    (await reading(visitor).locator("[data-slate-editor]").count()) < 35,
  );
  await visitor.reload();
  await visitor.locator('[data-reading-mode="continuous"]').waitFor();
  await frame(visitor, 14).waitFor();
  await reading(visitor).evaluate((root) => {
    root.scrollTop = root.scrollHeight;
  });
  await frame(visitor, 35).waitFor();
  await reading(visitor).evaluate((root) => {
    root.scrollTop = 0;
  });
  await frame(visitor, 1).waitFor();
  await owner.goto(origin + "/presentation/" + id, { timeout: 90000 });
  await owner.locator('[contenteditable="true"]').first().waitFor();
  await owner.getByRole("button", { name: /^Present(?: Present)?$/ }).click();
  await owner.locator('[data-reading-mode="paged"]').waitFor();
  await owner
    .locator(".theme-background .animate-spin")
    .first()
    .waitFor({ state: "hidden" });
  await checkWindow(owner);
  await jump(owner, 17);
  const ownerPhoto = frame(owner, 17).getByAltText("Wide photo");
  await ownerPhoto.evaluate((img) => img.decode());
  assert.equal(await ownerPhoto.evaluate((img) => img.naturalWidth), 1280);
  await owner.keyboard.press("ArrowLeft");
  await frame(owner, 16).waitFor();
  await owner.reload();
  await owner.locator('[contenteditable="true"]').first().waitFor();
  await owner.getByRole("button", { name: /^Present(?: Present)?$/ }).click();
  await frame(owner, 16).waitFor();
  await owner.keyboard.press("Escape");
  await owner
    .locator('[data-slide-frame="hidden"] [contenteditable="true"]')
    .first()
    .waitFor();
  assert.equal(await owner.locator("[data-slide-frame]").count(), 36);
  await db.query(
    'UPDATE "BaseDocument" SET "presentationShareEnabled"=false WHERE id=$1',
    [id],
  );
  assert.equal((await visitor.request.get(preview)).status(), 404);
  console.log(
    "PASS paged window, mobile image, reload, continuous jump and editor exit",
  );
} finally {
  await browser.close();
  await db.query('DELETE FROM "BaseDocument" WHERE id=$1', [id]);
  await db.end();
}
