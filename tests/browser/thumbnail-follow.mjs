import assert from "node:assert/strict";

export async function checkThumbnailFollow(page) {
  const sidebar = page.locator("[data-slide-sidebar]");
  const canvas = page.locator(".presentation-slides");
  const current = sidebar.locator(
    '[data-slide-thumbnail][aria-current="true"]',
  );
  const paragraph = page.locator('[data-slide-frame="s1"] .slate-p').first();
  const scrollTop = (locator) => locator.evaluate((el) => el.scrollTop);
  const at = (n) => sidebar.locator(`[data-slide-thumbnail="s${n}"]`);
  const waitForPosition = (min, max) =>
    page.waitForFunction(
      ([min, max]) => {
        const list = document.querySelector("[data-slide-sidebar]");
        const button = list.querySelector(
          '[data-slide-thumbnail][aria-current="true"]',
        );
        if (!button) return false;
        const rect = button.getBoundingClientRect();
        const center =
          (rect.top + rect.height / 2 - list.getBoundingClientRect().top) /
          list.clientHeight;
        return min <= center && center <= max;
      },
      [min, max],
      { timeout: 3000 },
    );
  const wheelTo = async (n) => {
    const delta = await page
      .locator(`[data-slide-frame="s${n}"]`)
      .evaluate((node) => {
        const viewport = node
          .closest(".presentation-slides")
          .getBoundingClientRect();
        const rect = node.getBoundingClientRect();
        return rect.top + rect.height / 2 - viewport.top - viewport.height / 3;
      });
    await canvas.hover();
    await page.mouse.wheel(0, Math.round(delta));
    await sidebar
      .locator(`[data-slide-thumbnail="s${n}"][aria-current="true"]`)
      .waitFor({ timeout: 3000 });
  };

  await paragraph.click();
  await sidebar.hover();
  await page.mouse.wheel(0, 3000);
  await page.waitForFunction(
    () => document.querySelector("[data-slide-sidebar]").scrollTop > 500,
  );
  await page.waitForTimeout(350);
  assert.ok(
    (await scrollTop(sidebar)) > 500,
    "manual sidebar browsing stays put",
  );
  const before = await scrollTop(canvas);
  await paragraph.click();
  await waitForPosition(0, 0.2);
  assert.equal(await scrollTop(canvas), before);
  assert.equal(await current.getAttribute("data-slide-thumbnail"), "s1");
  assert.ok(
    await paragraph.evaluate((el) => el.contains(getSelection().anchorNode)),
  );

  await wheelTo(11);
  await wheelTo(17);
  await waitForPosition(0.49, 0.51);
  assert.ok(
    await paragraph.evaluate((el) => el.contains(getSelection().anchorNode)),
    "scrolling preserves the caret",
  );
  const centered = await scrollTop(sidebar);
  await wheelTo(18);
  await page.waitForTimeout(350);
  assert.equal(
    await scrollTop(sidebar),
    centered,
    "no movement within the safe zone",
  );
  await wheelTo(20);
  await waitForPosition(0.64, 0.66);
  await page.waitForTimeout(200);
  const after = await scrollTop(sidebar);
  await at(16).click();
  await page.waitForTimeout(700);
  assert.equal(await current.getAttribute("data-slide-thumbnail"), "s16");
  assert.equal(
    await scrollTop(sidebar),
    after,
    "thumbnail navigation does not move the list",
  );
  await at(16).press("ControlOrMeta+d");
  await sidebar.locator("[data-slide-thumbnail]").nth(26).waitFor();
  await waitForPosition(0.2, 0.8);
  assert.ok(await current.evaluate((el) => document.activeElement === el));
  console.log(
    "PASS thumbnail follow, manual browsing, navigation and duplication",
  );
}
