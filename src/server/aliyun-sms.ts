import Client, {
  CheckSmsVerifyCodeRequest,
  SendSmsVerifyCodeRequest,
} from "@alicloud/dypnsapi20170525";
import { $OpenApiUtil } from "@alicloud/openapi-core";
import { type SmsPurpose } from "@/lib/account";

export function smsEnabled() {
  return Boolean(
    process.env.PRESENTATION_SMS_LOGIN === "1" &&
      process.env.ALIYUN_SMS_ACCESS_KEY_ID &&
      process.env.ALIYUN_SMS_ACCESS_KEY_SECRET &&
      process.env.ALIYUN_SMS_SIGN &&
      process.env.ALIYUN_SMS_TEMPLATE &&
      (process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET),
  );
}

function client() {
  if (!smsEnabled()) throw new Error("SMS unavailable");
  return new Client(
    new $OpenApiUtil.Config({
      accessKeyId: process.env.ALIYUN_SMS_ACCESS_KEY_ID,
      accessKeySecret: process.env.ALIYUN_SMS_ACCESS_KEY_SECRET,
      endpoint: "dypnsapi.aliyuncs.com",
      connectTimeout: 3000,
      readTimeout: 7000,
    }),
  );
}

function target(phone: string, purpose: SmsPurpose) {
  return { schemeName: "slides-" + purpose, phoneNumber: phone.slice(3), countryCode: "86" };
}

export async function sendCode(phone: string, purpose: SmsPurpose) {
  const { body } = await client().sendSmsVerifyCode(
    new SendSmsVerifyCodeRequest({
      ...target(phone, purpose),
      signName: process.env.ALIYUN_SMS_SIGN,
      templateCode: process.env.ALIYUN_SMS_TEMPLATE,
      templateParam: JSON.stringify({ code: "##code##", min: "5" }),
      codeLength: 6,
      codeType: 1,
      validTime: 300,
      interval: 60,
      duplicatePolicy: 1,
      returnVerifyCode: false,
      autoRetry: 0,
    }),
  );
  return body?.success === true && body.code === "OK";
}

export async function checkCode(phone: string, purpose: SmsPurpose, code: string) {
  const { body } = await client().checkSmsVerifyCode(
    new CheckSmsVerifyCodeRequest({
      ...target(phone, purpose),
      verifyCode: code,
    }),
  );
  return body?.success === true && body.code === "OK" && body.model?.verifyResult === "PASS";
}
