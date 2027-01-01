import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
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
const viewport = { width: 1200, height: 820 };
const owner = await browser.newContext({
  locale: "en-US",
  viewport,
  permissions: ["clipboard-read", "clipboard-write"],
});
const stranger = await browser.newContext({ viewport, locale: "en-US" });
const visitor = await browser.newContext({ viewport, locale: "en-US" });
const mobile = await browser.newContext({
  locale: "zh-CN",
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
});
const docPath = "/presentation/share-test";
const legacyPath = "/share/presentation/share-test";
const noAccess = "Share link unavailable";

async function signIn(context, email, path) {
  const page = await context.newPage();
  await page.goto(origin + "/auth/signin?lang=en&callbackUrl=" + path);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("local-only-test-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL(origin + path, { timeout: 90000 });
  return page;
}

const activeFrame = (page, slideId) =>
  page.locator(`[data-slide-frame="${slideId}"].z-999:visible`);
async function awaitFrame(page, id) {
  await activeFrame(page, id).waitFor({ timeout: 90000 });
  await page.waitForFunction((id) => {
    const frame = document.querySelector(`[data-slide-frame="${id}"].z-999`);
    return frame && Math.abs(frame.getBoundingClientRect().top) < 1;
  }, id);
}

try {
  const edit = await signIn(owner, "test@example.test", "/presentation/test-1");
  const image = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aH+4AAAAASUVORK5CYII=",
    "base64",
  );
  const upload = await owner.request.post(origin + "/api/slides/images", {
    data: image,
    headers: { "x-slide-upload": "1", "content-type": "image/png" },
  });
  assert.equal(upload.status(), 200);
  const { url: originalImage } = await upload.json();
  await db.query(`INSERT INTO "BaseDocument"
    (id,title,type,"userId","documentType","updatedAt","isPublic")
    VALUES ('share-test','Share fixture','PRESENTATION','test-owner','presentation',now(),true)`);
  await db.query(
    `INSERT INTO "Presentation" (id,content,theme,prompt,"searchResults","toolCalls","selectedChunks",outline)
    VALUES ('share-test',$1,'mystique','private-prompt-fixture','["private-search-fixture"]',
      '["private-tool-fixture"]','["private-chunk-fixture"]','{private-outline-fixture}')`,
    [
      JSON.stringify({
        slides: [
          {
            id: "wide",
            layoutType: "right",
            aspectRatio: { type: "ratio", value: "16:9" },
            rootImage: {
              query: "Fixture image",
              url: originalImage,
              imageSource: "upload",
            },
            content: [
              { type: "h1", children: [{ text: "Shared heading" }] },
              { type: "p", children: [{ text: "Original paragraph" }] },
            ],
          },
          {
            id: "notes",
            hidden: true,
            content: [{ type: "h1", children: [{ text: "private-slide-fixture" }] }],
          },
          {
            id: "portrait",
            aspectRatio: { type: "ratio", value: "9:16" },
            content: [{ type: "h1", children: [{ text: "Portrait slide" }] }],
          },
        ],
      }),
    ],
  );
  assert.equal(
    (
      await visitor.request.get(origin + legacyPath, { maxRedirects: 0 })
    ).status(),
    307,
  );
  assert.equal(
    (await visitor.request.get(origin + originalImage)).status(),
    404,
  );
  await db.query(
    `INSERT INTO "User" (id,email,name,"hasAccess") VALUES ('share-stranger','share-stranger@example.test','Stranger',true)`,
  );
  execFileSync(
    process.execPath,
    ["scripts/set-password.js", "share-stranger@example.test"],
    {
      input: "local-only-test-password\n",
      stdio: ["pipe", "ignore", "inherit"],
    },
  );
  const other = await signIn(
    stranger,
    "share-stranger@example.test",
    "/presentation",
  );
  await other.goto(origin + legacyPath);
  await other
    .locator('[data-slide-frame="wide"]')
    .getByText("Shared heading", { exact: true })
    .waitFor({ timeout: 90000 });
  assert.equal(
    await other.getByRole("button", { name: "Share", exact: true }).count(),
    0,
  );
  assert.equal(
    (await stranger.request.get(origin + originalImage)).status(),
    200,
  );

  assert.equal(await other.locator('[data-slide-frame="notes"]').count(), 0);
  const cover = origin + "/api/presentation/share-test/thumbnail";
  const coverUpload = await owner.request.post(cover, {
    data: image,
    headers: { "content-type": "image/png" },
  });
  assert.equal(coverUpload.status(), 204);
  assert.equal((await owner.request.get(cover)).status(), 200);
  assert.equal((await stranger.request.get(cover)).status(), 404);
  const invalid = await owner.request.put(origin + "/api" + docPath + "/save", {
    data: {
      requestId: crypto.randomUUID(),
      expected: new Date().toISOString(),
      patch: { content: { slides: [{ id: "wide", content: [], hidden: "true" }] } },
    },
  });
  assert.equal(invalid.status(), 400);

  await edit.goto(origin + docPath);
  await edit
    .locator('[contenteditable="true"] .slate-p')
    .first()
    .waitFor({ timeout: 90000 });
  const present = edit.getByRole("button", { name: /^Present(?: Present)?$/ });
  const notes = edit.locator('[data-slide-frame="notes"]');
  const hiddenLabel = "Hidden in presentations and shared links";
  await notes.getByText(hiddenLabel).waitFor();
  await edit.locator('[data-slide-thumbnail="notes"]').click();
  await present.click();
  await awaitFrame(edit, "wide");
  const layout = await activeFrame(edit, "wide")
    .locator("[data-slide-content]")
    .boundingBox();
  assert.equal(await notes.count(), 0);
  assert.equal(await edit.getByRole("button", { name: /^Go to slide/ }).count(), 2);
  await edit.keyboard.press("ArrowRight");
  await awaitFrame(edit, "portrait");
  await edit.keyboard.press("ArrowLeft");
  await awaitFrame(edit, "wide");
  await edit.keyboard.press("Escape");

  const openDialog = () =>
    edit.getByRole("button", { name: "Share", exact: true }).click();
  const dialog = edit.getByRole("dialog");
  const toggle = dialog.getByRole("switch", { name: "Enable link sharing" });
  const link = dialog.getByRole("textbox", { name: "Share link" });

  await openDialog();
  await toggle.waitFor();
  assert.equal(await toggle.getAttribute("aria-checked"), "false");
  await toggle.click();
  await link.waitFor();
  const first = await link.inputValue();
  assert.match(
    new URL(first).pathname,
    /^\/share\/presentation\/s_[a-f0-9]{32}$/,
  );
  const shareImage = originalImage + "?share=" + first.split("/").at(-1);
  await dialog.getByRole("button", { name: "Copy link" }).click();
  assert.equal(
    await edit.evaluate(() => navigator.clipboard.readText()),
    first,
  );

  const page = await visitor.newPage();
  page.on("pageerror", (error) =>
    console.error("Shared presentation:", error.message),
  );
  const shareState = (
    await db.query(`SELECT "isPublic", "presentationShareEnabled"
    FROM "BaseDocument" WHERE id='share-test'`)
  ).rows[0];
  assert.deepEqual(shareState, {
    isPublic: false,
    presentationShareEnabled: true,
  });
  await page.goto(origin + "/share/presentation/s_invalid");
  await page.getByText(noAccess, { exact: true }).waitFor();
  const response = await page.goto(first);
  assert.equal(response.status(), 200);
  assert.match(response.headers()["cache-control"], /no-store/);
  assert.equal(response.headers()["referrer-policy"], "no-referrer");
  assert.match(response.headers()["x-robots-tag"], /noindex/);
  assert.doesNotMatch(
    await response.text(),
    /private-(prompt|search|tool|chunk|outline|slide)-fixture/,
  );
  await awaitFrame(page, "wide");
  await page.waitForFunction(
    (url) =>
      Array.from(document.images).some(
        (image) =>
          image.getAttribute("src") === url &&
          image.complete &&
          image.naturalWidth > 0,
      ),
    shareImage,
  );
  assert.deepEqual(
    await activeFrame(page, "wide")
      .locator("[data-slide-content]")
      .boundingBox(),
    layout,
  );
  assert.equal(await page.locator('[contenteditable="true"]').count(), 0);
  assert.equal(
    await page.getByRole("button", { name: "Share", exact: true }).count(),
    0,
  );
  await other.goto(origin + legacyPath);
  await other.getByText(noAccess, { exact: true }).waitFor();
  assert.equal(await other.locator('[data-slide-frame="wide"]').count(), 0);
  assert.equal(
    (await stranger.request.get(origin + originalImage)).status(),
    404,
  );
  assert.equal((await owner.request.get(origin + originalImage)).status(), 200);
  const otherUpload = await owner.request.post(origin + "/api/slides/images", {
    data: Buffer.concat([image, Buffer.from([0])]),
    headers: { "x-slide-upload": "1", "content-type": "image/png" },
  });
  assert.equal(otherUpload.status(), 200);
  const { url: unreferenced } = await otherUpload.json();
  assert.equal((await owner.request.get(origin + unreferenced)).status(), 200);
  assert.equal(
    (
      await visitor.request.get(
        origin + unreferenced + "?share=" + first.split("/").at(-1),
      )
    ).status(),
    404,
  );

  await page.keyboard.press("ArrowRight");
  await awaitFrame(page, "portrait");
  await page.getByRole("button", { name: "Go to slide 1" }).click();
  await awaitFrame(page, "wide");
  await page.keyboard.press("Escape");
  await awaitFrame(page, "wide");
  const phone = await mobile.newPage();
  await phone.goto(first);
  await awaitFrame(phone, "wide");
  assert.equal(await phone.locator("html").getAttribute("lang"), "zh-CN");
  assert.equal(await page.locator("html").getAttribute("lang"), "en");
  await activeFrame(phone, "wide").getByText("Shared heading", { exact: true }).waitFor();
  await phone
    .getByRole("application", { name: "手机演示导航" })
    .tap({ position: { x: 300, y: 300 } });
  await awaitFrame(phone, "portrait");

  await edit.keyboard.press("Escape");
  const paragraph = edit.locator('[contenteditable="true"] .slate-p').first();
  await paragraph.click();
  await edit.keyboard.press(
    process.platform === "darwin" ? "Meta+ArrowRight" : "End",
  );
  const saved = edit.waitForResponse(
    (res) => res.url().endsWith(docPath + "/save") && res.ok(),
  );
  await edit.keyboard.insertText(" updated");
  await saved;
  await page.reload();
  await activeFrame(page, "wide")
    .getByText("Original paragraph updated")
    .waitFor();

  async function toggleVisibility(trigger, name) {
    await trigger.click();
    const saved = edit.waitForResponse(
      (res) => res.url().endsWith(docPath + "/save") && res.ok(),
    );
    await edit.getByRole("menuitem", { name, exact: true }).click();
    await saved;
  }
  const wideMenu = edit.locator('[data-slide-frame="wide"]')
    .getByRole("button", { name: "Card menu" });
  const actions = (number) => edit.getByRole("button", { name: `Card ${number} actions` });
  await toggleVisibility(wideMenu, "Hide slide");
  await edit.reload();
  await edit.locator('[data-slide-frame="wide"]').getByText(hiddenLabel).waitFor();
  const hiddenResponse = await page.reload();
  assert.doesNotMatch(await hiddenResponse.text(), /Shared heading|private-slide-fixture/);
  await awaitFrame(page, "portrait");
  assert.equal((await visitor.request.get(origin + shareImage)).status(), 404);
  assert.equal((await owner.request.get(origin + originalImage)).status(), 200);

  await toggleVisibility(actions(3), "Hide slide");
  assert.equal(await present.isDisabled(), true);
  await page.reload();
  await page.getByText("This presentation has no slides.").waitFor();
  assert.equal(await page.locator("[data-slide-frame]").count(), 0);
  const mod = process.platform === "darwin" ? "Meta" : "Control";
  await edit.locator('[data-slide-thumbnail="wide"]').click();
  await edit.locator('[data-slide-thumbnail="portrait"]').click({ modifiers: [mod] });
  await toggleVisibility(actions(1), "Show 2 slides");
  const hiddenFrames = edit.locator("[data-slide-frame]").filter({ hasText: hiddenLabel });
  assert.deepEqual(
    await hiddenFrames.evaluateAll((frames) => frames.map((frame) => frame.dataset.slideFrame)),
    ["notes"],
  );
  await edit.keyboard.press(`${mod}+z`);
  await edit.locator('[data-slide-frame="wide"]').getByText(hiddenLabel).waitFor();
  assert.equal(await present.isDisabled(), true);
  const redone = edit.waitForResponse(
    (res) => res.url().endsWith(docPath + "/save") && res.ok(),
  );
  await edit.keyboard.press(`${mod}+Shift+z`);
  await redone;
  const restored = await page.reload();
  assert.doesNotMatch(await restored.text(), /private-slide-fixture/);
  await awaitFrame(page, "wide");
  // Streaming can briefly leave an extra copy inside a hidden container.
  assert.deepEqual(
    await page.locator("[data-slide-frame]:visible").evaluateAll(
      (frames) => frames.map((frame) => frame.dataset.slideFrame),
    ),
    ["wide", "portrait"],
  );
  assert.equal((await visitor.request.get(origin + shareImage)).status(), 200);

  async function unavailable(url, asset) {
    await page.goto(url);
    await page.getByText(noAccess, { exact: true }).waitFor();
    assert.equal((await visitor.request.get(origin + asset)).status(), 404);
    assert.equal((await owner.request.get(origin + asset)).status(), 404);
  }

  await openDialog();
  await toggle.click();
  await link.waitFor({ state: "hidden" });
  await unavailable(first, shareImage);
  await toggle.click();
  await link.waitFor();
  assert.equal(await link.inputValue(), first);
  assert.equal((await visitor.request.get(origin + shareImage)).status(), 200);

  await dialog.getByRole("button", { name: "Replace link", exact: true }).click();
  await edit.getByRole("button", { name: "Replace", exact: true }).click();
  await dialog.getByText("Link replaced. The previous link has expired.").waitFor();
  const second = await link.inputValue();
  const newImage = originalImage + "?share=" + second.split("/").at(-1);
  assert.notEqual(second, first);
  await unavailable(first, shareImage);
  await page.goto(second);
  await awaitFrame(page, "wide");
  assert.equal((await visitor.request.get(origin + newImage)).status(), 200);

  await edit.keyboard.press("Escape");
  await edit.goto(origin + "/presentation");
  const openFixture = edit.getByRole("button", {
    name: "Open Share fixture",
    exact: true,
  });
  await openFixture.hover();
  await openFixture
    .locator("..")
    .getByRole("button", { name: "Presentation actions" })
    .click();
  await edit.getByRole("menuitem", { name: "Move to trash" }).click();
  await edit
    .getByRole("alertdialog")
    .getByRole("button", { name: "Move to trash" })
    .click();
  await openFixture.waitFor({ state: "hidden" });
  await edit.getByRole("button", { name: "Trash", exact: true }).click();
  const restore = edit.getByRole("button", { name: "Restore Share fixture" });
  await restore.waitFor();
  await unavailable(second, newImage);

  await restore.click();
  await edit.getByText("Trash is empty").waitFor();
  await unavailable(second, newImage);
  assert.equal(
    (
      await db.query(
        `SELECT "presentationShareId" FROM "BaseDocument" WHERE id='share-test'`,
      )
    ).rows[0].presentationShareId,
    second.split("/").at(-1),
  );
  // The CLI must share the editor's link state, including disabled links.
  const endpoint = origin + "/api/slides/share-test/share";
  async function issue(userId, editAccess) {
    const token = (editAccess ? "slides_edit_" : "slides_") + randomBytes(32).toString("hex");
    await db.query('UPDATE "User" SET "slideImportTokenHash"=$1 WHERE id=$2', [
      createHash("sha256").update(token).digest("hex"), userId,
    ]);
    return { authorization: "Bearer " + token };
  }
  const limited = await issue("test-owner", false);
  const otherHeaders = await issue("share-stranger", true);
  const enable = { operation: "enable" };
  const disable = { operation: "disable" };
  const api = (headers, data) => visitor.request.fetch(endpoint, {
    method: data ? "POST" : "GET", headers, data,
  });
  for (const data of [undefined, enable]) {
    assert.equal((await api({}, data)).status(), 401);
    assert.equal((await api(limited, data)).status(), 403);
    assert.equal((await api(otherHeaders, data)).status(), 404);
  }
  const headers = await issue("test-owner", true);
  const status = await api(headers);
  assert.match(status.headers()["cache-control"], /no-store/);
  assert.equal((await status.json()).sharePath, null);
  assert.equal((await api(headers, { ...enable, userId: "share-stranger" })).status(), 400);
  assert.equal((await api(headers, { operation: "replace" })).status(), 400);
  const active = await (await api(headers, enable)).json();
  assert.equal(origin + active.sharePath, second);
  assert.deepEqual(await (await api(headers, enable)).json(), active);
  assert.deepEqual(await (await api(headers)).json(), active);
  const replace = { operation: "replace", currentShareId: active.shareId };
  const changed = await (await api(headers, replace)).json();
  assert.notEqual(changed.shareId, active.shareId);
  assert.equal((await api(headers, replace)).status(), 409);
  await unavailable(second, newImage);
  await page.goto(origin + changed.sharePath);
  await awaitFrame(page, "wide");
  assert.equal((await api(headers, disable)).status(), 200);
  assert.equal((await (await api(headers)).json()).enabled, false);
  await page.reload();
  await page.getByText(noAccess, { exact: true }).waitFor();
  console.log(
    "PASS slide visibility, share owner controls, preview parity, phone navigation, latest save, revocation and legacy access",
  );
} finally {
  await browser.close();
  await db.end();
}
