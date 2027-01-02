import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

import { chromium } from "playwright-core";
import { checkCaret } from "./caret.mjs";
import { checkEmbedSelection } from "./embed-selection.mjs";
import { checkPresentSizing } from "./present-sizing.mjs";
import { checkThumbnailFollow } from "./thumbnail-follow.mjs";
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
  const ctx = await browser.newContext({ locale: "en-US" });
  const login = await ctx.newPage();
  await login.goto(origin + "/auth/signin?lang=en&callbackUrl=/presentation/test-1");
  await login.getByLabel("Email").fill("test@example.test");
  await login.getByLabel("Password").fill("local-only-test-password");
  await login.getByRole("button", { name: "Sign in", exact: true }).click();
  const ed = (p) =>
    p.locator('[contenteditable="true"] .slate-p [data-slate-string]').first();
  await ed(login).waitFor({ timeout: 90000 });
  const open = async (n) => {
    const p = await ctx.newPage();
    await p.goto(origin + "/presentation/test-" + n);
    await ed(p).waitFor();
    return p;
  };
  const endOfLine = process.platform === "darwin" ? "Meta+ArrowRight" : "End";
  // Chromium can focus the editor before the caret lands in the clicked block.
  const placeCaret = async (block) => {
    await until(async () => {
      await block.click();
      return block.evaluate((node) => node.contains(getSelection()?.anchorNode));
    }, "caret placed in the requested block");
  };
  const edit = async (p, text) => {
    await ed(p).click();
    await p.keyboard.press(endOfLine);
    await p.keyboard.insertText(text);
  };

  await checkCaret(open, query, endOfLine, until);
  console.log("PASS rapid line breaks keep the caret in the edited paragraph or box");

  await checkPresentSizing(open, query, until);
  console.log("PASS fluid presentation scrolling and fixed slide scaling");

  const embeds = await ctx.newPage();
  const mockEmbed = (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<button style="position:absolute;inset:40%" onclick="this.textContent++">0</button>`,
    });
  await embeds.route("https://embed.example.test/site", mockEmbed);
  await embeds.route("https://player.vimeo.com/video/12345", mockEmbed);
  await embeds.goto(origin + "/presentation/test-15");
  await ed(embeds).waitFor();
  await checkEmbedSelection(
    embeds,
    () => JSON.parse(value("test-15")).slides[0],
    until,
  );
  await embeds.close();
  console.log("PASS embedded media selection, interaction, deletion and history");

  const editor = login
    .locator('[data-slide-frame] [contenteditable="true"]')
    .first();
  const blockActions = editor.getByText("Add more blocks", { exact: true });
  await placeCaret(editor.locator(".slate-h1"));
  await login.keyboard.press(endOfLine);
  await login.keyboard.press("Enter");
  await blockActions.waitFor();
  await login.keyboard.type("1. ");
  await editor.locator("ol li").waitFor();
  assert.equal(await blockActions.isVisible(), false);
  await login.keyboard.type("First");
  await login.keyboard.press("Enter");
  await editor.locator('ol[start="2"] li').waitFor();
  assert.equal(await blockActions.isVisible(), false);
  await login.keyboard.press("Enter");
  await blockActions.waitFor();
  await login.keyboard.type("- ");
  await editor.locator("ul li").waitFor();
  assert.equal(await blockActions.isVisible(), false);
  console.log("PASS empty list items hide block actions until exiting the list");

  const alignment = await open(17);
  const alignmentSlide = alignment.locator('[data-slide-frame="a"]');
  const alignmentThumb = alignment.locator('[data-slide-thumbnail="a"]');
  const textAlign = (locator, label) =>
    locator.getByText(label, { exact: true })
      .evaluate((el) => getComputedStyle(el).textAlign);
  for (const [label, expected] of [
    ["Default heading", "start"],
    ["Default paragraph", "start"],
    ["Centered paragraph", "center"],
    ["Right-aligned paragraph", "right"],
  ]) {
    assert.equal(await textAlign(alignmentSlide, label), expected);
    assert.equal(await textAlign(alignmentThumb, label), expected, label);
  }
  await alignment.close();
  console.log("PASS thumbnail text alignment matches the editor");

  const follow = await open("follow");
  await checkThumbnailFollow(follow);
  await follow.close();

  const quotes = await open(14);
  const quoteFrame = quotes.locator('[data-slide-frame="a"]');
  const authors = quoteFrame.getByRole("textbox", { name: "Quote author" });
  const sideAuthor = authors.first();
  const quoteIme = await ctx.newCDPSession(quotes);
  await sideAuthor.click();
  await quoteIme.send("Input.imeSetComposition", {
    text: "zhang",
    selectionStart: 5,
    selectionEnd: 5,
  });
  await quoteIme.send("Input.insertText", { text: "张三" });
  assert.equal(await sideAuthor.inputValue(), "张三");
  await sideAuthor.press("Home");
  await quotes.keyboard.type("Dr. ");
  assert.equal(await sideAuthor.inputValue(), "Dr. 张三");
  assert.equal(await authors.nth(1).inputValue(), "");
  assert.equal(
    await authors.nth(1).getAttribute("placeholder"),
    "Add attribution (optional)",
  );
  assert.equal(await authors.last().inputValue(), "Original");
  await authors.last().click();
  await quotes.keyboard.press("ControlOrMeta+a");
  await quotes.keyboard.press("Backspace");
  const savedQuotes = () => JSON.parse(value("test-14")).slides[0].content;
  await until(() => {
    const saved = savedQuotes();
    return saved[1].author === "Dr. 张三" && !saved[3].author;
  }, "quote author edits saved");
  await quotes.reload();
  await sideAuthor.waitFor();
  assert.equal(await sideAuthor.inputValue(), "Dr. 张三");
  assert.equal(await authors.last().inputValue(), "");
  assert.equal(await quoteFrame.locator('.slate-quote [data-decor="true"]').count(), 1);
  await quotes.getByRole("button", { name: /^Present(?: Present)?$/ }).click();
  await quoteFrame.getByText("- Dr. 张三", { exact: true }).waitFor();
  assert.equal(await quoteFrame.locator(".slate-quote input").count(), 0);
  assert.doesNotMatch(
    await quoteFrame.innerText(),
    /Original|Author name|Add attribution/,
  );
  await quotes.close();
  console.log("PASS optional quote authors support IME, caret edits, clearing and presenting");

  const circles = await open(16);
  const items = circles.locator('[data-slide-frame="a"] .slate-box-item');
  await items.first().hover();
  const bounds = await items.evaluateAll((nodes) =>
    nodes.map((item) => {
      const group = item.closest(".slate-boxes");
      const card = item.querySelector("[data-bg-export]");
      const handle = item.closest("[data-dnd-wrapper]")
        .querySelector(".slate-blockToolbar button");
      return {
        groupBottom: group.getBoundingClientRect().bottom,
        cardBottom: card.getBoundingClientRect().bottom,
        iconTop: item.querySelector("button").getBoundingClientRect().top,
        handleBottom: handle.getBoundingClientRect().bottom,
      };
    }),
  );
  assert.equal(bounds.length, 4);
  for (const box of bounds) {
    assert.ok(box.cardBottom <= box.groupBottom + 1, "card fits inside group");
    assert.ok(box.handleBottom < box.iconTop, "drag handle clears icon button");
  }
  assert.ok(bounds[0].cardBottom < bounds[2].iconTop, "rows do not overlap");
  await items.first().getByRole("button", { name: "Select icon" }).click();
  await circles.getByPlaceholder("Search icons...").waitFor();
  await circles.close();
  console.log("PASS top circle box bounds, drag handles and icon picker");

  const hints = await open(13);
  const hintEditors = hints.locator('[data-slide-frame] [contenteditable="true"]');
  const hintEditor = hintEditors.first();
  const boxes = hintEditor.locator(".slate-callout");
  const addText = (box) =>
    box.evaluate((node) => {
      const body = node.querySelector("[data-placeholder]");
      return !!body && getComputedStyle(body, "::before").content.includes("Add text");
    });
  const quickActions = (box) =>
    box.getByText("Type / to add blocks or...", { exact: true });
  assert.equal(await boxes.count(), 8);
  const backgrounds = await boxes.evaluateAll((nodes) =>
    nodes.map((node) => getComputedStyle(node).backgroundColor),
  );
  assert.deepEqual(backgrounds, [
    "rgb(237, 233, 254)", // question
    "rgb(241, 245, 249)", // note with the old default saved
    "rgb(219, 234, 254)", // info
    "rgb(240, 253, 244)", // success
    "rgb(255, 247, 237)", // warning
    "rgb(254, 242, 242)", // caution
    "rgb(0, 0, 0)", // custom black
    "rgb(255, 255, 255)", // custom white
  ]);
  await hints.emulateMedia({ colorScheme: "dark" });
  await hints.locator("html.dark").waitFor();
  assert.equal(
    await boxes
      .nth(6)
      .locator(".slate-p")
      .evaluate((node) => getComputedStyle(node).color),
    "rgb(250, 250, 250)",
    "custom backgrounds retain theme text in dark mode",
  );
  await hints.emulateMedia({ colorScheme: "light" });
  await hints.locator("html.light").waitFor();
  for (const box of (await boxes.all()).slice(0, 6)) {
    assert(await addText(box));
    await box.locator("[data-placeholder]").click();
    await quickActions(box).waitFor();
    assert.equal(await addText(box), false, "callout hint overlaps paragraph actions");
    await hintEditor.blur();
    await quickActions(box).waitFor({ state: "hidden", timeout: 3000 });
    assert(await addText(box));
  }
  assert.equal(await addText(boxes.last()), false, "empty list has its own marker");
  const question = boxes.first();
  await question.locator("[data-placeholder]").click();
  await quickActions(question).waitFor();
  await question.getByRole("button").last().click();
  await hints.getByPlaceholder("Search blocks...").waitFor();
  assert.equal(await addText(question), false);
  await hints.keyboard.press("Escape");
  await placeCaret(question.locator(".slate-p"));
  const hintIme = await ctx.newCDPSession(hints);
  await hintIme.send("Input.imeSetComposition", {
    text: "ni",
    selectionStart: 2,
    selectionEnd: 2,
  });
  await quickActions(question).waitFor({ state: "hidden" });
  assert.equal(await addText(question), false);
  await hints.keyboard.insertText("你");
  await question.getByText("你", { exact: true }).waitFor();
  assert.equal(await addText(question), false);
  await hints.keyboard.press("Backspace");
  await quickActions(question).waitFor();
  assert.equal(await addText(question), false);
  await boxes.nth(1).locator("[data-placeholder]").click();
  await quickActions(boxes.nth(1)).waitFor();
  assert(await addText(question));
  const blank = hintEditors.nth(1);
  const defaultHint = blank.getByText("Type Something...", { exact: true });
  await placeCaret(blank.locator(".slate-p"));
  await quickActions(blank).waitFor();
  assert.equal(await defaultHint.isVisible(), false);
  await blank.blur();
  await defaultHint.waitFor({ timeout: 3000 });
  assert.equal(await quickActions(blank).isVisible(), false);
  await hints.close();
  console.log("PASS callout hints do not overlap actions, lists or IME text");

  const mod = process.platform === "darwin" ? "Meta" : "Control";
  const contents = await open(12);
  const table = contents
    .locator('[data-slide-frame] [contenteditable="true"] table')
    .first();
  await table.hover();
  const selectedCells = table.locator('[aria-selected="true"]');
  const savedTable = () => JSON.parse(value("test-12")).slides[0].content[1];
  const cells = table.locator("th, td[data-slate-node]");
  const rows = table.locator("tr");
  const moveRow = async (from, to, edge) => {
    const source = rows.nth(from);
    const rowText = await source.textContent();
    const target = rows.nth(to);
    await source.locator("td:first-child > button").hover();
    const box = await target.boundingBox();
    const y = edge === "top" ? box.y : box.y + box.height;
    const inside = y + (edge === "top" ? 6 : -6);
    await contents.mouse.down();
    await contents.mouse.move(box.x + 60, inside, { steps: 12 });
    // React DnD batches dragover events by animation frame.
    await contents.evaluate(() => new Promise(requestAnimationFrame));
    await contents.mouse.move(box.x + 65, inside);
    const line = target.locator("td:first-child > div");
    await until(async () => {
      if (!(await line.isVisible())) return false;
      const marker = await line.boundingBox();
      return (
        marker &&
        marker.width > box.width * 0.95 &&
        Math.abs(marker.y + marker.height / 2 - y) < 2
      );
    }, "insertion line spans the target row at the drop edge");
    assert.notEqual(
      await line.evaluate((el) => getComputedStyle(el).backgroundColor),
      "rgba(0, 0, 0, 0)",
      "row insertion line must be visible",
    );
    await contents.mouse.up();
    await until(
      async () => (await target.textContent()) === rowText,
      "row moved to the indicated position",
    );
    assert.equal(await table.locator("td:first-child > div").count(), 0);
  };
  await moveRow(1, 2, "bottom");
  await moveRow(2, 1, "top");
  console.log("PASS show the row insertion line and reorder in both directions");
  const columnHandle = (n) =>
    table.getByRole("button", { name: `Select column ${n}`, exact: true });
  const expectTableActions = async (row, column) => {
    for (const [name, visible] of [
      ["Insert row above", row],
      ["Insert row below", row],
      ["Delete row", row],
      ["Insert column left", column],
      ["Insert column right", column],
      ["Delete column", column],
    ]) {
      const action = contents.getByRole("button", { name, exact: true });
      await until(async () => (await action.isVisible()) === visible, name);
    }
  };
  const rowHandle = (n) => rows.nth(n).locator("td:first-child > button");
  await rowHandle(1).click();
  await expectTableActions(true, false);
  await until(async () => (await selectedCells.count()) === 3, "whole row selected");
  assert.deepEqual(await selectedCells.allTextContents(), ["Alpha", "What", "03"]);
  await rowHandle(2).click();
  await contents.getByRole("button", { name: "Insert row above" }).click();
  await until(async () => (await rows.count()) === 4, "insert above the new selection");
  assert.equal(await cells.nth(3).textContent(), "Alpha");
  assert.equal(await cells.nth(9).textContent(), "Beta");
  await contents.keyboard.press(`${mod}+z`);
  await until(async () => (await rows.count()) === 3, "undo row insertion");
  await columnHandle(2).click();
  await expectTableActions(false, true);
  await placeCaret(cells.nth(4));
  await expectTableActions(true, true);
  const start = await cells.nth(3).boundingBox();
  const end = await cells.nth(4).boundingBox();
  await contents.mouse.move(start.x + 20, start.y + 20);
  await contents.mouse.down();
  await contents.mouse.move(end.x + 20, end.y + 20, { steps: 12 });
  await contents.mouse.up();
  await until(async () => (await selectedCells.count()) === 2, "partial row selected");
  await expectTableActions(true, true);
  console.log("PASS table actions follow row, column and cell selections");

  const extendSelection = { modifiers: ["Shift"] };
  const tableAction = (name) => contents.getByRole("button", { name, exact: true });
  const undoTableChange = async (count = 9) => {
    await contents.keyboard.press(`${mod}+z`);
    await until(async () => (await cells.count()) === count, "restore table");
  };

  await rowHandle(2).click();
  await rowHandle(0).click(extendSelection);
  await tableAction("Delete table").waitFor();
  assert.equal(await selectedCells.count(), 9);
  assert.equal(await tableAction("Delete row").isVisible(), false);
  assert.equal(await tableAction("Delete column").isVisible(), false);
  await rowHandle(1).click(extendSelection);
  await expectTableActions(true, false);
  assert.deepEqual(await selectedCells.allTextContents(), [
    "Alpha", "What", "03", "Beta", "Why", "07",
  ]);
  await tableAction("Cell background").click();
  await tableAction("orange").click();
  await contents.keyboard.press("Escape");
  const coloredCells = table.locator('[style*="--cellBackground: #FE9900" i]');
  await until(async () => (await coloredCells.count()) === 6, "color both rows");
  await contents.keyboard.press(`${mod}+z`);
  await until(async () => (await coloredCells.count()) === 0, "undo row color");

  await rowHandle(1).click();
  await rowHandle(2).click(extendSelection);
  await until(async () => (await selectedCells.count()) === 6, "extend rows");
  await expectTableActions(true, false);
  await tableAction("Insert row above").click();
  await until(async () => (await rows.count()) === 4, "insert above both rows");
  assert.equal(await cells.nth(6).textContent(), "Alpha");
  await undoTableChange();
  await rowHandle(1).click();
  await contents.keyboard.press("Shift+ArrowDown");
  await until(async () => (await selectedCells.count()) === 6, "extend rows by keyboard");
  await expectTableActions(true, false);
  await tableAction("Delete row").click();
  await until(async () => (await rows.count()) === 1, "delete both rows");
  assert.deepEqual(await cells.allTextContents(), ["Topic", "Question", "Page"]);
  await undoTableChange();

  await cells.first().click();
  await cells.nth(3).click(extendSelection);
  await tableAction("Merge selected cells").click();
  await until(async () => (await cells.count()) === 8, "merge first two rows in column one");
  // Let the merge persist before deletion so they form two undo steps.
  await until(() => savedTable().children[1]?.children.length === 2, "save merged cells in row 2");
  await rowHandle(0).click();
  await rowHandle(1).click(extendSelection);
  await tableAction("Delete row").click();
  await until(async () => (await rows.count()) === 1, "delete rows containing a merged cell");
  assert.deepEqual(await cells.allTextContents(), ["Beta", "Why", "07"]);
  await undoTableChange(8);
  await undoTableChange();

  await cells.nth(5).click();
  await cells.nth(8).click(extendSelection);
  await tableAction("Merge selected cells").click();
  await until(async () => (await cells.count()) === 8, "merge last two cells in column three");
  await until(() => savedTable().children[2]?.children.length === 2, "save merged cells in row 3");
  await columnHandle(2).click();
  await columnHandle(3).click(extendSelection);
  await tableAction("Delete column").click();
  await until(async () => (await cells.count()) === 3, "delete columns ending in a merged cell");
  assert.deepEqual(await cells.allTextContents(), ["Topic", "Alpha", "Beta"]);
  await undoTableChange(8);
  await undoTableChange();

  await columnHandle(3).click();
  await columnHandle(2).click(extendSelection);
  await until(async () => (await selectedCells.count()) === 6, "extend columns");
  await expectTableActions(false, true);
  await tableAction("Cell borders").click();
  await contents.getByText("No border", { exact: true }).click();
  await until(
    () => savedTable().children.every((row) =>
      row.children.slice(1).every((cell) =>
        cell.borders?.bottom?.size === 0 && cell.borders?.right?.size === 0,
      ),
    ),
    "remove borders from both columns",
  );
  await contents.keyboard.press(`${mod}+z`);
  await until(
    () => savedTable().children.every((row) => row.children.every((cell) => !cell.borders)),
    "undo column borders",
  );
  await columnHandle(3).click();
  await columnHandle(2).click(extendSelection);
  await tableAction("Delete column").click();
  await until(async () => (await cells.count()) === 3, "delete both columns");
  assert.deepEqual(await cells.allTextContents(), ["Topic", "Alpha", "Beta"]);
  await until(() => savedTable().colSizes.length === 1, "save both deleted columns");
  assert.deepEqual(savedTable().colSizes, [880]);
  await undoTableChange();
  await until(() => savedTable().colSizes.length === 3, "save restored columns");
  await contents.reload();
  await table.hover();
  assert.deepEqual(savedTable().colSizes, [280, 340, 260]);
  assert.equal(await cells.count(), 9);
  console.log("PASS table range selection, formatting, insertion, deletion, undo and reload");

  await columnHandle(3).click();
  await until(
    async () => (await selectedCells.first().textContent()) === "Page",
    "last column selected",
  );
  const tableHeading = contents.locator('[contenteditable="true"] .slate-h1').first();
  await columnHandle(3).dragTo(tableHeading, { targetPosition: { x: 40, y: 24 } });
  assert.equal(await cells.nth(2).textContent(), "Page");
  await columnHandle(3).dragTo(table.locator("th").first(), {
    targetPosition: { x: 8, y: 12 },
  });
  const pageFirst = async () => (await cells.first().textContent()) === "Page";
  await until(pageFirst, "move last column to the left");
  assert.deepEqual(await cells.allTextContents(), [
    "Page", "Topic", "Question",
    "03", "Alpha", "What",
    "07", "Beta", "Why",
  ]);
  assert.deepEqual(await selectedCells.allTextContents(), ["Page", "03", "07"]);
  await contents.keyboard.press(`${mod}+z`);
  const pageLast = async () => (await cells.nth(2).textContent()) === "Page";
  await until(pageLast, "undo column move");
  await contents.keyboard.press(`${mod}+Shift+z`);
  await until(pageFirst, "redo column move");
  await until(() => savedTable().colSizes[0] === 260, "moved column saved");
  assert.deepEqual(savedTable().colSizes, [260, 280, 340]);
  const movedCell = savedTable().children[1].children[0];
  assert.equal(movedCell.background, "#edffef");
  assert.equal(movedCell.children[0].children[0].bold, true);
  await contents.reload();
  await table.hover();
  assert(await pageFirst());
  await columnHandle(1).dragTo(columnHandle(3));
  await until(pageLast, "move first column to the right");
  await until(() => savedTable().colSizes[2] === 260, "restored column order saved");
  console.log("PASS move a table column in both directions, undo, redo and reload");
  await columnHandle(2).click();
  await until(
    async () => (await selectedCells.first().textContent()) === "Question",
    "whole column selected",
  );
  assert.deepEqual(await selectedCells.allTextContents(), ["Question", "What", "Why"]);
  const deleteColumn = contents.getByRole("button", { name: "Delete column" });
  const tableWidth = () => table.evaluate((node) => node.offsetWidth);
  const originalWidth = await tableWidth();
  await deleteColumn.click();
  await until(async () => (await cells.count()) === 6, "middle column deleted");
  assert.deepEqual(await cells.allTextContents(), [
    "Topic",
    "Page",
    "Alpha",
    "03",
    "Beta",
    "07",
  ]);
  await until(
    () => savedTable().children[0].children.length === 2,
    "middle column deletion saved",
  );
  assert.equal(await tableWidth(), originalWidth);
  const [left, right] = savedTable().colSizes;
  assert.equal(left + right, 880);
  assert.ok(Math.abs(left / right - 280 / 260) < 0.0001);
  await contents.keyboard.press(`${mod}+z`);
  await until(async () => (await cells.count()) === 9, "undo column deletion");
  assert.equal(await tableWidth(), originalWidth);
  await until(() => savedTable().colSizes.length === 3, "undo saved");
  assert.deepEqual(savedTable().colSizes, [280, 340, 260]);
  await contents.keyboard.press(`${mod}+Shift+z`);
  await until(async () => (await cells.count()) === 6, "redo column deletion");
  assert.equal(await tableWidth(), originalWidth);
  await until(() => savedTable().colSizes.length === 2, "redo saved");
  await contents.reload();
  await table.hover();
  assert.equal(await tableWidth(), originalWidth);
  await placeCaret(table.getByText("03", { exact: true }));
  await deleteColumn.click();
  await until(
    async () => (await cells.count()) === 3,
    "delete from a nonempty cell",
  );
  assert.deepEqual(await cells.allTextContents(), ["Topic", "Alpha", "Beta"]);
  await until(() => {
    const rows = savedTable().children;
    return rows.length === 3 && rows.every((row) => row.children.length === 1);
  }, "column deletions saved");
  assert.deepEqual(savedTable().colSizes, [880]);
  assert.equal(await tableWidth(), originalWidth);
  await placeCaret(table.getByText("Alpha", { exact: true }));
  await contents.getByRole("button", { name: "Add column", exact: true }).click();
  await until(async () => (await cells.count()) === 6, "auto-sized column added");
  await until(() => savedTable().colSizes.length === 2, "new column saved");
  await columnHandle(2).click();
  const expandedWidth = await tableWidth();
  await deleteColumn.click();
  await until(async () => (await cells.count()) === 3, "auto-sized column deleted");
  assert.equal(await tableWidth(), expandedWidth);
  await until(() => savedTable().colSizes.length === 1, "new column deletion saved");
  await contents.reload();
  await table.hover();
  assert.equal(await tableWidth(), expandedWidth);
  console.log("PASS select and delete a table column, or delete from a cell");

  await placeCaret(table.getByText("Alpha", { exact: true }));
  await contents.getByRole("button", { name: "Add column", exact: true }).click();
  const upper = rows.nth(1).locator("td[data-slate-node]").last();
  const lower = rows.nth(2).locator("td[data-slate-node]").last();
  const tableIme = await ctx.newCDPSession(contents);
  const composeCell = (text) =>
    tableIme.send("Input.imeSetComposition", {
      text,
      selectionStart: text.length,
      selectionEnd: text.length,
    });
  await placeCaret(upper);
  await upper.locator("[data-paragraph-actions]").waitFor();
  // IMEs track a replacement range relative to the text preceding the caret.
  const textBeforeParagraph = () =>
    upper.evaluate((cell) => {
      const range = document.createRange();
      range.setStart(cell, 0);
      range.setEndBefore(cell.querySelector(".slate-p"));
      return range.toString();
    });
  const before = await textBeforeParagraph();
  await composeCell("d");
  assert.equal(await textBeforeParagraph(), before, "stable IME replacement range");
  await upper.click();
  await composeCell("dan");
  assert.equal((await upper.innerText()).trim(), "dan");
  await contents.keyboard.insertText("单机");
  assert.equal(await upper.innerText(), "单机");

  // Click away with a pending candidate, then edit and delete in the next cell.
  await composeCell("版");
  await lower.click();
  await lower.locator("[data-paragraph-actions]").waitFor({ timeout: 3000 });
  await composeCell("w");
  await composeCell("wang");
  assert.match(await lower.innerText(), /wang/);
  assert.equal(await upper.innerText(), "单机版");
  await contents.keyboard.press("Backspace");
  assert.match(await lower.innerText(), /wan/);
  await composeCell("");
  await lower.locator("[data-paragraph-actions]").waitFor();
  await composeCell("wang luo");
  await contents.keyboard.insertText("网络");
  await contents.keyboard.press("Backspace");
  assert.equal(await lower.innerText(), "网");
  assert.equal(await upper.innerText(), "单机版");
  await tableIme.detach();
  await until(() => {
    const saved = savedTable().children;
    const lastText = (row) => row.children.at(-1).children[0].children[0].text;
    return lastText(saved[1]) === "单机版" && lastText(saved[2]) === "网";
  }, "independent cell edits saved");
  await contents.reload();
  await upper.getByText("单机版", { exact: true }).waitFor();
  assert.equal(await lower.innerText(), "网");
  console.log("PASS table IME input, cell switch, cancellation, deletion and reload");
  await contents.close();

  const source = await open(9);
  const destination = await open(10);
  await source.bringToFront();
  await source.locator('[data-slide-thumbnail="source"]').click();
  await source.keyboard.press(`${mod}+c`);
  await destination.bringToFront();
  await ed(destination).click();
  await destination.keyboard.press(`${mod}+v`);
  const pasted = destination.locator(".slide-wrapper").nth(1);
  await pasted.waitFor({ timeout: 10000 });
  assert.match(await pasted.innerText(), /Source card/);
  const pastedId = await pasted
    .locator("[data-slide-content]")
    .getAttribute("id");
  assert.notEqual(pastedId, "presentation-root-source");
  await until(() => {
    const { slides } = JSON.parse(value("test-10"));
    return (
      slides[1]?.bgColor === "#ebe9e1" && slides[1].content[1]?.children[0]?.bold
    );
  }, "whole card saved with its formatting");

  const frame = destination.locator('[data-slide-frame="a"]');
  const frameBounds = await frame.boundingBox();
  await frame.click({
    position: { x: 2, y: frameBounds.height - 2 },
  });
  assert.equal(
    await frame.evaluate((node) => node === document.activeElement),
    true,
  );
  await destination.keyboard.press(`${mod}+c`);
  await destination.locator("[data-slide-thumbnail]").nth(1).click();
  await destination.keyboard.press(`${mod}+v`);
  const copiedFromCanvas = destination.locator(".slide-wrapper").nth(2);
  await copiedFromCanvas.waitFor();
  assert.match(await copiedFromCanvas.innerText(), /Heading/);

  await pasted.locator(".slate-p [data-slate-string]").click();
  await destination.keyboard.press(endOfLine);
  await destination.keyboard.press("Shift+ArrowLeft");
  await pasted.getByRole("toolbar").waitFor();
  assert.equal(
    await destination.evaluate(() => getSelection()?.toString()),
    "t",
  );
  await destination.keyboard.press(`${mod}+c`);
  await ed(destination).click();
  await destination.keyboard.press(endOfLine);
  await destination.keyboard.press(`${mod}+v`);
  const paragraph = destination
    .locator('[contenteditable="true"] .slate-p')
    .first();
  await until(
    async () => (await paragraph.innerText()) === "Paragrapht",
    "selected text pasted into the current paragraph",
  );
  assert.equal(await destination.locator(".slide-wrapper").count(), 3);
  console.log("PASS whole-card clipboard and regular text clipboard");

  const thumbs = destination.locator("[data-slide-thumbnail]");
  const selected = destination.locator(
    '[data-slide-thumbnail][aria-pressed="true"]',
  );
  const headings = () =>
    destination.locator(".slide-wrapper .slate-h1").allTextContents();
  const originals = ["Heading", "Source card", "Heading"];
  await thumbs.nth(1).click();
  await thumbs.first().click({ modifiers: [mod] });
  assert.equal(await selected.count(), 2);
  await destination.keyboard.press(`${mod}+c`);
  await source.bringToFront();
  await ed(source).click();
  await source.keyboard.press(`${mod}+v`);
  await source.locator(".slide-wrapper").nth(2).waitFor();
  assert.deepEqual(
    await source.locator(".slide-wrapper .slate-h1").allTextContents(),
    ["Source card", "Heading", "Source card"],
  );

  await destination.bringToFront();
  await thumbs.first().hover();
  await destination.getByRole("button", { name: "Card 1 actions" }).click();
  await destination.getByRole("menuitem", { name: "Duplicate 2 cards" }).click();
  await thumbs.nth(4).waitFor();
  await destination.getByRole("menu").waitFor({ state: "hidden" });
  assert.deepEqual(await headings(), ["Heading", "Source card", ...originals]);
  assert.equal(await selected.count(), 2);
  await until(
    () => thumbs.nth(2).evaluate((node) => node === document.activeElement),
    "first duplicate has focus",
  );
  await thumbs.last().click({ button: "right" });
  await destination.getByRole("menuitem", { name: "Delete card" }).click();
  const dialog = destination.getByRole("alertdialog");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await dialog.waitFor({ state: "hidden" });
  assert.equal(await thumbs.count(), 5);

  await thumbs.nth(2).click();
  await thumbs.nth(3).click({ modifiers: ["Shift"] });
  assert.equal(await selected.count(), 2);
  await destination.keyboard.press("Backspace");
  await dialog.getByText("Delete these 2 cards?").waitFor();
  await dialog.getByRole("button", { name: "Delete" }).click();
  await dialog.waitFor({ state: "hidden" });
  assert.deepEqual(await headings(), originals);
  assert.equal(
    await thumbs.last().evaluate((node) => node === document.activeElement),
    true,
  );
  await until(
    () => JSON.parse(value("test-10")).slides.length === 3,
    "batch deletion saved",
  );
  await destination.keyboard.press(`${mod}+z`);
  await thumbs.nth(4).waitFor();
  await until(
    () => JSON.parse(value("test-10")).slides.length === 5,
    "batch undo saved",
  );
  await thumbs.nth(3).click();
  await thumbs.first().click({ modifiers: [mod] });
  await destination.keyboard.press(`${mod}+c`);
  await thumbs.last().click();
  await destination.keyboard.press(`${mod}+v`);
  await thumbs.nth(6).waitFor();
  assert.deepEqual((await headings()).slice(-2), ["Heading", "Source card"]);
  await destination.keyboard.press(`${mod}+a`);
  assert.equal(await selected.count(), 7);
  await destination.keyboard.press("Delete");
  await dialog.getByText("A new blank card will remain after deletion.").waitFor();
  await dialog.getByRole("button", { name: "Delete" }).click();
  await until(() => {
    const { slides } = JSON.parse(value("test-10"));
    return slides.length === 1 && slides[0].content[0].children[0].text === "";
  }, "deleting all cards persists a blank slide");
  console.log(
    "PASS sidebar selection, batch clipboard, duplicate, delete and undo",
  );
  // The remaining single card still has a menu even though it cannot move.
  await destination
    .locator("[data-slide-frame]")
    .getByRole("button", { name: "Card menu" })
    .click();
  await destination.getByRole("menuitem", { name: "Duplicate card" }).click();
  await thumbs.nth(1).waitFor();
  await source.close();
  await destination.close();

  const drag = await open(11);
  await drag.setViewportSize({ width: 1400, height: 1100 });
  const slide = (id) => drag.locator(`[data-slide-frame="${id}"]`);
  const grip = (id) =>
    slide(id).getByRole("button", { name: "Card menu" });
  const frames = drag.locator("[data-slide-frame]");
  const order = () =>
    frames.evaluateAll((nodes) => nodes.map((node) => node.dataset.slideFrame));
  const line = drag.locator("[data-slide-drop]");
  const menu = drag.getByRole("menu");
  await grip("a").hover();
  await drag.mouse.down();
  assert.equal(await menu.isVisible(), false);
  await drag.mouse.up();
  await menu.getByRole("menuitem", { name: "Duplicate card" }).waitFor();
  await menu.getByRole("menuitem", { name: "Delete" }).click();
  await drag
    .getByRole("alertdialog")
    .getByRole("button", { name: "Cancel" })
    .click();
  assert.deepEqual(await order(), ["a", "b"]);

  await grip("a").press("Enter");
  await menu.waitFor();
  await drag.keyboard.press("Escape");
  await menu.waitFor({ state: "hidden" });
  // The keyboard sensor attaches its arrow-key listener on the next task.
  await grip("a").press("Space", { delay: 50 });
  await drag.keyboard.press("ArrowDown");
  await slide("b").locator('[data-slide-drop="after"]').waitFor();
  assert.equal(await menu.isVisible(), false);
  await drag.keyboard.press("Escape");
  await line.waitFor({ state: "detached" });

  const moveCard = async (handle, target, fraction) => {
    await handle.hover();
    await drag.mouse.down();
    const box = await target.boundingBox();
    await drag.mouse.move(box.x + box.width / 2, box.y + box.height * fraction, {
      steps: 12,
    });
  };
  await moveCard(grip("a"), slide("b"), 0.8);
  await slide("b").locator('[data-slide-drop="after"]').waitFor();
  assert.deepEqual(await order(), ["a", "b"]);
  await drag.keyboard.press("Escape");
  await line.waitFor({ state: "detached" });
  // Releasing back over the same handle after cancellation must not open it.
  await grip("a").hover();
  await drag.mouse.up();
  assert.equal(await menu.isVisible(), false);
  assert.deepEqual(await order(), ["a", "b"]);

  await moveCard(grip("a"), slide("b"), 0.8);
  await slide("b").locator('[data-slide-drop="after"]').waitFor();
  await drag.mouse.up();
  await line.waitFor({ state: "detached" });
  assert.equal(await menu.isVisible(), false);
  assert.deepEqual(await order(), ["b", "a"]);
  await until(
    () => JSON.parse(value("test-11")).slides[0].id === "b",
    "card reorder saved",
  );
  await drag.reload();
  await grip("b").waitFor();
  assert.deepEqual(await order(), ["b", "a"]);
  const thumbnails = drag.locator("[data-slide-thumbnail]");
  await moveCard(thumbnails.last(), thumbnails.first(), 0.2);
  await drag.locator('[data-slide-sidebar] [data-slide-drop="before"]').waitFor();
  await drag.mouse.up();
  await line.waitFor({ state: "detached" });
  assert.equal(await menu.isVisible(), false);
  assert.deepEqual(await order(), ["a", "b"]);
  await until(
    () => JSON.parse(value("test-11")).slides[0].id === "a",
    "sidebar reorder saved",
  );
  console.log(
    "PASS shared card menu and drag handle, drop markers, cancel, reload and sidebar reorder",
  );
  const dragBlock = async (from, to, targetText) => {
    const block = slide(from)
      .locator("[data-dnd-wrapper]")
      .filter({ hasText: "Move me" });
    await block.hover();
    const target = targetText
      ? slide(to).locator("[data-dnd-wrapper]").filter({ hasText: targetText })
      : slide(to).locator("[data-presentation-editor-region]");
    const bounds = await target.boundingBox();
    await block.locator("button[draggable=true]").dragTo(target, {
      targetPosition: { x: bounds.width / 2, y: bounds.height * 0.75 },
    });
  };
  const checkMove = async (from, to, after) => {
    await until(() => {
      const { slides } = JSON.parse(value("test-11"));
      const source = slides.find((s) => s.id === from).content;
      const target = slides.find((s) => s.id === to).content;
      const moved = target.at(-1);
      return (
        !JSON.stringify(source).includes("Move me") &&
        target.at(-2)?.children[0].text === after &&
        moved.children[0].text === "Move me" &&
        moved.children[0].bold &&
        !moved.paletteDropMutable &&
        new Set(target.map((node) => node.id)).size === target.length
      );
    }, "cross-slide drag saved one formatted block in the correct position");
    await drag.reload();
    await slide(to).getByText("Move me", { exact: true }).waitFor();
    assert.doesNotMatch(await slide(from).innerText(), /Move me/);
  };
  // Same node id on both slides, then different ids on the return trip.
  await dragBlock("a", "b", "Keep me");
  const movedBlock = (id) => slide(id).getByText("Move me", { exact: true });
  await movedBlock("b").waitFor();
  await drag.keyboard.press(`${mod}+z`);
  await movedBlock("a").waitFor();
  await movedBlock("b").waitFor({ state: "detached" });
  await drag.keyboard.press(`${mod}+Shift+z`);
  await movedBlock("b").waitFor();
  await checkMove("a", "b", "Keep me");
  // Return through the blank area below the remaining heading.
  await dragBlock("b", "a");
  await checkMove("b", "a", "Heading");
  await drag.close();
  console.log("PASS cross-slide component drag, save and reload");

  const [a, b] = await Promise.all([open(2), open(2)]);
  await edit(a, "-confirmed");
  await until(() => value("test-2").includes("-confirmed"), "first save");
  await edit(b, "-conflict");
  await b.getByRole("button", { name: "Refresh to load the latest version" }).waitFor();
  assert(!value("test-2").includes("-conflict"));
  await b.getByRole("button", { name: "Refresh to load the latest version" }).click();
  await ed(b).waitFor();
  assert((await ed(b).innerText()).includes("-confirmed"));
  await b.getByText("View previous local changes").click();
  assert((await b.getByLabel("Local draft").inputValue()).includes("-conflict"));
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
  await f.getByRole("button", { name: "Retry", exact: true }).waitFor();
  assert(!value("test-4").includes("-reject"));
  blocked = false;
  await f.getByRole("button", { name: "Retry", exact: true }).click();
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
  await off.getByText("Not saved", { exact: false }).first().waitFor();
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
  await img.getByText("Image not uploaded", { exact: true }).waitFor();
  assert(!value("test-7").includes("blob:"));
  await img.unroute("**/api/slides/images");
  await img.getByRole("button", { name: "Retry", exact: true }).click();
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
  await closed.getByRole("button", { name: "Retry", exact: true }).waitFor();
  await closed.close();
  const reopened = await open(8);
  await reopened.getByText("View previous local changes").click();
  await reopened.getByRole("button", { name: "Restore draft and continue editing" }).click();
  await until(
    () => value("test-8").includes("-closed-tab"),
    "closed tab recovery",
  );
  console.log("PASS closed tab draft recovered");

  const dashboard = await ctx.newPage();
  await dashboard.goto(origin + "/presentation/cli");
  const issue = async () => {
    await dashboard.getByRole("button", { name: "Issue token" }).click();
    const token = await dashboard.getByLabel("幻灯片 CLI token").inputValue();
    return { Authorization: "Bearer " + token };
  };
  const cliUrl = origin + "/api/slides/test-2";
  const limited = await issue();
  assert.equal((await ctx.request.delete(cliUrl)).status(), 401);
  assert.equal(
    (await ctx.request.delete(cliUrl, { headers: limited })).status(),
    403,
  );
  assert.equal(
    (await ctx.request.get(cliUrl, { headers: limited })).status(),
    403,
  );
  await dashboard
    .getByRole("checkbox", {
      name: /allow reading and editing.*managing public viewing links.*moving .* to Trash/,
    })
    .check();
  const headers = await issue();
  assert.equal(
    (await ctx.request.get(cliUrl, { headers: limited })).status(),
    401,
  );
  const cliRead = (url = cliUrl) => ctx.request.get(url, { headers });
  const cliWrite = (data, url = cliUrl) =>
    ctx.request.patch(url, { headers, data });
  const detail = await (await cliRead(cliUrl + "?slide=a")).json();
  assert.equal(detail.dsl, undefined);
  const heading = detail.fields.find((field) => field.block === "h1");
  const editTitle = {
    slideId: "a",
    expected: detail.version,
    requestId: crypto.randomUUID(),
    operation: {
      type: "edit",
      changes: [
        {
          kind: "text",
          slot: heading.slot,
          before: heading.text,
          text: "CLI title",
        },
      ],
    },
  };
  const saved = await cliWrite(editTitle);
  assert.equal(saved.status(), 200);
  const { version: expected } = await saved.json();
  assert.equal((await (await cliWrite(editTitle)).json()).version, expected);
  const summary = await (await cliRead()).json();
  assert.deepEqual(summary.dsl.components.STEPS.attributes.variant, ["arrow", "box"]);
  assert.equal(summary.slides[0].title, "CLI title");
  assert.equal(summary.version, expected);
  const replacePage = {
    slideId: "a",
    expected,
    requestId: crypto.randomUUID(),
    operation: {
      type: "replace",
      xml: '<PRESENTATION><SECTION id="a"><H1>Replacement</H1></SECTION></PRESENTATION>',
    },
  };
  const beforeTrash = value("test-2");
  const revisions = () =>
    query(
      `SELECT count(*) FROM "PresentationRevision" WHERE "documentId"='test-2'`,
    );
  const beforeCount = revisions();
  console.log(
    "PASS CLI scope, revocation, document and page reads, edit and retry",
  );

  const staleSave = () =>
    ctx.request.put(origin + "/api/presentation/test-2/save", {
      data: {
        expected,
        requestId: crypto.randomUUID(),
        patch: { title: "stale" },
      },
    });
  query(`
    UPDATE "BaseDocument" SET "isPublic"=true WHERE id='test-2';
    INSERT INTO "FavoriteDocument" (id,"userId","documentId") VALUES ('fav','test-owner','test-2');
    INSERT INTO "User" (id,email) VALUES ('other','other@example.test');
    INSERT INTO "BaseDocument" (id,title,type,"userId","documentType","updatedAt","trashExpiresAt") VALUES
      ('other-doc','Other trash','PRESENTATION','other','presentation',now(),now()+interval '1 day'),
      ('other-active','Other active','PRESENTATION','other','presentation',now(),NULL),
      ('expired','Expired trash','PRESENTATION','test-owner','presentation',now(),now()-interval '1 minute');
    INSERT INTO "Presentation" (id,content) VALUES ('expired','{"slides":[]}'),('other-active','{"slides":[]}');
  `);
  const otherUrl = origin + "/api/slides/other-active";
  assert.equal((await cliRead(otherUrl)).status(), 404);
  assert.equal((await cliWrite(replacePage, otherUrl)).status(), 403);
  const cliTrash = (url = cliUrl) => ctx.request.delete(url, { headers });
  for (const id of ["other-active", "other-doc", "expired", "missing"]) {
    assert.equal((await cliTrash(origin + "/api/slides/" + id)).status(), 404);
  }
  assert.equal(
    query(`SELECT "trashExpiresAt" IS NULL FROM "BaseDocument" WHERE id='other-active'`),
    "t",
  );
  await dashboard.goto(origin + "/presentation");
  const button = (name) => dashboard.getByRole("button", { name, exact: true });
  const openTest = button("Open Test 2");
  await openTest.hover();
  await openTest
    .locator("..")
    .getByRole("button", { name: "Presentation actions" })
    .click();
  await dashboard.getByRole("menuitem", { name: "Move to trash" }).click();
  await dashboard
    .getByRole("alertdialog")
    .getByRole("button", { name: "Move to trash" })
    .click();
  await dashboard.getByRole("alertdialog").waitFor({ state: "hidden" });
  await openTest.waitFor({ state: "hidden" });
  assert.equal(
    query(
      `SELECT NOT "isPublic" AND "trashExpiresAt" BETWEEN now()+interval '29 days 23 hours' AND now()+interval '30 days 1 minute' FROM "BaseDocument" WHERE id='test-2'`,
    ),
    "t",
  );
  assert.equal((await staleSave()).status(), 403);
  assert.equal((await cliRead()).status(), 404);
  assert.equal((await cliRead(cliUrl + "?slide=a")).status(), 404);
  assert.equal((await cliWrite(editTitle)).status(), 403);
  assert.equal(
    (
      await cliWrite({ ...editTitle, expected, requestId: crypto.randomUUID() })
    ).status(),
    403,
  );
  assert.equal((await cliWrite(replacePage)).status(), 403);
  assert.equal(value("test-2"), beforeTrash);
  assert.equal(revisions(), beforeCount);
  console.log(
    "PASS Trash denies CLI reads, edits, replacement and successful request retries",
  );
  assert.equal(
    (
      await ctx.request.get(origin + "/api/presentation/test-2/thumbnail")
    ).status(),
    404,
  );
  await button("Favorites").click();
  await dashboard.getByText("No presentations yet").waitFor();
  await button("Trash").click();
  await button("Restore Test 2").waitFor();
  assert.equal(
    await dashboard.getByRole("button", { name: /^Restore / }).count(),
    1,
  );
  await button("Restore Test 2").click();
  await dashboard.getByText("Trash is empty").waitFor();
  await button("Favorites").click();
  await openTest.waitFor();
  assert.equal(value("test-2"), beforeTrash);
  assert.equal(
    query(
      `SELECT NOT "isPublic" AND "trashExpiresAt" IS NULL FROM "BaseDocument" WHERE id='test-2'`,
    ),
    "t",
  );
  assert.equal((await staleSave()).status(), 409);
  assert.equal((await cliWrite(replacePage)).status(), 409);
  const restored = await (await cliRead()).json();
  assert.equal(restored.slides[0].title, "CLI title");
  const replacement = {
    ...replacePage,
    expected: restored.version,
    requestId: crypto.randomUUID(),
  };
  assert.equal((await cliWrite(replacement)).status(), 200);
  assert.equal((await (await cliRead()).json()).slides[0].title, "Replacement");
  console.log(
    "PASS trash, access checks, private restore, favorites and stale save protection",
  );

  query(`UPDATE "BaseDocument" SET "isPublic"=true, "presentationShareEnabled"=true WHERE id='test-2'`);
  const trashed = await Promise.all([cliTrash(), cliTrash()]);
  for (const result of trashed) assert.equal(result.status(), 200);
  const [first, second] = await Promise.all(
    trashed.map((result) => result.json()),
  );
  assert.equal(first.presentationId, "test-2");
  assert.deepEqual(first, second);
  assert.equal(
    query(`
      SELECT NOT "isPublic" AND NOT "presentationShareEnabled"
        AND "trashExpiresAt" = '${first.trashExpiresAt}'::timestamp
        AND "trashExpiresAt" BETWEEN now()+interval '29 days 23 hours' AND now()+interval '30 days 1 minute'
      FROM "BaseDocument" WHERE id='test-2'
    `),
    "t",
  );
  assert.equal((await cliRead()).status(), 404);
  await dashboard.reload();
  await button("Trash").click();
  await button("Restore Test 2").click();
  await dashboard.getByText("Trash is empty").waitFor();
  assert.equal((await cliRead()).status(), 200);
  console.log("PASS CLI moves to the dashboard Trash and retries retain the original expiry");

  // Both documents were restorable at list time. Recheck expiry and ownership on click.
  query(
    `UPDATE "BaseDocument" SET "trashExpiresAt"=now()+interval '1 day' WHERE id IN ('test-3','test-4')`,
  );
  await dashboard.reload();
  await button("Trash").click();
  await button("Restore Test 3").waitFor();
  query(`UPDATE "BaseDocument" SET "trashExpiresAt"=now() WHERE id='test-3'`);
  await button("Restore Test 3").click();
  await button("Restore Test 3").waitFor({ state: "hidden" });
  query(`UPDATE "BaseDocument" SET "userId"='other' WHERE id='test-4'`);
  await button("Restore Test 4").click();
  await dashboard.getByText("Trash is empty").waitFor();
  assert.equal(
    query(
      `SELECT count(*) FROM "BaseDocument" WHERE id IN ('test-3','test-4') AND "trashExpiresAt" IS NOT NULL`,
    ),
    "2",
  );
  console.log(
    "PASS stale trash list cannot restore expired or other users' presentations",
  );

  await dashboard.goto(origin + "/presentation");
  await dashboard.getByRole("button", { name: "New blank presentation" }).click();
  const blankEditor = dashboard
    .locator('[data-slide-frame] [contenteditable="true"]')
    .first();
  await blankEditor.waitFor();
  const createdUrl = dashboard.url();
  await dashboard.goto(origin + "/presentation");
  await dashboard.getByRole("button", {
    name: "Open Untitled Presentation",
    exact: true,
  }).click();
  await dashboard.waitForURL(createdUrl);
  await blankEditor.waitFor();
  console.log("PASS signed-in dashboard creates, lists and reopens a blank presentation");

  const ime = await ctx.newCDPSession(dashboard);
  const compose = (text) =>
    ime.send("Input.imeSetComposition", {
      text,
      selectionStart: text.length,
      selectionEnd: text.length,
    });
  const headingHint = blankEditor.getByText("Untitled Card", { exact: true });
  const paragraphHint = blankEditor.getByText("Type Something...", {
    exact: true,
  });
  const actions = blankEditor.getByText("Add more blocks", { exact: true });
  const blankHeading = blankEditor.locator(".slate-h1");
  await placeCaret(blankHeading);
  await headingHint.waitFor();
  await compose("x");
  await headingHint.waitFor({ state: "hidden", timeout: 3000 });
  assert.equal(
    await blankHeading.evaluate((node) =>
      node.contains(getSelection()?.anchorNode),
    ),
    true,
    "the first composing letter must not move the caret into the template menu",
  );
  await compose("xi");
  assert.equal((await blankHeading.innerText()).trim(), "xi");
  await compose("");
  await headingHint.waitFor();

  await compose("x");
  await compose("xin");
  await dashboard.keyboard.insertText("新");
  assert.equal(await blankHeading.innerText(), "新");
  await dashboard.keyboard.press("Backspace");
  await headingHint.waitFor();

  await dashboard.keyboard.press("Enter");
  await actions.waitFor();
  assert.equal(await paragraphHint.isVisible(), false);
  await compose("zhen shi de");
  await actions.waitFor({ state: "hidden", timeout: 3000 });
  assert.equal(await paragraphHint.isVisible(), false);
  assert.match(await blankEditor.innerText(), /zhen shi de/);
  await compose("");
  await actions.waitFor();
  await compose("zhen shi de");
  await dashboard.keyboard.insertText("真是的");
  await blankEditor.getByText("真是的", { exact: true }).waitFor();
  assert.equal(await actions.isVisible(), false);
  for (let i = 0; i < 3; i++) await dashboard.keyboard.press("Backspace");
  await actions.waitFor();
  assert.equal(await paragraphHint.isVisible(), false);

  await dashboard.keyboard.insertText("First paragraph");
  await dashboard.keyboard.press("Enter");
  await actions.waitFor();
  await compose("zhong");
  await dashboard.keyboard.press("Backspace");
  assert.match(await blankEditor.innerText(), /zhon\b/);
  await compose("");
  assert.equal(await blankEditor.locator(".slate-p").count(), 2);
  await ime.detach();
  console.log("PASS IME composition, cancellation and commit on a blank slide");

  await dashboard.keyboard.insertText("　　");
  assert.equal(await actions.isVisible(), false);
  await dashboard.keyboard.press("Backspace");
  assert.equal(await blankEditor.locator(".slate-p").last().textContent(), "　");
  await dashboard.keyboard.press("Backspace");
  await actions.waitFor();
  await dashboard.keyboard.press("Tab");
  await blankEditor.locator(".slate-indent-1").waitFor();
  assert.equal(await actions.isVisible(), false);
  await dashboard.keyboard.press("Shift+Tab");
  await actions.waitFor();
  console.log("PASS spaces and indentation are preserved until removed");

  await dashboard.keyboard.type("/");
  await blankEditor.locator(".slate-slash_input input:focus").waitFor({
    state: "attached",
  });
  assert.equal(await actions.isVisible(), false);
  await dashboard.keyboard.type("date");
  const dateOption = dashboard.getByRole("option", { name: "Date", exact: true });
  await until(
    () =>
      dateOption.evaluate(
        (node) => node.id === document.activeElement?.getAttribute("aria-activedescendant"),
      ),
    "date option selected in the slash menu",
  );
  await dashboard.keyboard.press("Enter");
  const date = blankEditor.locator(".slate-date");
  await date.waitFor();
  assert.equal(await actions.isVisible(), false);
  const dateLine = blankEditor.locator(".slate-p").last();
  await placeCaret(dateLine);
  await dashboard.keyboard.press(endOfLine);
  await dashboard.keyboard.press("Delete");
  assert.equal(await date.count(), 1);
  await dashboard.keyboard.press("Enter");
  await actions.click();
  await dashboard.getByRole("option", { name: "Timeline", exact: true }).click();
  await blankEditor.locator(".slate-timeline").waitFor();
  assert.equal(await date.count(), 1);
  const documentId = dashboard.url().split("/").pop();
  assert.match(documentId, /^[a-zA-Z0-9_-]+$/);
  await until(() => {
    const saved = value(documentId);
    return saved.includes('"date"') && saved.includes('"timeline"');
  }, "inline date and timeline saved together");
  await dashboard.reload();
  await date.waitFor();
  await blankEditor.locator(".slate-timeline").waitFor();
  console.log("PASS inline date survives Delete, timeline insertion and reload");
} finally {
  await browser.close();
}
