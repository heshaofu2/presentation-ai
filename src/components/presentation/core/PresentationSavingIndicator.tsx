"use client";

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
        {status === "saving" && "Saving…"}
        {status === "saved" && "Saved"}
        {(status === "login" || status === "error") && (
          <>
            {status === "login" ? "未保存，请重新登录 " : "未保存 "}
            {status === "login" && (
              <a href="/auth/signin" target="_blank" rel="noreferrer">
                登录
              </a>
            )}
            <button onClick={() => void retrySave(id)}>重试</button>
          </>
        )}
        {draft && status !== "conflict" && (
          <button onClick={() => setReview(true)}>查看上次本地修改</button>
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
            ? "文稿已在其他页面更新，请刷新后继续编辑。"
            : "上次保留的本地修改"}
        </h2>
        {draft && (
          <>
            <p className="my-2 text-sm">可复制下方草稿，刷新后仍可查看。</p>
            <textarea
              readOnly
              aria-label="本地草稿"
              className="my-2 h-48 w-full border p-2"
              value={draft}
            />
          </>
        )}
        {review && canResumeDraft(id) && (
          <button className="mr-3" onClick={() => resumeDraft(id)}>
            恢复草稿并继续编辑
          </button>
        )}
        <button
          className="rounded border px-3 py-1"
          onClick={() =>
            status === "conflict" ? reloadLatest(id) : setReview(false)
          }
        >
          {status === "conflict" ? "刷新获取最新版" : "关闭"}
        </button>
      </dialog>
    </>
  );
}
