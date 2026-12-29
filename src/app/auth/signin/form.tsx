"use client";

import { useTranslations } from "next-intl";
import { LanguageSwitch } from "@/i18n/language-switch";
import ProductLogo from "@/components/globals/product-logo";
import { productName } from "@/config/brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SmsFields, useAccountMessage } from "@/components/account/SmsFields";
import { policyVersion, returnPath } from "@/lib/account";
import { getProviders, signIn } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";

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
  const t = useTranslations("account");
  const accountMessage = useAccountMessage();
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState(params.has("error") ? "login" : "");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void getProviders().then((p) => {
      setSms(Boolean(p?.sms));
      setProviders(p);
    });
  }, []);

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
      className="flex min-h-dvh items-center justify-center bg-muted/40 px-4 py-10"
    >
      <section className="w-full max-w-[416px] rounded-2xl border bg-card p-6 text-card-foreground shadow-sm sm:p-8">
        <div className="mb-8 flex items-center justify-between">
          <ProductLogo />
          <LanguageSwitch />
        </div>
        <h1 className="mb-2 text-2xl font-semibold tracking-tight">
          {t("signInTo")} {productName}
        </h1>
        <p className="mb-6 text-sm text-muted-foreground">
          {sms
            ? canRegister
              ? t("signup")
              : t("openAccountsOnly")
            : t("emailAccount")}
        </p>
        {providers === undefined ? (
          <p role="status">…</p>
        ) : (
          <>
            {(sms || providers?.credentials) && (
              <form className="grid gap-4" onSubmit={submit}>
                {sms ? (
                  <>
                    <SmsFields purpose="login" consent={consent} />
                    <label className="flex items-start gap-2 text-sm leading-5 text-muted-foreground">
                      <input
                        className="mt-1"
                        type="checkbox"
                        required
                        checked={consent}
                        onChange={(e) => setConsent(e.target.checked)}
                      />
                      <span>
                        {t("agree")}
                        <a
                          className="text-foreground underline"
                          href="/auth/policy"
                          target="_blank"
                          rel="noreferrer"
                        >
                          {t("terms")}
                        </a>
                        {t("and")}
                        <a
                          className="text-foreground underline"
                          href="/auth/policy#privacy"
                          target="_blank"
                          rel="noreferrer"
                        >
                          {t("privacy")}
                        </a>
                      </span>
                    </label>
                  </>
                ) : (
                  <>
                    <label className="grid gap-1.5 text-sm">
                      {t("email")}
                      <Input type="email" name="email" autoComplete="username" required />
                    </label>
                    <label className="grid gap-1.5 text-sm">
                      {t("password")}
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
                        ? t("checkCode")
                        : t("checkCredentials")
                      : accountMessage(error)}
                  </p>
                )}
                <Button className="h-10" disabled={busy} type="submit">
                  {busy ? "…" : t("signIn")}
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
                  ? t("emailLogin")
                  : t("phoneLogin")}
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
                {t("contact")}
                {contact}
              </p>
            )}
            {!providers?.sms && !providers?.credentials && !providers?.google && (
              <p role="alert">{accountMessage("unavailable")}</p>
            )}
          </>
        )}
      </section>
    </main>
  );
}
