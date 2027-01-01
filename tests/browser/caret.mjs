import assert from "node:assert/strict";

export async function checkCaret(open, query, endOfLine, until) {
  const paragraph = (text) => ({ type: "p", children: [{ text }] });
  const content = [
    { type: "h1", children: [{ text: "Heading" }] },
    paragraph("Body"),
    {
      type: "boxes",
      boxType: "top-circle",
      columnSize: "lg",
      children: ["Left", "Right"].map((text) => ({
        type: "box-item",
        children: [paragraph(text)],
      })),
    },
  ];
  const slides = [{ id: "a", content }];
  query(`INSERT INTO "BaseDocument" (id,title,type,"userId","updatedAt","documentType")
    VALUES ('test-caret','Caret','PRESENTATION','test-owner',now(),'presentation');
    INSERT INTO "Presentation" (id,content,outline)
    VALUES ('test-caret','${JSON.stringify({ slides })}','{}')`);
  const page = await open("caret");
  const frame = page.locator('[data-slide-frame="a"]');
  // Do not wait for selectionchange between moving to the line end and editing.
  for (const [text, next] of [
    ["Body", "新段落"],
    ["Right", "新一行"],
  ]) {
    await frame.getByText(text, { exact: true }).click();
    await page.keyboard.press(endOfLine);
    await page.keyboard.press("Enter");
    await page.keyboard.insertText(next);
  }
  await frame.getByText("Left", { exact: true }).click();
  await page.keyboard.press(endOfLine);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.insertText("甲");
  await page.keyboard.insertText("乙");
  const checkText = async () => {
    assert.equal(await frame.locator(".slate-h1").innerText(), "Heading");
    assert.deepEqual(await frame.locator(".slate-p").allTextContents(), [
      "Body",
      "新段落",
      "Lef甲乙t",
      "Right",
      "新一行",
    ]);
  };
  await checkText();
  await until(
    () =>
      query(
        `SELECT content FROM "Presentation" WHERE id='test-caret'`,
      ).includes("Lef甲乙t"),
    "caret edits saved",
  );
  await page.reload();
  await frame.locator(".slate-p").first().waitFor();
  await checkText();
  await page.close();
}
