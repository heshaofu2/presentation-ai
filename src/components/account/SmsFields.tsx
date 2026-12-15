"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { normalizePhone, policyVersion, type SmsPurpose } from "@/lib/account";

export async function accountPost(path: "sms" | "phone" | "closure", body: object) {
  try {
    const response = await fetch("/api/account/" + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Slides-Account": "1" },
      body: JSON.stringify(body),
    });
    return (await response.json()) as {
      id?: string;
      error?: string;
      captcha?: string;
      changed?: boolean;
    };
  } catch {
    return { error: "unavailable" };
  }
}

const errors: Record<string, [string, string]> = {
  phone: ["请输入有效的中国内地手机号", "Enter a valid mainland China mobile number."],
  limited: ["发送或验证过于频繁，请稍后再试", "Too many requests. Try again later."],
  occupied: [
    "手机号已被占用，不能绑定或自动合并账号",
    "This number is already linked to an account.",
  ],
  captcha: [
    "请填写图形验证码后重新获取短信",
    "Enter the characters below and request a new code.",
  ],
  unauthorized: ["登录已失效，请重新登录", "Sign in again to continue."],
  password: ["原账号密码错误", "Incorrect account password."],
  oldCode: ["原手机号验证码无效或已过期", "The current phone code is invalid or expired."],
  code: [
    "验证码无效或已过期，请重新获取",
    "This code is invalid or expired. Request a new one.",
  ],
  policy: ["请先阅读并同意用户协议和隐私政策", "Accept the terms and privacy policy first."],
  closed: [
    "暂未开放新用户注册，请使用已绑定的账号",
    "Registration is closed. Use an existing account.",
  ],
  unavailable: ["服务暂时不可用，请稍后再试", "Service unavailable. Try again later."],
};

export function accountMessage(key: string, en = false) {
  return (errors[key] ?? errors.unavailable!)[en ? 1 : 0];
}

export function SmsFields({
  purpose,
  en = false,
  consent = true,
  currentPhone,
}: {
  purpose: SmsPurpose;
  en?: boolean;
  consent?: boolean;
  currentPhone?: string;
}) {
  const old = purpose === "old";
  const [phone, setPhone] = useState("");
  const [challenge, setChallenge] = useState("");
  const [captcha, setCaptcha] = useState<string>();
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!seconds) return;
    const timeout = setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => clearTimeout(timeout);
  }, [seconds]);

  async function send() {
    if (!old && !normalizePhone(phone)) return setError("phone");
    if (!consent) return setError("policy");
    setBusy(true);
    setError("");
    const result = await accountPost("sms", {
      purpose,
      phone,
      captcha: answer,
      policy: policyVersion,
    });
    setBusy(false);
    setCaptcha(result.captcha);
    setAnswer("");
    if (!result.id) return setError(result.error || "unavailable");
    setChallenge(result.id);
    setSeconds(60);
  }

  return (
    <div className="grid gap-3">
      {old ? (
        <span className="text-sm">原手机号 · {currentPhone}</span>
      ) : (
        <label className="grid gap-1.5 text-sm font-medium">
          {purpose === "login" ? (en ? "Phone number" : "手机号") : "新手机号"}
          <span className="flex items-center rounded-md border bg-background focus-within:ring-2 focus-within:ring-ring">
            <span className="border-r px-3 text-muted-foreground">+86</span>
            <input
              className="h-10 min-w-0 flex-1 bg-transparent px-3 outline-none"
              type="tel"
              name="phone"
              autoComplete="tel-national"
              placeholder={en ? "Mainland China" : "中国内地手机号"}
              required
              maxLength={14}
              readOnly={busy}
              value={phone}
              onChange={(event) => {
                setPhone(event.target.value);
                setError("");
                setChallenge("");
                setSeconds(0);
                setCaptcha(undefined);
              }}
            />
          </span>
        </label>
      )}
      {captcha && (
        <div className="flex items-center gap-2">
          <Input
            aria-label={en ? "Image code" : "图形验证码"}
            value={answer}
            autoComplete="off"
            onChange={(event) => setAnswer(event.target.value)}
            maxLength={5}
          />
          <Image
            unoptimized
            height={40}
            src={captcha}
            alt={en ? "Security check" : "图形校验"}
            width={120}
            className="rounded bg-white"
          />
        </div>
      )}
      <div className="flex items-center gap-2">
        <input type="hidden" name={old ? "oldChallenge" : "challenge"} value={challenge} />
        <Input
          key={challenge}
          className="h-10 min-w-0"
          aria-label={old ? "原手机号验证码" : en ? "SMS code" : "短信验证码"}
          placeholder={en ? "6-digit code" : "6 位短信验证码"}
          name={old ? "oldCode" : "code"}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
        />
        <Button
          type="button"
          variant="outline"
          className="h-10 shrink-0"
          onClick={send}
          disabled={busy || seconds > 0}
        >
          {busy ? "…" : seconds ? seconds + " s" : en ? "Send code" : "获取验证码"}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {accountMessage(error, en)}
        </p>
      )}
      {challenge && seconds > 0 && (
        <p role="status" className="text-xs text-muted-foreground">
          {en ? "Code sent. Valid for 5 minutes." : "验证码已发送，5 分钟内有效。"}
        </p>
      )}
    </div>
  );
}
