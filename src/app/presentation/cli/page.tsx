"use client";
import { Button } from "@/components/ui/button";
import { useState, useTransition } from "react";
import { issueToken, revokeToken } from "./actions";

export default function CliAccess() {
  const [token, setToken] = useState("");
  const [status, setStatus] = useState("");
  const [busy, start] = useTransition();
  function run(issue: boolean) {
    setToken("");
    start(async () => {
      try {
        if (issue) setToken(await issueToken());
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
      <h1 className="text-2xl font-semibold">Slides CLI access</h1>
      <p>
        Use this token to validate slides and create private presentations in
        your account. Issuing a token replaces your previous one.
      </p>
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
          aria-label="Slides CLI token"
          className="w-full rounded border p-2 font-mono"
          readOnly
          value={token}
          onFocus={(e) => e.target.select()}
        />
      )}
    </section>
  );
}
