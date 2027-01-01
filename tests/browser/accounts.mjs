import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright-core";
import pg from "pg";
import { createJiti } from "jiti";

const origin = process.env.NEXTAUTH_URL;
assert.match(origin, /^http:\/\/localhost:\d+$/);
assert.match(process.env.ACCOUNT_TEST_DB, /^slides-account-test-/);
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const one = async (sql, params) => (await db.query(sql, params)).rows[0];
const manage = (action, id) =>
  execFileSync(process.execPath, ["scripts/account.mjs", action, id], { encoding: "utf8" });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const context = await browser.newContext({ baseURL: origin, locale: "zh-CN" });
context.setDefaultTimeout(12000);
const page = await context.newPage();
page.on("pageerror", (error) => console.error("Browser:", error.message.slice(0, 150)));
const api = context.request;
const policy = "2026-12-15";
const phone = "13900000001";
const code = "482617";
const post = async (path, data, client = api) => {
  const res = await client.post("/api/account/" + path, {
    data,
    headers: { "x-slides-account": "1" },
  });
  assert(
    res.headers()["content-type"]?.includes("application/json"),
    path + " " + res.status(),
  );
  return res.json();
};
const send = (phone, purpose = "login", client = api) =>
  post("sms", { phone, purpose, policy }, client);
const session = async (client = api) => (await client.get("/api/auth/session")).json();
async function verify(phone, challenge, digits = code, client = api) {
  const { csrfToken } = await (await client.get("/api/auth/csrf")).json();
  const result = await client.post("/api/auth/callback/sms", {
    form: {
      csrfToken,
      phone,
      challenge,
      code: digits,
      policy,
      callbackUrl: origin + "/presentation",
    },
    headers: { "X-Auth-Return-Redirect": "1" },
  });
  return !new URL((await result.json()).url).searchParams.has("error");
}
async function logout() {
  await page.goto(origin + "/presentation");
  await page.getByRole("button", { name: "个人账号" }).click();
  await page.getByText("退出登录", { exact: true }).click();
  await page.waitForURL("**/auth/signin*");
  assert.equal(await session(), null);
}
const expireWindow = () =>
  db.query(`UPDATE "SmsChallenge" SET "createdAt"=now()-interval '25 hours'`);

