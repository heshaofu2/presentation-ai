"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  canResumeDraft,
  resumeDraft,
  recoveredDraft,
  reloadLatest,
  retrySave,
  subscribeDrafts,
} from "@/lib/presentation/save-client";
import { usePresentationState } from "@/states/presentation-state";

export function PresentationSavingIndicator() {
  const t = useTranslations("editor");
  const status = usePresentationState((s) => s.savingStatus);
  const id = usePresentationState((s) => s.currentPresentationId);
  const dialog = useRef<HTMLDialogElement>(null);
  const [review, setReview] = useState(false);
  const showDialog = status === "conflict" || review;
  useEffect(() => {
    if (showDialog && !dialog.current?.open) dialog.current?.showModal();
    if (!showDialog && dialog.current?.open) dialog.current.close();
  }, [showDialog]);
  const draft = useSyncExternalStore(
    subscribeDrafts,
    () => (id ? recoveredDraft(id) : ""),
    () => "",
  );
  if (!id) return null;
  return (
    <>
      <span role="status" className="text-xs text-muted-foreground">
        {status === "saving" && t("saving")}
        {status === "saved" && t("saved")}
        {(status === "login" || status === "error") && (
          <>
            {status === "login" ? t("notSavedSignInAgain") : t("notSaved")}
            {status === "login" && (
              <a href="/auth/signin" target="_blank" rel="noreferrer">
                {t("signIn")}
              </a>
            )}
            <button onClick={() => void retrySave(id)}>{t("retry")}</button>
          </>
        )}
        {draft && status !== "conflict" && (
          <button onClick={() => setReview(true)}>{t("viewPreviousLocalChanges")}</button>
        )}
      </span>
      <dialog
        ref={dialog}
        onCancel={(event) => {
          if (status === "conflict") event.preventDefault();
          else setReview(false);
        }}
        className="m-auto w-full max-w-lg rounded-lg bg-background p-5 text-foreground shadow-lg backdrop:bg-black/45"
      >
        <h2 className="font-semibold">
          {status === "conflict"
            ? t("thisPresentationWasUpdatedElsewhereRefreshToContinue")
            : t("previousLocalChanges")}
        </h2>
        {draft && (
          <>
            <p className="my-2 text-sm">{t("copyTheDraftBelowItWillRemainAvailable")}</p>
            <textarea
              readOnly
              aria-label={t("localDraft")}
              className="my-2 h-48 w-full border p-2"
              value={draft}
            />
          </>
        )}
        {review && canResumeDraft(id) && (
          <button className="mr-3" onClick={() => resumeDraft(id)}>
            {t("restoreDraftAndContinueEditing")}
          </button>
        )}
        <button
          className="rounded border px-3 py-1"
          onClick={() =>
            status === "conflict" ? reloadLatest(id) : setReview(false)
          }
        >
          {status === "conflict" ? t("refreshToLoadTheLatestVersion") : t("close")}
        </button>
      </dialog>
    </>
  );
}
