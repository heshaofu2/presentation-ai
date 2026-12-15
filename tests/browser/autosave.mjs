import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

import { chromium } from "playwright-core";
const db = process.env.AUTOSAVE_TEST_DB;
const origin = process.env.AUTOSAVE_TEST_ORIGIN;
assert(
  db?.startsWith("presentation-save-test-") &&
    /^http:\/\/localhost:\d+$/.test(origin),
);
const query = (sql) =>
  execFileSync(
    "docker",
    [
      "exec",
      db,
      "psql",
      "-XAt",
      "-v",
      "ON_ERROR_STOP=1",
      "-U",
      "test",
      "-c",
      sql,
    ],
    { encoding: "utf8" },
  ).trim();
const value = (id) =>
  query(`SELECT content::text FROM "Presentation" WHERE id='${id}'`);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (check, msg) => {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await wait(100);
  }
  throw new Error(msg);
};
try {
  const ctx = await browser.newContext();
  const login = await ctx.newPage();
  await login.goto(origin + "/auth/signin?lang=en&callbackUrl=/presentation/test-1");
  await login.getByLabel("Email").fill("test@example.test");
  await login.getByLabel("Password").fill("local-only-test-password");
  await login.getByRole("button", { name: "Sign in", exact: true }).click();
  const ed = (p) =>
    p.locator('[contenteditable="true"] .slate-p [data-slate-string]').first();
  await ed(login).waitFor({ timeout: 90000 });
  const open = async (n) => {
    let p = await ctx.newPage();
    await p.goto(origin + "/presentation/test-" + n);
    await ed(p).waitFor();
    return p;
  };
  const edit = async (p, text) => {
    await ed(p).click();
    await p.keyboard.press(
      process.platform === "darwin" ? "Meta+ArrowRight" : "End",
    );
    await p.keyboard.insertText(text);
  };
  const [a, b] = await Promise.all([open(2), open(2)]);
  await edit(a, "-confirmed");
  await until(() => value("test-2").includes("-confirmed"), "first save");
  await edit(b, "-conflict");
  await b.getByRole("button", { name: "刷新获取最新版" }).waitFor();
  assert(!value("test-2").includes("-conflict"));
  await b.getByRole("button", { name: "刷新获取最新版" }).click();
  await ed(b).waitFor();
  assert((await ed(b).innerText()).includes("-confirmed"));
  await b.getByText("查看上次本地修改").click();
  assert((await b.getByLabel("本地草稿").inputValue()).includes("-conflict"));
  console.log("PASS stale tab rejected and draft retained after refresh");
  const q = await open(3);
  await edit(q, "-quick");
  await q.reload();
  await ed(q).waitFor();
  assert((await ed(q).innerText()).includes("-quick"));
  await until(() => value("test-3").includes("-quick"), "recovered save");
  console.log("PASS immediate reload");
  const f = await open(4);
  let blocked = true;
  await f.route("**/save", (r) =>
    blocked
      ? r.fulfill({ status: 403, json: { message: "Denied" } })
      : r.continue(),
  );
  await edit(f, "-reject");
  await f.getByRole("button", { name: "重试", exact: true }).waitFor();
  assert(!value("test-4").includes("-reject"));
  blocked = false;
  await f.getByRole("button", { name: "重试", exact: true }).click();
  await until(() => value("test-4").includes("-reject"), "permission retry");
  console.log("PASS rejected save");
  const n = await open(5);
  let attempt = 0;
  await n.route("**/save", async (r) => {
    if (!attempt++) {
      await r.fetch();
      await r.abort();
    } else await r.continue();
  });
  await edit(n, "-receipt");
  await until(() => attempt > 1, "receipt retry");
  await n.getByText("Saved", { exact: true }).waitFor();
  assert.equal(
    query(
      `SELECT count(*) FROM "PresentationRevision" WHERE "documentId"='test-5'`,
    ),
    "1",
  );
  console.log("PASS lost reply idempotent");
  const off = await open(6);
  await off.route("**/save", (r) => r.abort());
  await edit(off, "-offline");
  await off.getByText("未保存", { exact: false }).first().waitFor();
  await off.unroute("**/save");
  await off.evaluate(() => window.dispatchEvent(new Event("online")));
  await until(() => value("test-6").includes("-offline"), "reconnect");
  console.log("PASS network recovery");
  const img = await open(7);
  await img.route("**/api/slides/images", (r) =>
    r.fulfill({ status: 502, json: { message: "storage unavailable" } }),
  );
  await ed(img).click();
  await ed(img).evaluate((el) => {
    const bytes = Uint8Array.from(
      atob(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf2sAAAAASUVORK5CYII=",
      ),
      (x) => x.charCodeAt(0),
    );
    const d = new DataTransfer();
    d.items.add(new File([bytes], "test.png", { type: "image/png" }));
    el.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: d,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await img.getByText("图片未上传", { exact: true }).waitFor();
  assert(!value("test-7").includes("blob:"));
  await img.unroute("**/api/slides/images");
  await img.getByRole("button", { name: "重试", exact: true }).click();
  await until(
    () => value("test-7").includes("/api/slides/images/"),
    "image save",
  );
  await img.reload();
  await until(
    () =>
      img
        .locator('img[src*="/api/slides/images/"]')
        .evaluateAll((els) =>
          els.some((el) => el.complete && el.naturalWidth > 0),
        ),
    "image reload",
  );
  console.log("PASS image failure, retry and reload");

  const inlineImage = img
    .locator('[contenteditable=true] img[src*="/api/slides/images/"]')
    .first();
  const assetUrl = await inlineImage.getAttribute("src");
  const handle = inlineImage
    .locator("xpath=ancestor::*[@data-dnd-wrapper][1]")
    .locator("[draggable=true]")
    .first();
  await inlineImage.hover();
  const rightEdge = img.locator("div.top-16.right-0.bottom-0").last();
  const transfer = await img.evaluateHandle(() => new DataTransfer());
  await handle.dispatchEvent("dragstart", { dataTransfer: transfer });
  await img.waitForFunction(() => document.body.classList.contains("dragging"));
  await rightEdge.dispatchEvent("dragenter", { dataTransfer: transfer });
  await rightEdge.dispatchEvent("dragover", { dataTransfer: transfer });
  await rightEdge.dispatchEvent("drop", { dataTransfer: transfer });
  // The drop removes the original block and its drag handle.
  await img.locator("body").dispatchEvent("dragend", { dataTransfer: transfer });
  await transfer.dispose();
  await until(() => {
    const slide = JSON.parse(value("test-7")).slides[0];
    return (
      slide.layoutType === "right" &&
      slide.rootImage?.query === "" &&
      slide.rootImage.url === assetUrl &&
      !slide.content.some((node) => node.type === "img")
    );
  }, "uploaded image saved in the right edge layout");
  await img.reload();
  await img.locator("[contenteditable=true]").first().waitFor();
  await until(
    () =>
      img
        .locator('img[src*="/api/slides/images/"]')
        .evaluateAll((els) =>
          els.some((el) => el.complete && el.naturalWidth > 0),
        ),
    "right-side image visible after reload",
  );
  console.log("PASS uploaded image dragged to edge, saved and reloaded");
  const closed = await open(8);
  await closed.route("**/save", (r) => r.abort());
  await edit(closed, "-closed-tab");
  await closed.getByRole("button", { name: "重试", exact: true }).waitFor();
  await closed.close();
  const reopened = await open(8);
  await reopened.getByText("查看上次本地修改").click();
  await reopened.getByRole("button", { name: "恢复草稿并继续编辑" }).click();
  await until(
    () => value("test-8").includes("-closed-tab"),
    "closed tab recovery",
  );
  console.log("PASS closed tab draft recovered");
} finally {
  await browser.close();
}
