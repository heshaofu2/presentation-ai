// Loaded only by run-accounts.sh in the disposable local app process.
const assert = require("node:assert/strict");
assert.match(
  process.env.DATABASE_URL ?? "",
  /^postgresql:\/\/test:test@127\.0\.0\.1:\d+\/test$/,
);
assert.equal(process.env.ALIYUN_SMS_ACCESS_KEY_ID, "test-only");
const {
  default: Client,
  SendSmsVerifyCodeResponse,
  CheckSmsVerifyCodeResponse,
} = require("@alicloud/dypnsapi20170525");
const sent = new Set();
const target = (req) => req.schemeName + req.phoneNumber;
Client.prototype.sendSmsVerifyCode = async (req) => {
  assert.equal(req.codeLength, 6);
  assert.equal(req.validTime, 300);
  assert.equal(req.countryCode, "86");
  assert.equal(req.returnVerifyCode, false);
  assert.equal(req.duplicatePolicy, 1);
  assert.equal(JSON.parse(req.templateParam).code, "##code##");
  if (req.phoneNumber.endsWith("9999")) throw new Error("Provider failed");
  sent.add(target(req));
  return new SendSmsVerifyCodeResponse({ body: { success: true, code: "OK" } });
};
Client.prototype.checkSmsVerifyCode = async (req) => {
  const valid = sent.has(target(req)) && req.verifyCode === "482617";
  return new CheckSmsVerifyCodeResponse({
    body: { success: true, code: "OK", model: { verifyResult: valid ? "PASS" : "UNKNOWN" } },
  });
};
