"use client";
import { useTranslations } from "next-intl";
import { productName } from "@/config/brand";
import { Button } from "@/components/ui/button";
import { useState, useTransition } from "react";
import { issueToken, revokeToken } from "./actions";

export default function CliAccess() {
  const t = useTranslations("account");
  const [allowEdit, setAllowEdit] = useState(false);
  const [token, setToken] = useState("");
  const [status, setStatus] = useState("");
  const [busy, start] = useTransition();
  function run(issue: boolean) {
    setToken("");
    start(async () => {
      try {
        if (issue) setToken(await issueToken(allowEdit));
        else await revokeToken();
        setStatus(
          issue ? t("copyThisTokenIntoSlidesLogin") : t("tokenRevoked"),
        );
      } catch {
        setStatus(t("couldNotUpdateTheTokenSignInAnd"));
      }
    });
  }
  return (
    <section className="mx-auto max-w-xl space-y-5 p-8">
      <h1 className="text-2xl font-semibold">{productName} {t("cLIAccess")}</h1>
      <p>
        {t("useThisTokenToValidateSlidesAndCreate")}
      </p>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={allowEdit}
          disabled={busy}
          onChange={(event) => {
            setAllowEdit(event.target.checked);
            setToken("");
            setStatus("");
          }}
        />
        {t("alsoAllowReadingAndEditingAllPresentationsI")}
      </label>
      <div className="flex gap-3">
        <Button disabled={busy} onClick={() => run(true)}>
          {t("issueToken")}
        </Button>
        <Button disabled={busy} variant="outline" onClick={() => run(false)}>
          {t("revokeToken")}
        </Button>
      </div>
      <p role="status">{status}</p>
      {token && (
        <input
          aria-label={t("token", { product: productName })}
          className="w-full rounded border p-2 font-mono"
          readOnly
          value={token}
          onFocus={(e) => e.target.select()}
        />
      )}
    </section>
  );
}
