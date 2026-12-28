import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const origin = process.env.AUTOSAVE_TEST_ORIGIN;
assert(/^http:\/\/localhost:\d+$/.test(origin));
assert(process.env.AUTOSAVE_TEST_DB?.startsWith("presentation-save-test-"));
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
const page = await browser.newPage({
  locale: "en-US",
  viewport: { width: 1540, height: 920 },
});
page.setDefaultTimeout(18000);
page.on("pageerror", (e) => console.log("pageerror", e.message.slice(0, 200)));
const requests = [];
try {
  await page.goto(
    origin + "/auth/signin?lang=en&callbackUrl=/presentation/test-12",
    { timeout: 90000 },
  );
  await page.getByLabel("Email").fill("test@example.test");
  await page.getByLabel("Password").fill("local-only-test-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const table = page
    .locator('[data-slide-frame] [contenteditable="true"] table')
    .first();
  await table.waitFor({ timeout: 90000 });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const ask = async (text) => {
    await table.getByText("Alpha", { exact: true }).click();
    await button("Edit card with AI").first().click();
    const input = page.getByLabel("magic menu dropdown control");
    await input.fill(text);
    await input.press("Enter");
  };
  const composer = page.getByLabel("Ask Copilot");
  const send = async (text) => {
    await composer.fill(text);
    await composer.press("Enter");
  };
  await page.route("**/api/presentation/edit-card", async (route) => {
    const body = route.request().postDataJSON();
    requests.push(body);
    const json =
      body.prompt === "补上这一格"
        ? {
            type: "proposal",
            message: "已准备好填写预览",
            operations: [{ op: "text", path: [1, 1, 0, 0, 0], value: "Gamma" }],
          }
        : body.prompt === "更换表头背景"
          ? {
              type: "proposal",
              message: "已调整表头颜色",
              operations: [
                { op: "background", path: [1, 0, 1], color: "#eeeeff" },
              ],
            }
          : { type: "reply", message: "能看到三列。" };
    await route.fulfill({ json });
  });
  await ask("你能看到这张表格吗？");
  await page.getByText("能看到三列。", { exact: true }).waitFor();
  assert.equal(requests[0].operation, "conversation");
  assert.equal(await button("Apply changes").count(), 0);
  assert.deepEqual(requests[0].selection.cells, [[1, 0]]);
  await send("补上这一格");
  await button("Apply changes").waitFor();
  assert.equal(requests[1].history.length, 2);
  await send("更换表头背景");
  await page.getByText("已调整表头颜色").waitFor();
  assert.equal(
    requests[2].card.content[1].children[1].children[0].children[0].children[0]
      .text,
    "Gamma",
  );
  assert.equal(await table.getByText("Alpha", { exact: true }).count(), 1);
  const previewHeader = page.locator('[aria-label="Card Copilot"] th').nth(1);
  assert.equal(
    await previewHeader.evaluate((node) => getComputedStyle(node).backgroundColor),
    "rgb(238, 238, 255)",
  );
  await button("Expand preview").click();
  await button("Back to chat").click();
  await button("View original").click();
  await button("Back to draft").click();
  await send("出处是什么？");
  await page.getByText("能看到三列。", { exact: true }).nth(1).waitFor();
  await button("Close card AI editor").click();
  await button("Continue editing").click();
  await page
    .getByRole("button", { name: /^Theme/ })
    .first()
    .click();
  await button("Continue editing").click();
  await page.locator("[data-leaves-editor]").first().click();
  await button("Continue editing").click();
  const stored = await page.evaluate(() =>
    JSON.stringify([localStorage, sessionStorage]),
  );
  assert.ok(
    !stored.includes("你能看到这张表格吗") &&
      !stored.includes("已调整表头颜色"),
  );
  await button("Apply changes").click();
  await table.getByText("Gamma", { exact: true }).waitFor();
  await page
    .locator('[aria-label="Card Copilot"]')
    .waitFor({ state: "hidden" });
  await table.getByText("Gamma", { exact: true }).click();
  await page.keyboard.press("ControlOrMeta+z");
  await table.getByText("Alpha", { exact: true }).waitFor();
  await ask("补上这一格");
  await button("Apply changes").waitFor();
  assert.equal(requests.at(-1).history.length, 0);
  await button("Close card AI editor").click();
  await page
    .getByRole("alertdialog")
    .getByText("Discard changes", { exact: true })
    .click();
  await composer.waitFor({ state: "hidden" });
  assert.equal(await table.getByText("Alpha", { exact: true }).count(), 1);
  await ask("你能看到这张表格吗？");
  await page.getByText("能看到三列。", { exact: true }).waitFor();
  assert.equal(requests.at(-1).history.length, 0);
  await button("Close card AI editor").click();
  await composer.waitFor({ state: "hidden" });
  await ask("补上这一格");
  await button("Apply changes").waitFor();
  let warned = false;
  page.once("dialog", async (dialog) => {
    warned = dialog.type() === "beforeunload";
    await dialog.accept();
  });
  await page.reload();
  await table.waitFor();
  assert.ok(warned);
  assert.equal(await composer.count(), 0);
  console.log("PASS card copilot");
} catch (error) {
  console.log(page.url(), (await page.locator("body").innerText()).slice(-450));
  throw error;
} finally {
  await browser.close();
}