try {
  if (process.argv[2] === "closed") {
    assert.equal((await send("13900000066")).error, "closed");
    await expireWindow();
    const challenge = await send(phone);
    assert.equal(await verify(phone, challenge.id), true);
    assert.equal((await session()).user.maskedPhone, "+86139****0001");
    console.log("PASS registration off still allows existing verified phones");

    // Verify both providers in separate sessions of the same selected administrator.
    const adminClient = (await browser.newContext({ baseURL: origin })).request;
    const adminPhone = "13900000010";
    const adminChallenge = await send(adminPhone, "login", adminClient);
    assert.ok(adminChallenge.id, adminChallenge.error);
    assert.equal(await verify(adminPhone, adminChallenge.id, "000000", adminClient), false);
    assert.equal(await verify(adminPhone, adminChallenge.id, code, adminClient), true);
    const adminSession = (await session(adminClient)).user;
    assert.equal(adminSession.id, "admin");
    assert.equal(adminSession.isAdmin, true);

    const passwordContext = await browser.newContext({ baseURL: origin, locale: "zh-CN" });
    const passwordPage = await passwordContext.newPage();
    await passwordPage.goto("/auth/signin");
    await passwordPage.getByText("使用邮箱和密码登录").click();
    await passwordPage.getByLabel("邮箱", { exact: true }).fill("admin@example.test");
    await passwordPage.getByLabel("密码", { exact: true }).fill("local-only-test-password");
    await passwordPage.getByRole("button", { name: "登录", exact: true }).click();
    await passwordPage.waitForURL(origin + "/presentation");
    assert.equal((await session(passwordContext.request)).user.id, adminSession.id);
    assert.equal((await session(passwordContext.request)).user.isAdmin, true);

    const otherPhone = "13900000011";
    await db.query(
      `INSERT INTO "User" (id, phone, "phoneVerifiedAt", "hasAccess", role, "updatedAt")
         VALUES ('other-admin', $1, now(), true, 'ADMIN', now())`,
      ["+86" + otherPhone],
    );
    const otherClient = (await browser.newContext({ baseURL: origin })).request;
    const otherChallenge = await send(otherPhone, "login", otherClient);
    assert.ok(otherChallenge.id, otherChallenge.error);
    assert.equal(await verify(otherPhone, otherChallenge.id, code, otherClient), false);
    assert.equal(await session(otherClient), null);

    await db.query(`UPDATE "User" SET "phoneVerifiedAt"=NULL WHERE id='admin'`);
    assert.equal(await session(adminClient), null);
    assert.equal((await session(passwordContext.request)).user.id, adminSession.id);
    console.log("PASS selected administrator SMS and password, other admin denied, verification loss revokes SMS");
  } else {
    assert.equal(
      (await one(`SELECT "aiEnabled" FROM "User" WHERE id='legacy'`)).aiEnabled,
      true,
    );
    assert.equal((await send("+15550000000")).error, "phone");
    assert.equal((await post("sms", { phone, purpose: "login" })).error, "policy");
    assert.equal((await send("13900009999")).error, "unavailable");
    await page.goto(origin + "/auth/signin?callbackUrl=/presentation/cli");
    assert.equal(await page.title(), "幻灯片");
    for (const path of ["/icon.svg", "/favicon.ico"]) {
      const href = await page.locator(`link[rel="icon"][href^="${path}"]`).getAttribute("href");
      const icon = await api.get(href, { maxRedirects: 0 });
      assert.equal(icon.status(), 200);
      assert.match(icon.headers()["content-type"], /^image\//);
    }
    await page.locator('img[src="/icon.svg"]').waitFor();
    await page.getByRole("heading", { name: "登录 幻灯片" }).waitFor();
    await page.getByRole("button", { name: "English" }).click();
    await page.getByText("Sign in to 幻灯片").waitFor();
    await page.reload();
    await page.getByText("Sign in to 幻灯片").waitFor();
    await page.getByRole("button", { name: "中文" }).click();
    await page.getByRole("heading", { name: "登录 幻灯片" }).waitFor();
    if (process.env.ACCOUNT_PREVIEW) {
      await page.setViewportSize({ width: 390, height: 780 });
      await page.screenshot({ path: process.env.ACCOUNT_PREVIEW + "/signin.png" });
      await page.setViewportSize({ width: 1200, height: 800 });
    }
    await page.locator('[name="phone"]').fill(phone);
    await page.getByRole("checkbox").check();
    const waitSend = page.waitForResponse((res) => res.url().endsWith("/api/account/sms"));
    await page.getByRole("button", { name: "获取验证码" }).click();
    const challenge = await (await waitSend).json();
    assert.ok(challenge.id, challenge.error);
    assert.equal((await send(phone)).error, "limited");
    assert.equal((await one('SELECT count(*) FROM "User"')).count, "2");
    await page.getByLabel("短信验证码").fill(code);
    await page.getByRole("button", { name: "登录", exact: true }).click();
    await page.waitForURL(origin + "/presentation/cli");
    const first = (await session()).user;
    assert.equal(first.aiEnabled, false);
    assert.equal(first.maskedPhone, "+86139****0001");
    assert.equal(first.isAdmin, false);
    const user = await one('SELECT * FROM "User" WHERE id=$1', [first.id]);
    assert.equal(user.phone, "+86" + phone);
    assert.equal(user.password, null);
    assert.equal(user.consentVersion, policy);
    assert(user.consentAt && user.phoneVerifiedAt);
    execFileSync(process.execPath, ["scripts/release-db.mjs", "migrate"]);
    assert.equal((await session()).user.aiEnabled, false);
    const other = await browser.newContext({ baseURL: origin, locale: "zh-CN" });
    assert.equal(await verify(phone, challenge.id, code, other.request), false);
    console.log("PASS SMS sign-up, consent, redirect, migration replay, code replay denied");

    const load = createJiti(import.meta.url, {
      alias: {
        "@/prisma/client": process.cwd() + "/prisma/local/generated/client.ts",
        "@": process.cwd() + "/src",
      },
    });
    const { readableTheme } = await load.import("@/server/share/authorization");
    const { db: prisma } = await load.import("@/server/db");
    try {
      await prisma.presentationTheme.createMany({
        data: [
          { id: "own", name: "Mine", themeData: {}, userId: first.id },
          { id: "hidden", name: "Hidden", themeData: {}, userId: "legacy" },
          { id: "system", name: "System", themeData: {}, userId: "admin", isAdmin: true },
          { id: "public", name: "Public", themeData: {}, userId: "legacy", isPublic: true },
        ],
      });
      const visible = async (id) =>
        (
          await prisma.presentationTheme.findMany({
            where: readableTheme(id),
            select: { id: true },
            orderBy: { id: "asc" },
          })
        ).map((t) => t.id);
      assert.deepEqual(await visible(first.id), ["own", "public", "system"]);
      assert.deepEqual(await visible(), ["public", "system"]);
      assert.deepEqual(await visible("legacy"), ["hidden", "public", "system"]);
    } finally {
      await prisma.$disconnect();
    }
    console.log("PASS private, public and system theme visibility");
    for (const path of [
      "ai/command",
      "copilot/runs",
      "agent/presentation/search",
      ...[
        "generate",
        "generate-slide",
        "generate-image-slides",
        "edit-diagram",
        "outline",
        "prompt-to-diagram",
        "text-to-diagram",
      ].map((v) => "presentation/" + v),
    ]) {
      assert.equal((await api.post("/api/" + path, { data: {} })).status(), 403);
    }
    assert.equal((await api.get("/api/presentation/local-models")).status(), 403);
    assert.equal(
      (
        await api.put("/api/presentation/original/save", {
          data: {
            expected: new Date().toISOString(),
            requestId: crypto.randomUUID(),
            patch: { title: "Denied" },
          },
        })
      ).status(),
      403,
    );
    await page.getByRole("button", { name: "生成密钥" }).click();
    const token = await page.getByLabel("幻灯片 CLI 密钥").inputValue();
    const xml = "<PRESENTATION><SECTION><H1>Private</H1></SECTION></PRESENTATION>";
    const headers = { Authorization: "Bearer " + token, "Idempotency-Key": "own-test" };
    const validate = async () =>
      (await api.post("/api/slides/validate", { headers, data: { xml } })).status();
    const validation = await api.post("/api/slides/validate", { headers, data: { xml } });
    assert.equal(validation.status(), 200);
    const { dsl } = await validation.json();
    assert.deepEqual(dsl.components.STEPS.attributes.variant, ["arrow", "box"]);
    const invalid = await api.post("/api/slides/validate", {
      headers, data: { xml: "<PRESENTATION><SECTION><STEPS variant='bad'/></SECTION></PRESENTATION>" },
    });
    assert.equal(invalid.status(), 422);
    assert.deepEqual((await invalid.json()).dsl.components.STEPS, dsl.components.STEPS);
    const created = await api.post("/api/slides", {
      headers,
      data: { xml, title: "Imported" },
    });
    assert.equal(created.status(), 201);
    const { presentationId } = await created.json();
    assert.equal(
      (await one('SELECT "userId" FROM "BaseDocument" WHERE id=$1', [presentationId])).userId,
      first.id,
    );
    await db.query(`UPDATE "BaseDocument" SET "trashExpiresAt"=now()+interval '1 day' WHERE id=$1`, [presentationId]);
    const replay = await api.post("/api/slides", { headers, data: { xml, title: "Imported" } });
    assert.equal(replay.status(), 409);
    assert.equal((await replay.json()).code, "IN_TRASH");
    await db.query('UPDATE "BaseDocument" SET "trashExpiresAt"=NULL WHERE id=$1', [presentationId]);
    manage("ai-on", first.id);
    assert.equal((await session()).user.aiEnabled, true);
    assert.equal(
      (
        await api.post("/api/copilot/runs/unknown/cancel", {
          data: {},
        })
      ).status(),
      404,
    );
    // Inspect the actual outline request without calling an AI provider.
    await page.route("**/api/presentation/outline", (route) =>
      route.fulfill({ status: 200, body: "" }),
    );
    await page.goto(origin + "/presentation");
    const language = page.getByRole("button", { name: "中文", exact: true });
    await language.click();
    assert.equal(await page.getByRole("menuitemradio").count(), 12);
    await page.getByRole("menuitemradio", { name: "英语", exact: true }).click();
    await page.getByLabel("文稿主题或内容").fill("Language test");
    const outline = page.waitForRequest("**/api/presentation/outline");
    await page.getByRole("button", { name: "生成大纲" }).click();
    assert.equal((await outline).postDataJSON().messages[0].metadata.language, "en-US");
    await page.goto(origin + "/presentation");
    await language.waitFor();
    assert.equal(await page.locator("html").getAttribute("lang"), "zh-CN");
    console.log("PASS 12 output languages, one-off override and reset on new presentation");
    manage("ai-off", first.id);
    assert.equal((await session()).user.aiEnabled, false);
    // Keep an unacknowledged edit in this browser across two different accounts.
    await page.goto(origin + "/presentation/" + presentationId);
    const title = page.locator("#presentation-title-input");
    await page.waitForFunction(
      () => document.querySelector("#presentation-title-input")?.value === "Imported",
    );
    await page.locator("header").getByRole("img", { name: "幻灯片" }).waitFor();
    const save = "**/api/presentation/*/save";
    await page.route(save, (route) => route.abort());
    await title.fill("PRIVATE DRAFT");
    await page.getByRole("button", { name: "重试", exact: true }).waitFor();
    assert(
      await page.evaluate((id) => !!localStorage.getItem("presentation-state:" + id), first.id),
    );
    await page.goto(origin + "/presentation");
    await page.unroute(save);
    await page.getByRole("heading", { name: "让信息呈现更简单" }).waitFor();
    await page.locator("header").getByText("幻灯片", { exact: true }).waitFor();
    if (process.env.ACCOUNT_PREVIEW) {
      await page.getByRole("button", { name: "打开 Imported" }).waitFor();
      await page.screenshot({ path: process.env.ACCOUNT_PREVIEW + "/dashboard.png" });
    }
    await page.getByRole("button", { name: "新建空白文稿" }).click();
    await page.waitForURL((url) => /^\/presentation\/[^/]+$/.test(url.pathname));
    await page.locator('[contenteditable="true"]').first().waitFor();
    assert.equal(
      (
        await one('SELECT "userId" FROM "BaseDocument" WHERE id=$1', [
          new URL(page.url()).pathname.split("/").pop(),
        ])
      ).userId,
      first.id,
    );
    await logout();
    assert.equal(await validate(), 200);
    console.log("PASS AI gating, chat ownership, private import, sign-out preserves token");
    await page.getByText("使用邮箱和密码登录").click();
    await page.getByLabel("邮箱", { exact: true }).fill("test@example.test");
    await page.getByLabel("密码", { exact: true }).fill("local-only-test-password");
    await page.getByRole("button", { name: "登录", exact: true }).click();
    await page.waitForURL(origin + "/presentation");
    assert.equal((await session()).user.id, "legacy");
    await page.getByRole("heading", { name: "让信息呈现更简单" }).waitFor();
    await page.locator("header").getByText("幻灯片", { exact: true }).waitFor();
    if (process.env.ACCOUNT_PREVIEW) {
      await page.getByRole("button", { name: "打开 Legacy" }).waitFor();
      await page.screenshot({ path: process.env.ACCOUNT_PREVIEW + "/dashboard-ai.png" });
    }
    await page.getByRole("button", { name: "个人账号" }).click();
    await page.getByText("账号设置", { exact: true }).click();
    assert.equal((await page.locator("body").innerText()).includes("PRIVATE DRAFT"), false);
    assert.equal(
      await page.evaluate(() =>
        (localStorage.getItem("presentation-state:legacy") || "").includes("PRIVATE DRAFT"),
      ),
      false,
    );
    await page.getByRole("button", { name: "English" }).click();
    await page.getByRole("heading", { name: "Account settings" }).waitFor();
    await page.reload();
    assert.equal(await page.locator("html").getAttribute("lang"), "en");
    await page.getByRole("button", { name: "中文" }).click();
    await page.getByRole("button", { name: "绑定手机号" }).click();
    if (process.env.ACCOUNT_PREVIEW)
      await page.screenshot({ path: process.env.ACCOUNT_PREVIEW + "/account.png" });
    assert.equal((await send(phone, "bind")).error, "occupied");
    const bound = "13900000002";
    await page.locator('[name="phone"]').fill(bound);
    await page.getByRole("button", { name: "获取验证码" }).click();
    await page.getByText(/验证码已发送/).waitFor();
    await page.getByLabel("原账号密码").fill("incorrect");
    await page.getByLabel("短信验证码").fill(code);
    await page.getByRole("button", { name: "确认绑定" }).click();
    await page.getByText("原账号密码错误").waitFor();
    await page.getByLabel("原账号密码").fill("local-only-test-password");
    await page.getByLabel("短信验证码").fill(code);
    await page.getByRole("button", { name: "确认绑定" }).click();
    await page.getByRole("button", { name: "换绑手机号" }).waitFor();
    assert.equal((await session()).user.id, "legacy");
    assert.equal(
      (await one(`SELECT "userId" FROM "BaseDocument" WHERE id='original'`)).userId,
      "legacy",
    );
    await expireWindow();
    const old = await send("", "old");
    const next = await send("13900000003", "new");
    assert.ok(old.id && next.id);
    assert.equal(
      (
        await post("phone", {
          phone: "13900000003",
          oldChallenge: next.id,
          oldCode: code,
          challenge: old.id,
          code,
        })
      ).error,
      "oldCode",
    );
    await db.query(`UPDATE "User" SET "slideImportTokenHash"='old-token' WHERE id='legacy'`);
    assert.equal(
      (
        await post("phone", {
          phone: "13900000003",
          oldChallenge: old.id,
          oldCode: code,
          challenge: next.id,
          code,
        })
      ).changed,
      true,
    );
    assert.equal(await session(), null);
    assert.equal(
      (await one(`SELECT "slideImportTokenHash" FROM "User" WHERE id='legacy'`))
        .slideImportTokenHash,
      null,
    );
    console.log(
      "PASS email login, verified binding, occupied phone, purpose separation, number change",
    );
    await expireWindow();
    const testPhone = "13900000004";
    const attempts = await Promise.all([send(testPhone), send(testPhone)]);
    const issued = attempts.find((v) => v.id);
    assert.equal(attempts.filter((v) => v.id).length, 1);
    for (let i = 0; i < 5; i++)
      assert.equal(await verify(testPhone, issued.id, "000000"), false);
    assert.equal(await verify(testPhone, issued.id), false);
    const expired = await send("13900000005");
    await db.query(
      `UPDATE "SmsChallenge" SET "createdAt"=now()-interval '6 minutes' WHERE id=$1`,
      [expired.id],
    );
    assert.equal(await verify("13900000005", expired.id), false);
    assert.equal((await one('SELECT count(*) FROM "User"')).count, "3");
    await expireWindow();
    const login = await send(phone);
    assert.equal(await verify(phone, login.id), true);
    assert.equal((await session()).user.id, first.id);
    await page.goto(origin + "/presentation/" + presentationId);
    await page.waitForFunction(
      () => document.querySelector("#presentation-title-input")?.value === "PRIVATE DRAFT",
    );
    await page.waitForTimeout(800);
    assert.equal(
      (await one('SELECT title FROM "BaseDocument" WHERE id=$1', [presentationId])).title,
      "PRIVATE DRAFT",
    );
    console.log("PASS switch accounts in one browser and recover original unsaved draft");
    manage("disable", first.id);
    assert.equal(await session(), null);
    assert.equal(await validate(), 401);
    manage("enable", first.id);
    assert.equal(await session(), null);
    assert.equal(await validate(), 401);
    console.log(
      "PASS concurrent sends, five wrong codes, timeout, session and token revocation",
    );

    await expireWindow();
    const captchaPhone = "13900000008";
    const oldChallenge = await send(captchaPhone);
    await db.query(`UPDATE "SmsChallenge" SET "createdAt"=now()-interval '2 minutes'`);
    const resend = await send(captchaPhone);
    assert.notEqual(oldChallenge.id, resend.id);
    assert.equal(await verify(captchaPhone, oldChallenge.id), false);
    await db.query(`UPDATE "SmsChallenge" SET "createdAt"=now()-interval '2 minutes'`);
    const captcha = await send(captchaPhone);
    assert.equal(captcha.error, "captcha");
    assert.match(captcha.captcha, /^data:image\/svg\+xml;base64,/);
    assert.equal(
      (await post("sms", { purpose: "login", phone: captchaPhone, policy, captcha: "bad" }))
        .error,
      "captcha",
    );
    const concurrent = await Promise.all(
      [api, other.request].map((client) => verify(captchaPhone, resend.id, code, client)),
    );
    assert.equal(concurrent.filter(Boolean).length, 1);
    const winner = concurrent[0] ? api : other.request;
    const closeId = (await session(winner)).user.id;
    assert.equal((await post("closure", { requestClosure: true }, winner)).ok, true);
    assert(manage("pending", "").includes(closeId));
    manage("reject-closure", closeId);
    assert(!manage("pending", "").includes(closeId));
    await post("closure", { requestClosure: true }, winner);
    manage("approve-closure", closeId);
    assert.equal(await session(winner), null);
    assert.equal((await one('SELECT phone FROM "User" WHERE id=$1', [closeId])).phone, null);
    console.log(
      "PASS resend invalidation, image challenge, single consumption, closure workflow",
    );

    await expireWindow();
    await db.query(
      `UPDATE "User" SET phone='+8613900000010', "phoneVerifiedAt"=now() WHERE id='admin'`,
    );
    const admin = await send("13900000010");
    assert.equal(await verify("13900000010", admin.id), false);
    const attempt = await send(testPhone);
    const fillBudget = async (num, sameIP, samePhone, age) =>
      db.query(
        `
      INSERT INTO "SmsChallenge"(id,"ipKey","phoneKey",scope,state,"createdAt")
      SELECT gen_random_uuid(), CASE WHEN $2 THEN c."ipKey" ELSE 'other' END,
             CASE WHEN $3 THEN c."phoneKey" ELSE 'other' END, 'login:new','used', now()-$4::interval
      FROM "SmsChallenge" c,generate_series(1,$1::integer) WHERE c.id=$5`,
        [num, sameIP, samePhone, age, attempt.id],
      );
    await db.query(`UPDATE "SmsChallenge" SET "createdAt"=now()-interval '2 minutes'`);
    await fillBudget(4, false, true, "3 minutes");
    assert.equal((await send(testPhone)).error, "limited");
    await db.query(`UPDATE "SmsChallenge" SET "createdAt"=now()-interval '2 hours'`);
    await fillBudget(5, false, true, "3 hours");
    assert.equal((await send(testPhone)).error, "limited");
    await fillBudget(30, true, false, "2 minutes");
    assert.equal((await send("13900000022")).error, "limited");
    await db.query(`UPDATE "SmsChallenge" SET "createdAt"=now()-interval '2 hours'`);
    await fillBudget(160, false, false, "2 hours");
    assert.equal((await send("13900000022")).error, "limited");
    console.log("PASS no SMS admin access, hourly/daily phone, IP and site limits");
  }
} finally {
  await browser.close();
  await db.end();
}
