"use client";

import { useTranslations } from "next-intl";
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

export function useAccountMessage() {
  const t = useTranslations("accountErrors");
  return (key: string) => t(t.has(key) ? key : "unavailable");
}

export function SmsFields({
  purpose,
  consent = true,
  currentPhone,
}: {
  purpose: SmsPurpose;
  consent?: boolean;
  currentPhone?: string;
}) {
  const t = useTranslations("account");
  const accountMessage = useAccountMessage();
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
        <span className="text-sm">{t("currentPhone")} {currentPhone}</span>
      ) : (
        <label className="grid gap-1.5 text-sm font-medium">
          {purpose === "login" ? (t("phone")) : t("newPhoneNumber")}
          <span className="flex items-center rounded-md border bg-background focus-within:ring-2 focus-within:ring-ring">
            <span className="border-r px-3 text-muted-foreground">+86</span>
            <input
              className="h-10 min-w-0 flex-1 bg-transparent px-3 outline-none"
              type="tel"
              name="phone"
              autoComplete="tel-national"
              placeholder={t("mainland")}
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
            aria-label={t("imageCode")}
            value={answer}
            autoComplete="off"
            onChange={(event) => setAnswer(event.target.value)}
            maxLength={5}
          />
          <Image
            unoptimized
            height={40}
            src={captcha}
            alt={t("securityCheck")}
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
          aria-label={old ? t("currentPhoneCode") : t("smsCode")}
          placeholder={t("codeHint")}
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
          {busy ? "…" : seconds ? seconds + " s" : t("sendCode")}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {accountMessage(error)}
        </p>
      )}
      {challenge && seconds > 0 && (
        <p role="status" className="text-xs text-muted-foreground">
          {t("codeSent")}
        </p>
      )}
    </div>
  );
}
