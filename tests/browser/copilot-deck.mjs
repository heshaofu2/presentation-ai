import { publish } from "./plugin-fixture.mjs";
import assert from "node:assert/strict";
import pg from "pg";
import { chromium } from "playwright-core";
const origin = process.env.AUTOSAVE_TEST_ORIGIN;
assert(/^http:\/\/localhost:\d+$/.test(origin));
assert(process.env.AUTOSAVE_TEST_DB?.startsWith("presentation-save-test-"));
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const read = async () =>
  (
    await db.query(
      `select content,theme from "Presentation" where id='test-11'`,
    )
  ).rows[0];

const before = await read();
console.log(
  "baseline",
  before.theme,
  before.content.slides.map((x) => x.id),
);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
const page = await browser.newPage({
  locale: "en-US",
  viewport: { width: 1540, height: 920 },
});
page.setDefaultTimeout(25000);
page.on("pageerror", (e) => console.log("error", e.message.slice(0, 200)));
const button = (name) => page.getByRole("button", { name, exact: true });
const check = async (theme, len) => {
  for (let i = 0; i < 40; i++) {
    const x = await read();
    if (x.theme === theme && x.content.slides.length === len) return x;
    await page.waitForTimeout(200);
  }
  const x = await read();
  throw new Error(
    JSON.stringify({
      theme: x.theme,
      len: x.content.slides.length,
      expected: [theme, len],
    }),
  );
};
try {
  await page.goto(
    origin + "/auth/signin?lang=en&callbackUrl=/presentation/test-11",
  );
  await page.getByLabel("Email").fill("test@example.test");
  await page.getByLabel("Password").fill("local-only-test-password");
  await button("Sign in").click();
  await page
    .locator('[data-slide-frame] [contenteditable="true"]')
    .first()
    .waitFor({ timeout: 90000 });
  const requests = [];
  const runs = origin + "/api/copilot/runs";
  const api = page.request;
  page.on("request", (r) => {
    if (r.url() === runs && r.method() === "POST")
      requests.push(r.postDataJSON());
    if (r.url().endsWith("/api/agent/presentation"))
      throw Error("Unexpected LangGraph request");
  });
  const composer = page.getByLabel("Ask Copilot");
  const submit = async (prompt) => {
    await composer.fill(prompt);
    const received = page.waitForResponse(
      (r) => r.url() === runs && r.status() === 202,
    );
    await composer.press("Enter");
    await received;
    assert.equal(requests.at(-1).mode, "deck");
    return runs + "/" + requests.at(-1).id;
  };
  const boxes = page.locator("section[data-card-copilot] input[type=checkbox]");
  const waitForReview = async () => {
    await page.getByText("整稿草稿完成", { exact: true }).waitFor();
    assert.equal(await boxes.count(), 3);
  };
  const open = () => button("Edit presentation with Copilot").click();
  const apply = async (count) => {
    const ack = page.waitForResponse((r) => r.url().endsWith("/apply"));
    await button("Apply selected (" + count + ")").click();
    const response = await ack;
    assert.equal(response.status(), 200);
    await composer.waitFor({ state: "hidden" });
    return response.request().postDataJSON();
  };
  const undo = async () => {
    await page.keyboard.press("ControlOrMeta+z");
    const old = await check(before.theme, 2);
    assert.deepEqual(
      old.content.slides.map((s) => s.id),
      ["a", "b"],
    );
    assert.equal(old.content.slides[0].content[0].children[0].text, "Heading");
  };
  await open();
  const url = await submit("整稿测试");
  await page.reload();
  await page.getByRole("button", { name: /Review deck task/ }).click();
  await waitForReview();
  const draft = await (await api.get(url)).json();
  assert.equal(draft.mode, "deck");
  assert.deepEqual(
    draft.groups.map((g) => g.changes.length),
    [2, 1, 1],
  );
  const [split, theme, other] = draft.groups.map((g) => g.id);
  const body = { baseVersion: draft.baseVersion, groupIds: [split] };
  for (const bad of [
    {},
    { groupIds: [] },
    { ...body, groupIds: ["missing"] },
    { ...body, groupIds: [split, split] },
    { ...body, changes: [{ op: "delete", id: "b" }] },
  ]) {
    assert.equal((await api.post(url + "/apply", { data: bad })).status(), 400);
  }
  assert.equal((await read()).content.slides.length, 2);
  await boxes.first().uncheck();
  assert.equal(
    await page.locator("section[data-card-copilot] option").count(),
    2,
  );
  await boxes.first().check();
  await boxes.nth(1).uncheck();
  await boxes.last().uncheck();
  await boxes.first().uncheck();
  assert.ok(await button("Apply selected (0)").isDisabled());
  await boxes.first().check();
  await button("Close card AI editor").click();
  await button("Keep for later").click();
  await button("Review deck task").click();
  await waitForReview();
  assert.equal(await boxes.nth(1).isChecked(), false);
  assert.equal(await boxes.last().isChecked(), false);
  const accepted = await apply(1);
  assert.deepEqual(accepted.groupIds, [split]);
  const after = await check(before.theme, 3);
  assert.equal(after.content.slides[1].id, draft.groups[0].changes[1].page.id);
  assert.equal(after.content.slides[1].content[1].variant, "arrow");
  assert.deepEqual(after.content.slides[2], before.content.slides[1]);
  assert.equal(
    (await api.post(url + "/apply", { data: accepted })).status(),
    200,
  );
  assert.equal(
    (
      await api.post(url + "/apply", {
        data: { ...accepted, groupIds: [theme, other] },
      })
    ).status(),
    409,
  );
  await undo();
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await check(before.theme, 3);
  await undo();
  await open();
  const second = await submit("整稿测试");
  await waitForReview();
  const previous = await (await api.get(second)).json();
  assert.equal(previous.progress.plugin, "2".repeat(40));
  const nextPlugin = publish(3);
  await page.getByText("2222222", { exact: true }).waitFor();
  const added = previous.groups[0].changes[1].page.id;
  await boxes.nth(1).uncheck();
  await boxes.last().uncheck();
  await page.getByLabel("Preview slide").selectOption(added);
  const nextUrl = await submit("继续修改拆出的页面");
  await page.getByText("仅保留拆页并改标题", { exact: true }).waitFor();
  assert.deepEqual(requests.at(-1).groupIds, [previous.groups[0].id]);
  assert.equal(requests.at(-1).slideId, added);
  assert.equal(
    (await (await api.get(nextUrl)).json()).progress.pluginDigest,
    nextPlugin.id,
  );
  await page.getByText("3333333", { exact: true }).waitFor();
  console.log("PASS new request on the same draft uses v3");
  assert.equal(await boxes.count(), 1);
  await apply(1);
  const continued = await check(before.theme, 3);
  assert.equal(continued.content.slides[1].id, added);
  assert.equal(
    continued.content.slides[1].content[0].children[0].text,
    "Revised split",
  );
  assert.deepEqual(continued.content.slides[2], before.content.slides[1]);
  await undo();
  await open();
  await submit("整稿测试");
  await waitForReview();
  await boxes.last().uncheck();
  await apply(2);
  await check("ocean", 3);
  await page.waitForTimeout(1100);
  await undo();
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await check("ocean", 3);
  await undo();
  await page.reload();
  await page
    .locator('[data-slide-frame] [contenteditable="true"]')
    .getByText("Heading", { exact: true })
    .first()
    .waitFor();
  assert.equal(await page.getByLabel("Ask Copilot").count(), 0);
  await open();
  const finalUrl = await submit("整稿测试");
  await waitForReview();
  const final = await (await api.get(finalUrl)).json();
  const modified = structuredClone((await read()).content);
  modified.slides[1].content[0].children[0].text = "Manual title";
  const manual = await api.put(origin + "/api/presentation/test-11/save", {
    data: {
      expected: final.baseVersion,
      requestId: crypto.randomUUID(),
      patch: { content: modified },
    },
  });
  assert.equal(manual.status(), 200);
  const version = (await manual.json()).version;
  const accept = async (index, expected) =>
    api.post(finalUrl + "/apply", {
      data: { groupIds: [final.groups[index].id], baseVersion: expected },
    });
  assert.equal((await accept(0, final.baseVersion)).status(), 409);
  assert.equal((await accept(2, version)).status(), 409);
  const merged = await accept(0, version);
  assert.equal(merged.status(), 200);
  assert.deepEqual((await read()).content.slides[2], modified.slides[1]);
  // Restore the two-page fixture for subsequent autosave tests.
  assert.equal(
    (
      await api.put(origin + "/api/presentation/test-11/save", {
        data: {
          expected: (await merged.json()).version,
          requestId: crypto.randomUUID(),
          patch: { content: before.content, theme: before.theme },
        },
      })
    ).status(),
    200,
  );
  console.log(
    "PASS Pi deck recovery, selected continuation, replay, conflicts, undo and redo",
  );
} catch (e) {
  console.log((await page.locator("body").innerText()).slice(-680));
  throw e;
} finally {
  await browser.close();
  await db.end();
}
