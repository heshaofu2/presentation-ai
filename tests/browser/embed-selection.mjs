import assert from "node:assert/strict";

export async function checkEmbedSelection(page, saved, until) {
  const slide = page.locator('[data-slide-frame="a"]');
  const root = slide.locator("[data-root-image]").first();
  const block = slide.locator(".slate-media_embed");
  const remove = page.getByRole("button", { name: "Delete Embed" });
  const undo = () => page.keyboard.press("ControlOrMeta+z");
  const redo = () => page.keyboard.press("ControlOrMeta+Shift+z");
  const detached = (locator) => locator.waitFor({ state: "detached" });
  const clickInside = async (container) => {
    const button = container.frameLocator("iframe").getByRole("button");
    const before = Number(await button.innerText());
    await button.click();
    assert.equal(Number(await button.innerText()), before + 1);
  };

  const generic = slide.locator('[data-block-id="generic"]');
  await generic.click();
  await remove.waitFor();
  await page.keyboard.press("Delete");
  await detached(generic);

  const input = block.locator('input[type="url"]');
  await input.fill("https://vimeo.com/12345");
  await input.press("Enter");
  await block.locator("iframe").waitFor();
  assert.equal(await block.getAttribute("data-block-id"), "video");

  const paragraph = slide.getByText("Before", { exact: true });
  await root.locator('[aria-label="resize-bottom"]').click({ button: "right" });
  await page.getByRole("menuitem", { name: "Remove layout" }).click();
  await detached(root);
  await undo();
  await root.waitFor();
  await redo();
  await detached(root);
  await undo();
  await root.waitFor();

  await root.click();
  await remove.waitFor();
  await page.keyboard.press("Delete");
  await detached(root);
  await undo();
  await root.waitFor();

  await block.click();
  await remove.waitFor();
  await page.keyboard.press("Backspace");
  await detached(block);
  await undo();
  await block.waitFor();
  await redo();
  await detached(block);
  await undo();
  await block.waitFor();

  for (const embed of [root, block]) {
    await embed.dblclick();
    await clickInside(embed);
    await paragraph.click();
  }
  await page.getByRole("button", { name: /^Present(?: Present)?$/ }).click();
  await detached(slide.locator('[contenteditable="true"]'));
  await paragraph.click();
  await clickInside(root);
  await clickInside(block);
  await paragraph.click();
  await page.keyboard.press("Escape");
  await slide.locator('[contenteditable="true"]').first().waitFor();

  await root.click();
  await remove.click();
  await detached(root);
  await block.click();
  await remove.click();
  await detached(block);
  await until(() => {
    const current = saved();
    return !current.rootImage && current.content.length === 2;
  }, "both embed deletions saved");
  await page.reload();
  await slide.getByText("After", { exact: true }).waitFor();
  assert.deepEqual(await slide.locator(".slate-p").allTextContents(), [
    "Before",
    "After",
  ]);
  assert.equal(await slide.locator("iframe").count(), 0);
}
