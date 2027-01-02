import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const origin = process.env.AUTOSAVE_TEST_ORIGIN;
assert(/^http:\/\/localhost:\d+$/.test(origin));
assert(process.env.AUTOSAVE_TEST_DB?.startsWith("presentation-save-test-"));
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
const browserContext = await browser.newContext({
  locale: "en-US",
  viewport: { width: 1540, height: 920 },
});
const page = await browserContext.newPage();
page.setDefaultTimeout(45000);
page.on("pageerror", (e) => console.log("pageerror", e.message.slice(0, 200)));
const requests = [];
const api = browserContext.request;
const runs = origin + "/api/copilot/runs";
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
  page.on("request", (request) => {
    if (request.url() === runs && request.method() === "POST")
      requests.push(request.postDataJSON());
    if (request.url().endsWith("/api/agent/presentation"))
      throw Error("Unexpected legacy agent call");
  });
  await ask("你能看到这张表格吗？");
  await page.getByText("能看到三列。", { exact: true }).waitFor();
  assert.equal(requests[0].operation, "conversation");
  assert.equal(await button("Apply changes").count(), 0);
  assert.deepEqual(requests[0].selection.cells, [[1, 0]]);
  await send("补上这一格");
  await page.getByText("已准备好填写预览", { exact: true }).waitFor();
  await button("Apply changes").waitFor();
  assert.equal(requests[1].history.length, 2);
  await send("更换表头背景");
  await page.getByText("已调整表头颜色").waitFor();
  assert.ok(requests[2].parentId);
  assert.equal(requests[2].context, undefined);
  assert.equal(await table.getByText("Alpha", { exact: true }).count(), 1);
  const previewHeader = page.locator('[aria-label="Card Copilot"] th').nth(1);
  assert.equal(
    await previewHeader.evaluate(
      (node) => getComputedStyle(node).backgroundColor,
    ),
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
  const stored = await page.evaluate(() =>
    JSON.stringify([localStorage, sessionStorage]),
  );
  assert.ok(
    !stored.includes("你能看到这张表格吗") &&
      !stored.includes("已调整表头颜色"),
  );
  // A second tab may have saved identical data while the draft was open.
  const identical = await api.put(origin + "/api/presentation/test-12/save", {
    data: {
      expected: requests.at(-1).baseVersion,
      requestId: crypto.randomUUID(),
      patch: { title: "Test 12" },
    },
  });
  assert.equal(identical.status(), 200);
  await button("Apply changes").click();
  await table.getByText("Gamma", { exact: true }).waitFor();
  await page
    .locator('[aria-label="Card Copilot"]')
    .waitFor({ state: "hidden" });
  const applyUrl = runs + "/" + requests.at(-1).id + "/apply";
  // Wait through an autosave debounce interval. A duplicate save would
  // advance the head and invalidate the first application receipt.
  await page.waitForTimeout(1100);
  const replay = await api.post(applyUrl, { data: {} });
  assert.equal(replay.status(), 200);
  assert.equal(
    (await replay.json()).version,
    (await (await api.post(applyUrl, { data: {} })).json()).version,
  );
  await table.getByText("Gamma", { exact: true }).click();
  await page.keyboard.press("ControlOrMeta+z");
  await table.getByText("Alpha", { exact: true }).waitFor();
  await ask("补上这一格");
  await page.getByText("已准备好填写预览", { exact: true }).waitFor();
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
  await ask("拆为三页");
  await button("Apply selected (0)").waitFor();
  const split = await (await api.get(runs + "/" + requests.at(-1).id)).json();
  assert.equal(split.mode, "deck");
  const [first, second, third] = split.groups[0].changes;
  assert.equal(second.after, first.id);
  assert.equal(third.after, second.page.id);
  assert.equal(await page.locator("[data-review-item]").count(),3);
  await button("Discard changes").click();
  await page.locator("[data-review-canvas]").waitFor({state:"hidden"});
  await button("Close card AI editor").click();
  await composer.waitFor({ state: "hidden" });
  await ask("页面结构错误");
  await page
    .getByText("The generated layout failed validation.", { exact: false })
    .waitFor();
  assert.equal(await composer.inputValue(), "页面结构错误");
  assert.equal(await button("Apply changes").count(), 0);
  assert.equal(await table.getByText("Alpha", { exact: true }).count(), 1);
  await button("Close card AI editor").click();
  await composer.waitFor({ state: "hidden" });
  // A new submission and reopening an already failed task should be distinguishable.
  const started = Date.now();
  await ask("整稿审阅超限");
  const alert = page.locator("[data-card-copilot] [role=alert]");
  await alert.waitFor();
  console.log("new submission to error ms", Date.now() - started);
  assert.match(
    await alert.innerText(),
    /^This task reached its token limit after 2 rounds/,
  );
  assert.match(await alert.innerText(), /Waited [0-9]+[.][0-9] s/);
  assert.equal(await composer.inputValue(), "整稿审阅超限");
  assert.equal(await button("Apply changes").count(), 0);
  await button("Close card AI editor").click();
  await composer.waitFor({ state: "hidden" });
  const failedId = crypto.randomUUID();
  const previous = {
    ...requests.at(-1),
    id: failedId,
    mode: "deck",
    selection: null,
  };
  assert.equal((await api.post(runs, { data: previous })).status(), 202);
  for (let i = 0; i < 60; i++) {
    const state = await (await api.get(runs + "/" + failedId)).json();
    if (state.status === "failed") break;
    await page.waitForTimeout(150);
  }
  assert.equal(
    (await (await api.get(runs + "/" + failedId)).json()).status,
    "failed",
  );
  await page.reload();
  await table.waitFor();
  const reopen = button("Review deck task");
  await reopen.waitFor();
  const submissions = requests.length;
  const opened = Date.now();
  await reopen.click();
  await alert.waitFor();
  console.log("previous failure to alert ms", Date.now() - opened);
  assert.match(
    await alert.innerText(),
    /^Previous task: This task reached its token limit after 2 rounds/,
  );
  assert.doesNotMatch(await alert.innerText(), /Waited/);
  assert.equal(requests.length, submissions);
  assert.equal(await composer.inputValue(), "整稿审阅超限");
  assert.equal(await button("Apply changes").count(), 0);
  await button("Close card AI editor").click();
  await composer.waitFor({ state: "hidden" });
  console.log(
    "PASS budget notice, previous failure without a second submission",
  );
  const queued = page.waitForResponse(
    (r) => r.url() === runs && r.status() === 202,
  );
  await ask("后台修改");
  await queued;
  const input = requests.at(-1);
  const url = runs + "/" + input.id;
  await page.close();
  const again = await api.post(runs, { data: input });
  assert.equal(again.status(), 202);
  assert.equal(
    (await api.post(runs, { data: { ...input, prompt: "other" } })).status(),
    409,
  );
  const active = await (await api.get(url)).json();
  assert.ok(["queued", "running"].includes(active.status));
  for (const field of ["base", "groups", "snapshot", "result", "checkpoint"])
    assert.equal(field in active, false);
  // The live document changes after dispatch. The workspace must finish
  // independently, and the eventual application must detect the conflict.
  const save = await api.put(origin + "/api/presentation/test-12/save", {
    data: {
      expected: input.baseVersion,
      requestId: crypto.randomUUID(),
      patch: { title: "New title" },
    },
  });
  assert.equal(save.status(), 200);
  let task;
  for (let i = 0; i < 60; i++) {
    task = await (await api.get(url)).json();
    if (task.status === "review") break;
    await new Promise((r) => setTimeout(r, 250));
  }
  assert.equal(task.status, "review");
  assert.deepEqual(task.progress.skills, ["slides-author"]);
  assert.equal(task.progress.tokens, 855);
  assert.equal(task.groups.length, 1);
  const back = await browserContext.newPage();
  await back.goto(origin + "/presentation/test-12?lang=en");
  await back
    .getByRole("button", { name: /View task/ })
    .first()
    .click();
  await back.getByText("后台修改已完成").waitFor();
  await back
    .getByRole("button", { name: "Apply changes", exact: true })
    .waitFor();
  assert.equal(
    await back
      .locator("[data-slide-frame]")
      .getByText("Alpha", { exact: true })
      .count(),
    1,
  );
  assert.equal((await api.post(url + "/apply", { data: {} })).status(), 409);
  await back
    .getByRole("button", { name: "Apply changes", exact: true })
    .click();
  await back.locator("[data-card-copilot] [role=alert]").waitFor();
  await back
    .getByRole("button", { name: "Discard changes", exact: true })
    .click();
  await back.locator("[data-card-copilot]").waitFor({ state: "hidden" });
  assert.equal((await (await api.get(url)).json()).status, "discarded");
  const canceled = {
    ...input,
    id: crypto.randomUUID(),
    baseVersion: (await save.json()).version,
    prompt: "取消测试",
  };
  assert.equal((await api.post(runs, { data: canceled })).status(), 202);
  const stop = runs + "/" + canceled.id;
  assert.equal((await api.post(stop + "/cancel", { data: {} })).status(), 200);
  assert.equal((await (await api.get(stop)).json()).status, "cancelled");
  assert.equal((await api.post(stop + "/apply", { data: {} })).status(), 409);
  console.log("PASS card copilot");
} catch (error) {
  if (!page.isClosed())
    console.log(
      page.url(),
      (await page.locator("body").innerText()).slice(-450),
    );
  throw error;
} finally {
  await browser.close();
}
