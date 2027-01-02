import assert from "node:assert/strict";
import pg from "pg";
import { chromium } from "playwright-core";
import { publish } from "./plugin-fixture.mjs";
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
  const items = page.locator("[data-review-item]");
  const canvas = page.locator("[data-review-canvas]");
  const item = (id) => page.locator('[data-review-item="' + id + '"]');
  const acceptItem = (id) =>
    item(id).getByRole("button", { name: "Accept change", exact: true });
  const decline = (id) =>
    item(id).getByRole("button", { name: "Decline change", exact: true });
  const waitForReview = async () => {
    await item("page:a").waitFor();
    assert.equal(await items.count(), 4);
    await canvas.waitFor();
  };
  const open = () => button("Edit presentation with Copilot").click();
  const close = async () => {
    await button("Close card AI editor").click();
    await composer.waitFor({ state: "hidden" });
  };
  const apply = async (count, confirm = true) => {
    const ack = page.waitForResponse((r) => r.url().endsWith("/apply"));
    const label = "Apply selected (" + count + ")";
    await button(label).click();
    if (confirm)
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: label, exact: true })
        .click();
    const response = await ack;
    assert.equal(response.status(), 200);
    await canvas.waitFor({ state: "hidden" });
    await composer.waitFor();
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
  const [split] = draft.groups.map((g) => g.id);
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
  const newId = draft.groups[0].changes[1].page.id;
  const addedItem = "page:" + newId;
  for (const bad of [
    { acceptedItemIds: [], reviewRevision: 0 },
    { acceptedItemIds: ["page:nope"], reviewRevision: 0 },
    { acceptedItemIds: [addedItem, addedItem], reviewRevision: 0 },
    { acceptedItemIds: [addedItem], reviewRevision: 0, groupIds: [split] },
  ]) {
    assert.equal(
      (
        await api.post(url + "/apply", {
          data: { ...bad, baseVersion: draft.baseVersion },
        })
      ).status(),
      400,
    );
  }
  assert.ok(await button("Apply selected (0)").isDisabled());
  await canvas.getByText("Rewritten", { exact: true }).waitFor();
  await canvas
    .locator('[data-review-page="a"]')
    .getByRole("button", { name: "View original" })
    .click();
  await canvas.getByText("Heading", { exact: true }).waitFor();
  await item(addedItem).locator("button").first().click();
  await button("All slides").click();
  await button("Changes only").click();
  assert.equal(
    await item(addedItem)
      .locator("button")
      .first()
      .getAttribute("aria-current"),
    "true",
  );
  await acceptItem(addedItem).click();
  await decline("page:a").click();
  await button("Apply selected (1)").click();
  await page
    .getByRole("alertdialog")
    .getByText(/may repeat content/)
    .waitFor();
  await button("Continue editing").click();
  assert.deepEqual(await read(), before);
  await button("Close card AI editor").click();
  await button("Keep for later").click();
  await button("Review deck task").click();
  await waitForReview();
  assert.equal(
    await acceptItem(addedItem).getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(await decline("page:a").getAttribute("aria-pressed"), "true");
  // A lost acknowledgement can retry the same keep, but a stale tab cannot
  // replace the decisions that were just restored.
  const keep = {
    acceptedItemIds: [addedItem],
    rejectedItemIds: ["page:a"],
    reviewRevision: 0,
  };
  assert.equal((await api.post(url + "/keep", { data: keep })).status(), 200);
  assert.equal(
    (
      await api.post(url + "/keep", {
        data: { ...keep, rejectedItemIds: [] },
      })
    ).status(),
    409,
  );
  assert.equal(
    (
      await api.post(url + "/apply", {
        data: {
          acceptedItemIds: [addedItem],
          baseVersion: draft.baseVersion,
          reviewRevision: 0,
        },
      })
    ).status(),
    409,
  );
  const accepted = await apply(1);
  assert.deepEqual(accepted.acceptedItemIds, [addedItem]);
  const after = await check(before.theme, 3);
  assert.equal(after.content.slides[1].id, draft.groups[0].changes[1].page.id);
  assert.equal(after.content.slides[1].content[1].variant, "arrow");
  assert.deepEqual(after.content.slides[0], before.content.slides[0]);
  assert.deepEqual(after.content.slides[2], before.content.slides[1]);
  assert.equal(
    (await api.post(url + "/apply", { data: accepted })).status(),
    200,
  );
  assert.equal(
    (
      await api.post(url + "/apply", {
        data: { ...accepted, acceptedItemIds: ["theme"] },
      })
    ).status(),
    409,
  );
  await submit("刚才采纳的页面再精简");
  await canvas.getByText("Short", { exact: true }).waitFor();
  assert.equal(await items.count(), 1);
  await button("Discard changes").click();
  await canvas.waitFor({ state: "hidden" });
  assert.deepEqual(await read(), after);
  await close();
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
  await page.getByRole("button", { name: /^Theme\b/ }).first().click();
  await page.getByRole("alertdialog").waitFor();
  await button("Continue editing").click();
  await decline("theme").click();
  await decline("page:b").click();
  await acceptItem("page:a").click();
  await item("page:" + added)
    .locator("button")
    .first()
    .click();
  const nextUrl = await submit("继续修改拆出的页面");
  await page.getByText("仅保留拆页并改标题", { exact: true }).waitFor();
  assert.deepEqual(requests.at(-1).acceptedItemIds, ["page:a"]);
  assert.equal(requests.at(-1).slideId, added);
  assert.equal(
    (await (await api.get(nextUrl)).json()).progress.pluginDigest,
    nextPlugin.id,
  );
  await page.getByText("3333333", { exact: true }).waitFor();
  console.log("PASS new request on the same draft uses v3");
  assert.equal(await items.count(), 4);
  assert.equal(await decline("page:b").getAttribute("aria-pressed"), "true");
  assert.equal(await acceptItem("page:a").getAttribute("aria-pressed"), "true");
  await acceptItem("page:" + added).click();
  await apply(2, false);
  await close();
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
  await decline("page:b").click();
  await button("Accept all pending").click();
  await apply(3, false);
  await close();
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
  await page.goto(origin + "/presentation/test-follow");
  await page
    .locator('[data-slide-frame] [contenteditable="true"]')
    .first()
    .waitFor();
  await open();
  await submit("审阅第 3、8、18、22 页");
  await item("page:s18").waitFor();
  await item("page:s18").locator("button").first().click();
  await acceptItem("page:s18").click();
  const targetPage = canvas.locator('[data-review-page="s18"]');
  const checkFocus = async () => {
    await targetPage.getByText("Revised 18", { exact: true }).waitFor();
    assert.ok(
      await targetPage.evaluate((el) => {
        const top = el.getBoundingClientRect().top;
        return top > 0 && top < innerHeight / 2;
      }),
    );
    assert.equal(
      await acceptItem("page:s18").getAttribute("aria-pressed"),
      "true",
    );
  };
  await button("All slides").click();
  await canvas.locator('[data-review-page="s17"]').waitFor();
  await checkFocus();
  await button("Changes only").click();
  await checkFocus();
  assert.equal(await canvas.locator("[data-review-page]").count(), 4);
  await button("Discard changes").click();
  await canvas.waitFor({ state: "hidden" });
  await close();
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
