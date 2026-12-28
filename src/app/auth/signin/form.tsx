"use client";

import { productName } from "@/config/brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SmsFields, accountMessage } from "@/components/account/SmsFields";
import { policyVersion, returnPath } from "@/lib/account";
import { getProviders, signIn } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { Languages, PanelsTopLeft } from "lucide-react";

export function SignInForm({
  canRegister,
  contact,
}: {
  canRegister: boolean;
  contact?: string;
}) {
  const params = useSearchParams();
  const [providers, setProviders] = useState<Awaited<ReturnType<typeof getProviders>>>();
  const [sms, setSms] = useState(false);
  const [en, setEn] = useState(false);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState(params.has("error") ? "login" : "");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void getProviders().then((p) => {
      setSms(Boolean(p?.sms));
      setEn(params.get("lang") === "en");
      setProviders(p);
    });
  }, [params]);

  const destination = returnPath(params.get("callbackUrl"));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sms && !consent) return setError("policy");
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const result = await signIn(sms ? "sms" : "credentials", {
        ...Object.fromEntries(form),
        locale: en ? "en" : "zh-CN",
        policy: consent ? policyVersion : "",
        redirect: false,
        redirectTo: destination,
      });
      if (result?.ok && !result.error && result.url) {
        window.location.assign(destination);
        return;
      }
      setError(result?.code === "rate_limited" ? "limited" : "login");
    } catch {
      setError("unavailable");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main
      lang={en ? "en" : "zh-CN"}
      className="flex min-h-dvh items-center justify-center bg-muted/40 px-4 py-10"
    >
      <section className="w-full max-w-[416px] rounded-2xl border bg-card p-6 text-card-foreground shadow-sm sm:p-8">
        <div className="mb-8 flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold">
            <PanelsTopLeft size={22} /> {productName}
          </div>
          <Button variant="ghost" size="sm" onClick={() => setEn(!en)}>
            <Languages size={16} />
            {en ? "中文" : "English"}
          </Button>
        </div>
        <h1 className="mb-2 text-2xl font-semibold tracking-tight">
          {en ? "Sign in to" : "登录"} {productName}
        </h1>
        <p className="mb-6 text-sm text-muted-foreground">
          {sms
            ? canRegister
              ? en
                ? "New numbers create an account after verification."
                : "未注册的手机号验证通过后将自动创建账号。"
              : en
                ? "Use a linked phone number. Registration is closed."
                : "请使用已绑定的手机号登录，暂未开放新注册。"
            : en
              ? "Use your existing email account."
              : "使用已有邮箱账号登录。"}
        </p>
        {providers === undefined ? (
          <p role="status">…</p>
        ) : (
          <>
            {(sms || providers?.credentials) && (
              <form className="grid gap-4" onSubmit={submit}>
                {sms ? (
                  <>
                    <SmsFields purpose="login" en={en} consent={consent} />
                    <label className="flex items-start gap-2 text-sm leading-5 text-muted-foreground">
                      <input
                        className="mt-1"
                        type="checkbox"
                        required
                        checked={consent}
                        onChange={(e) => setConsent(e.target.checked)}
                      />
                      <span>
                        {en ? "I agree to the " : "我已阅读并同意"}
                        <a
                          className="text-foreground underline"
                          href={"/auth/policy?lang=" + (en ? "en" : "zh")}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {en ? "Terms" : "《用户协议》"}
                        </a>
                        {en ? " and " : "和"}
                        <a
                          className="text-foreground underline"
                          href={"/auth/policy?lang=" + (en ? "en" : "zh") + "#privacy"}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {en ? "Privacy Policy" : "《隐私政策》"}
                        </a>
                      </span>
                    </label>
                  </>
                ) : (
                  <>
                    <label className="grid gap-1.5 text-sm">
                      {en ? "Email" : "邮箱"}
                      <Input type="email" name="email" autoComplete="username" required />
                    </label>
                    <label className="grid gap-1.5 text-sm">
                      {en ? "Password" : "密码"}
                      <Input
                        type="password"
                        name="password"
                        autoComplete="current-password"
                        required
                      />
                    </label>
                  </>
                )}
                {error && (
                  <p className="text-sm text-destructive" role="alert">
                    {error === "login"
                      ? sms
                        ? en
                          ? "Check your code. Administrators must use email."
                          : "请检查验证码或账号状态。管理员请用邮箱登录。"
                        : en
                          ? "Check your email and password."
                          : "请检查邮箱和密码。"
                      : accountMessage(error, en)}
                  </p>
                )}
                <Button className="h-10" disabled={busy} type="submit">
                  {busy ? "…" : en ? "Sign in" : "登录"}
                </Button>
              </form>
            )}
            {providers?.sms && providers.credentials && (
              <Button
                variant="link"
                className="mt-3 w-full"
                disabled={busy}
                onClick={() => {
                  setSms(!sms);
                  setError("");
                }}
              >
                {sms
                  ? en
                    ? "Use email and password"
                    : "使用邮箱和密码登录"
                  : en
                    ? "Use phone number"
                    : "使用手机号登录"}
              </Button>
            )}
            {providers?.google && (
              <Button
                variant="outline"
                className="mt-2 w-full"
                onClick={() => signIn("google", { redirectTo: destination })}
              >
                Google
              </Button>
            )}
            {contact && sms && (
              <p className="mt-4 text-xs text-muted-foreground">
                {en ? "Lost access to your phone? Contact " : "原手机号无法使用？请联系 "}
                {contact}
              </p>
            )}
            {!providers?.sms && !providers?.credentials && !providers?.google && (
              <p role="alert">{accountMessage("unavailable", en)}</p>
            )}
          </>
        )}
      </section>
    </main>
  );
}
