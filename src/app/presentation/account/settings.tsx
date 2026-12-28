"use client";

import { useTranslations } from "next-intl";
import { LanguageSwitch } from "@/i18n/language-switch";
import { useState, type FormEvent } from "react";
import { signOut, useSession } from "next-auth/react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SmsFields, accountPost, useAccountMessage } from "@/components/account/SmsFields";

export function AccountSettings({
  phone,
  admin,
  email,
  pending,
  enabled,
  contact,
}: {
  phone: string | null;
  admin: boolean;
  email?: string | null;
  pending: boolean;
  enabled: boolean;
  contact?: string;
}) {
  const t = useTranslations("account");
  const accountMessage = useAccountMessage();
  const common = useTranslations("common");
  const [requested, setRequested] = useState(pending);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState("");
  const { update } = useSession();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const result = await accountPost(
      "phone",
      Object.fromEntries(new FormData(event.currentTarget)),
    );
    if (result.error) {
      setMessage(accountMessage(result.error));
      setBusy(false);
    } else if (result.changed) {
      await signOut({ redirectTo: "/auth/signin" });
    } else {
      await update();
      window.location.reload();
    }
  }

  async function toggleClosure() {
    if (
      !requested &&
      !window.confirm(t("requestAccountClosureAfterReviewYourAccountWill"))
    )
      return;
    setBusy(true);
    const result = await accountPost("closure", { requestClosure: !requested });
    setMessage(
      result.error
        ? accountMessage(result.error)
        : requested
          ? t("requestWithdrawn")
          : t("requestSubmittedForReview"),
    );
    if (!result.error) setRequested(!requested);
    setBusy(false);
  }

  return (
    <main className="mx-auto grid max-w-lg gap-6 px-5 py-10">
      <h1 className="text-2xl font-semibold">{t("accountSettings")}</h1>
      <div className="flex items-center justify-between">
        <span>{common("language")}</span>
        <LanguageSwitch />
      </div>
      <section className="grid gap-4 rounded-xl border p-5">
        {email && <p className="break-all text-sm">{t("email")} · {email}</p>}
        <div className="flex items-center justify-between gap-2 text-sm">
          <span>{t("phone")} · {phone || t("notLinked")}</span>
          {enabled && (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => {
                setEditing(!editing);
                setMessage("");
              }}
            >
              {editing ? t("cancel") : phone ? t("changePhoneNumber") : t("linkPhoneNumber")}
            </Button>
          )}
        </div>
        {admin && <p className="text-sm text-muted-foreground">{t("administratorsMustSignInWithEmailAndPassword")}</p>}
        {editing && (
          <form className="grid gap-4 border-t pt-4" onSubmit={submit}>
            {(!phone || admin) && (
              <label className="grid gap-2 text-sm">
                {t("currentPassword")}
                <Input
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  required
                />
              </label>
            )}
            {phone && <SmsFields purpose="old" currentPhone={phone} />}
            <SmsFields purpose={phone ? "new" : "bind"} />
            <p className="text-sm text-muted-foreground">
              {phone
                ? t("changingYourNumberSignsYouOutOnAll")
                : t("useAnUnregisteredNumberYouWillKeepAccess")}
            </p>
            <Button type="submit" disabled={busy}>
              {phone ? t("changeNumberAndSignOut") : t("confirm")}
            </Button>
          </form>
        )}
        <p className="text-sm text-muted-foreground">
          {common("support", { contact: contact || common("admin") })}
        </p>
      </section>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
      <div className="flex flex-wrap gap-4 text-sm underline">
        <Link href="/presentation/cli">{t("skillImportToken")}</Link>
        <Link href="/auth/policy">{t("termsAndPrivacyPolicy")}</Link>
      </div>
      <div className="flex items-center justify-between border-t pt-4">
        <Button
          variant="ghost"
          className="text-destructive"
          disabled={busy}
          onClick={toggleClosure}
        >
          {requested ? t("withdrawClosureRequest") : t("requestAccountClosure")}
        </Button>
        <Button variant="outline" onClick={() => signOut({ redirectTo: "/auth/signin" })}>
          {t("signOut2")}
        </Button>
      </div>
    </main>
  );
}
