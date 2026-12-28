"use client";
import { productName } from "@/config/brand";
import { Button } from "@/components/ui/button";
import { useState, useTransition } from "react";
import { issueToken, revokeToken } from "./actions";

export default function CliAccess() {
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
          issue ? "Copy this token into slides login." : "Token revoked.",
        );
      } catch {
        setStatus("Could not update the token. Sign in and try again.");
      }
    });
  }
  return (
    <section className="mx-auto max-w-xl space-y-5 p-8">
      <h1 className="text-2xl font-semibold">{productName} CLI access</h1>
      <p>
        Use this token to validate slides and create private presentations in
        your account. Issuing a token replaces your previous one.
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
        Also allow reading and editing all presentations I own
      </label>
      <div className="flex gap-3">
        <Button disabled={busy} onClick={() => run(true)}>
          Issue token
        </Button>
        <Button disabled={busy} variant="outline" onClick={() => run(false)}>
          Revoke token
        </Button>
      </div>
      <p role="status">{status}</p>
      {token && (
        <input
          aria-label={`${productName} CLI token`}
          className="w-full rounded border p-2 font-mono"
          readOnly
          value={token}
          onFocus={(e) => e.target.select()}
        />
      )}
    </section>
  );
}
