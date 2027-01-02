"use client";

import { ArrowUp, Loader2, Sparkles, X } from "lucide-react";
import { useSession } from "next-auth/react";
import { useTranslations } from "next-intl";
import { useEditorRef } from "platejs/react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { CardEditError } from "@/lib/presentation/card-copilot";
import { type ChatMessage } from "@/lib/presentation/copilot-contract";
import { project, type Draft } from "@/lib/presentation/copilot-draft";
import {
  emptySelection,
  workingGroups,
  type ReviewSelection,
} from "@/lib/presentation/copilot-review";
import {
  usePresentationState,
  type RightPanelType,
} from "@/states/presentation-state";
import { SlideThumbnail } from "../sidebar/SlideThumbnail";
import { readCardSelection } from "./card-selection";
import { buildReview, ChangeReview, ReviewWarning } from "./ChangeReview";
import { DraftPage } from "./DraftPage";

import {
  acceptSavedVersion,
  confirmedVersion,
} from "@/lib/presentation/save-client";
import { changeRun, runCopilot, type CopilotRun } from "./copilot-runs";

const getState = usePresentationState.getState;

export function PresentationAgentPanel() {
  // The panel container stays mounted during its exit animation.
  const id = usePresentationState((s) =>
    s.activeRightPanel === "agent" ? s.currentPresentationId : null,
  );
  return id ? <AgentSession key={id} presentationId={id} /> : null;
}
function AgentSession({ presentationId }: { presentationId: string }) {
  const t = useTranslations("editor");
  const aiEnabled = useSession().data?.user.aiEnabled;
  const request = usePresentationState((s) => s.cardEditRequest);
  const currentId = usePresentationState((s) => s.currentSlideId);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [mode, setMode] = useState(request?.mode ?? "slide");
  const [focus, setFocus] = useState(request?.slideId ?? currentId);
  const [decisions, setDecisions] = useState<ReviewSelection>(emptySelection);
  const [appliedRunId, setAppliedRunId] = useState<string>();
  const [confirmApply, setConfirmApply] = useState(false);
  const destination = useRef<RightPanelType>(null);
  const [previewId, setPreviewId] = useState<string>();
  const [copilotRun, setCopilotRun] = useState<CopilotRun>();
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState<CopilotRun["progress"]>();
  const loadedSkills = progress?.skills ?? [];
  const [warning, setWarning] = useState("");
  const running = useRef<AbortController | null>(null);
  const deckMode = mode === "deck";
  const review = useMemo(
    () => (draft && deckMode ? buildReview(draft, decisions) : null),
    [draft, deckMode, decisions],
  );
  const pending = useMemo(
    () =>
      review ? review.result : draft ? project(draft.base, draft.groups) : null,
    [review, draft],
  );
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const ending = useRef(false);
  const reviewing = !!review;
  useLayoutEffect(() => {
    if (!reviewing) return;
    usePresentationState.setState({
      onReviewExit: (panel) => {
        if (saving) return;
        destination.current = panel;
        setConfirm(true);
      },
    });
    return () => {
      usePresentationState.setState({ onReviewExit: null });
    };
  }, [reviewing, saving]);
  const target = draft ? focus : (request?.slideId ?? currentId ?? focus);
  const page = usePresentationState(
    (s) => s.slides.findIndex((slide) => slide.id === target) + 1,
  );
  const count = usePresentationState((s) => s.slides.length);
  const editor = useEditorRef(
    (mode === "deck" ? currentId : target) ?? undefined,
  );
  const busy = !!(request?.prompt || request?.resume) && !!aiEnabled;
  const canApply =
    !busy && !saving && !!pending && (!review || review.accepted.size > 0);
  const lastTarget = useRef(target);
  const selection = useRef(request?.selection);
  const [scope, setScope] = useState(request?.selection);
  const first = scope?.cells?.[0];
  useEffect(() => {
    if (lastTarget.current !== target) {
      lastTarget.current = target;
      selection.current = null;
      setScope(null);
    }
  }, [target]);

  useEffect(() => {
    if (
      !request ||
      !aiEnabled ||
      !presentationId ||
      presentationId !== getState().currentPresentationId
    )
      return;
    if (
      draft &&
      ((mode === "slide" && request.slideId !== focus) ||
        (request.mode ?? "slide") !== mode)
    ) {
      getState().setCardEditRequest(null);
      setConfirm(true);
      return;
    }
    setMode(request.mode ?? "slide");
    setFocus(request.slideId);
    if (!draft) setPreviewId(undefined);
    if (!request.prompt && !request.resume) {
      selection.current = null;
      setScope(null);
      getState().setCardEditRequest(null);
      return;
    }
    const controller = new AbortController();
    running.current = controller;
    setProgress(undefined);
    setWarning("");
    const { signal } = controller;
    const active = () =>
      !signal.aborted &&
      !ending.current &&
      getState().cardEditRequest?.id === request.id &&
      getState().currentPresentationId === presentationId;
    setError("");
    selection.current = request.selection;
    setScope(request.selection);
    // A mount can be cancelled before the first effect finishes (Strict Mode).
    void Promise.resolve()
      .then(async () => {
        if (!active()) return;
        const started = performance.now();
        const run = await runCopilot(
          presentationId,
          request,
          history,
          draft ? copilotRun : undefined,
          decisions,
          appliedRunId,
          signal,
          (p) => {
            if (!active()) return;
            setProgress(p);
          },
        );
        if (!active()) return;
        if (run.status === "failed") {
          const reason = run.progress?.stopReason;
          let message = t("piFailed");
          if (reason === "token_limit" || reason === "turn_limit") {
            message = t(
              reason === "token_limit" ? "piTokenLimit" : "piTurnLimit",
              {
                count: run.progress?.turn ?? 0,
              },
            );
          } else if (reason === "no_progress") {
            message = run.progress?.errorCode
              ? t("piInvalidLayout")
              : t("piStalled");
          }
          setError(
            request.resume
              ? t("piPreviousFailure", { message })
              : t("piRequestFailure", {
                  message,
                  seconds: ((performance.now() - started) / 1000).toFixed(1),
                }),
          );
          setInput(run.prompt);
          getState().setCardEditRequest(null);
          void changeRun(run.id, "discard").catch(() => undefined);
          return;
        }
        if (copilotRun?.status === "answered")
          void changeRun(copilotRun.id, "discard").catch(() => undefined);
        setMode(run.mode);
        setCopilotRun(run);
        setHistory([
          ...(request.resume
            ? []
            : [
                ...history,
                { role: "user" as const, content: run.prompt, page: run.page },
              ]),
          {
            role: "assistant",
            content: run.answer || t("copilotPreviewReady"),
            page: run.page,
          },
        ]);
        selection.current = run.selection;
        setScope(run.selection);
        if (run.groups.length) {
          const { base, groups } = run;
          project(base, groups);
          setDraft({ base, groups });
          const next = run.selectionState ?? emptySelection;
          setDecisions(next);
          setShowOriginal(false);
          if (run.mode === "deck") {
            const { ordered, rows } = buildReview({ base, groups }, next);
            const sameFocus =
              draft &&
              (ordered.some((i) => i.id === previewId) ||
                rows.some((r) => "page:" + r.page.id === previewId));
            setPreviewId(sameFocus ? previewId : ordered[0]?.id);
          } else setPreviewId(run.slideId);
        } else {
          setDraft(null);
          setDecisions(emptySelection);
        }
        getState().setCardEditRequest(null);
      })
      .catch((reason: unknown) => {
        if (!active()) return;
        getState().setCardEditRequest(null);
        setError(
          reason instanceof CardEditError
            ? t(reason.key)
            : reason instanceof Error && reason.message === "copilotBusy"
              ? t("piBusy")
              : t("aIEditingFailedTryAgain"),
        );
        setInput(request.prompt);
      });
    return () => {
      controller.abort();
      if (
        getState().activeRightPanel !== "agent" &&
        getState().cardEditRequest?.id === request.id
      )
        getState().setCardEditRequest(null);
    };
  }, [request, aiEnabled, presentationId]);

  useEffect(() => {
    if (!busy) composer.current?.focus();
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [busy]);

  function finish() {
    ending.current = true;
    getState().setCardEditRequest(null);
    usePresentationState.setState({
      onReviewExit: null,
      activeRightPanel: destination.current,
    });
  }
  function endReview(close: boolean) {
    if (close || !deckMode) return finish();
    setDraft(null);
    setDecisions(emptySelection);
    setCopilotRun(undefined);
    setPreviewId(undefined);
    setProgress(undefined);
    setInput("");
    setError("");
    setWarning("");
  }
  async function keep() {
    if (busy || !review || !copilotRun) return finish();
    setSaving(true);
    try {
      await changeRun(copilotRun.id, "keep", decisions);
      finish();
    } catch {
      setError(t("copilotApplyFailed"));
    } finally {
      setConfirm(false);
      setSaving(false);
    }
  }
  async function discard(close = true) {
    if (saving) return;
    try {
      if (copilotRun) {
        setSaving(true);
        await changeRun(copilotRun.id, "discard");
      }
      endReview(close);
    } catch {
      setError(t("copilotApplyFailed"));
    } finally {
      setSaving(false);
      setConfirm(false);
    }
  }
  async function apply(close = false) {
    if (!draft || !canApply || ending.current) return;
    if (
      !close &&
      !confirmApply &&
      review &&
      (review.pending.length || review.partial.length)
    ) {
      setConfirmApply(true);
      return;
    }
    setConfirm(false);
    setConfirmApply(false);
    try {
      const state = getState();
      if (!aiEnabled || state.currentPresentationId !== presentationId)
        throw new Error(t("copilotUnavailable"));
      if (state.isReadOnly || state.isGeneratingPresentation)
        throw new Error("Unavailable");
      if (!copilotRun || !pending) return;
      setSaving(true);
      const version = await confirmedVersion(presentationId);
      if (!version) throw new CardEditError("copilotStale");
      const saved = await changeRun(
        copilotRun.id,
        "apply",
        mode === "deck"
          ? {
              baseVersion: version,
              acceptedItemIds: decisions.acceptedItemIds,
              reviewRevision: decisions.reviewRevision,
            }
          : undefined,
      );
      const latest = getState();
      if (latest.currentPresentationId !== presentationId) return;
      if (!acceptSavedVersion(presentationId, version, saved.version))
        throw new CardEditError("copilotStale");
      const result = saved.deck ?? pending;
      latest.applyDeck(
        {
          slides: result.slides,
          theme: saved.deck ? result.theme : latest.theme,
          customThemeData: saved.deck
            ? result.customThemeData
            : latest.customThemeData,
          currentSlideId:
            review && previewId?.startsWith("page:")
              ? previewId.slice(5)
              : latest.currentSlideId,
        },
        "saved",
      );
      setAppliedRunId(copilotRun.id);
      if (review && !close) {
        const id = getState().currentSlideId;
        if (id)
          requestAnimationFrame(() => {
            document
              .querySelector<HTMLElement>(
                `[data-slide-frame="${CSS.escape(id)}"]`,
              )
              ?.scrollIntoView({ block: "center" });
          });
      }
      endReview(close);
    } catch (reason) {
      setError(
        reason instanceof CardEditError
          ? t(reason.key)
          : t("copilotApplyFailed"),
      );
    } finally {
      setSaving(false);
    }
  }
  function send() {
    if (!input.trim() || busy || !target) return;
    if (saving) return;
    if (mode === "slide" && draft && currentId && currentId !== target) {
      setConfirm(true);
      return;
    }
    let slideId = target;
    if (review && draft) {
      if (previewId?.startsWith("page:")) slideId = previewId.slice(5);
      try {
        const working = project(draft.base, workingGroups(draft, decisions));
        if (!working.slides.some((s) => s.id === slideId)) {
          setError(t("reviewMissing"));
          return;
        }
      } catch {
        setError(t("reviewInvalid"));
        return;
      }
    }
    getState().setCardEditRequest({
      id: crypto.randomUUID(),
      mode,
      slideId,
      operation: "conversation",
      prompt: input.trim(),
      selection: mode === "slide" ? selection.current : null,
    });
    setInput("");
  }
  const oldPage = draft?.base.slides.find(
    (s) => s.id === (previewId ?? target),
  );
  const newPage = pending?.slides.find((s) => s.id === (previewId ?? target));
  const original = !!oldPage && (showOriginal || !newPage);
  const preview = (original ? oldPage : newPage) ?? pending?.slides[0];
  const previewDeck = original ? draft?.base : pending;
  const previewNumber =
    previewDeck && preview ? previewDeck.slides.indexOf(preview) + 1 : page;
  const exitText = deckMode ? t("agentExit") : t("copilotExit", { page });
  const activity = progress?.tool?.startsWith("read")
    ? t("agentRead")
    : progress?.tool === "get_component_docs"
      ? t("agentDocs")
      : progress?.tool
        ? t("agentEdit")
        : t("copilotWorking");
  const applyLabel = deckMode
    ? t("piApplySelected", { count: decisions.acceptedItemIds.length })
    : t("copilotApply");
  return (
    <section
      data-card-copilot=""
      aria-label={t("copilotCard")}
      className="flex h-full min-h-0 flex-col bg-background text-sm"
    >
      <header className="flex items-center gap-2 border-b px-4 py-3">
        <Sparkles className="size-4 text-primary" />
        <h2 className="font-semibold">Copilot</h2>
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
          {deckMode
            ? t("agentDeck", { count })
            : page
              ? t("copilotPage", { page, count })
              : t("copilotNoCard")}
          {!deckMode &&
            (first
              ? " · " +
                (scope?.cells && scope.cells.length > 1
                  ? t("copilotRange", { count: scope.cells.length })
                  : t("copilotCell", { row: first[0] + 1, col: first[1] + 1 }))
              : scope?.ancestors?.length
                ? ` · ${scope.ancestors.at(-1)}`
                : "")}
        </span>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("closeCardAIEditor")}
          disabled={saving}
          onClick={() => {
            destination.current = null;
            if (draft) setConfirm(true);
            else if (busy) finish();
            else void discard();
          }}
        >
          <X className="size-4" />
        </Button>
      </header>
      <div
        className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4"
        ref={scroll}
        aria-live="polite"
      >
        {history.map((item, i) => (
          <div
            key={i}
            className={
              item.role === "user"
                ? "ml-auto w-fit max-w-[90%] whitespace-pre-wrap wrap-anywhere rounded-xl bg-muted px-3 py-2"
                : "whitespace-pre-wrap wrap-anywhere leading-relaxed"
            }
          >
            {item.content}
          </div>
        ))}
        {busy && (
          <>
            <div className="ml-auto w-fit max-w-[90%] wrap-anywhere rounded-xl bg-muted px-3 py-2">
              {request.resume ? t("piLoading") : request.prompt}
            </div>
            <p
              role="status"
              className="flex items-center gap-2 text-muted-foreground"
            >
              <Loader2 className="size-4 animate-spin" />
              {activity}
              {progress?.turn ? t("piRound", { count: progress.turn }) : null}
              <button
                type="button"
                className="ml-auto underline"
                onClick={() => {
                  void changeRun(request.id, "cancel").catch(() =>
                    setError(t("copilotApplyFailed")),
                  );
                  running.current?.abort();
                  getState().setCardEditRequest(null);
                  setInput(request.prompt);
                  setWarning(t("agentStopped"));
                }}
              >
                {t("agentStop")}
              </button>
            </p>
          </>
        )}
        {deckMode && !busy && !history.length && !draft && (
          <p className="text-muted-foreground">{t("agentIntro")}</p>
        )}
        {aiEnabled === false && (
          <p>{t("aIEditingIsUnavailableForThisAccount")}</p>
        )}
      </div>
      {loadedSkills.length > 0 && (
        <p className="px-4 py-1 text-xs text-muted-foreground">
          {t("agentSkills", { names: loadedSkills.join(", ") })}
          {progress?.plugin && (
            <code className="ml-2" title={progress.plugin}>
              {progress.plugin.slice(0, 7)}
            </code>
          )}
        </p>
      )}
      {warning && (
        <p role="status" className="px-4 py-1 text-xs text-muted-foreground">
          {warning}
        </p>
      )}
      {draft && (
        <div className="max-h-[58%] overflow-y-auto border-t px-4 py-3">
          {review && (
            <ChangeReview
              review={review}
              selection={decisions}
              onSelect={setDecisions}
              busy={busy || saving}
              previewId={previewId}
              onPreview={setPreviewId}
            />
          )}
          {!deckMode && preview && previewDeck && (
            <>
              <div className="mb-2 flex items-center justify-between">
                <strong>
                  {original ? t("copilotOriginal") : t("copilotPreview")}
                </strong>
                {oldPage && newPage && (
                  <button
                    type="button"
                    className="text-xs text-muted-foreground hover:underline"
                    onClick={() => setShowOriginal(!showOriginal)}
                  >
                    {showOriginal ? t("copilotBack") : t("copilotCompare")}
                  </button>
                )}
              </div>
              <SlideThumbnail
                className="block w-full text-left"
                aria-label={t("copilotZoom")}
                isActive={false}
                widthSize={preview.width}
                formatCategory={preview.formatCategory}
                aspectRatio={preview.aspectRatio}
                onClick={() => setExpanded(true)}
              >
                <DraftPage deck={previewDeck} page={preview} prefix="preview" />
              </SlideThumbnail>
            </>
          )}
          <div className="sticky bottom-0 mt-3 flex gap-2 bg-background py-1">
            <Button disabled={!canApply} onClick={() => void apply()}>
              {applyLabel}
            </Button>
            <Button
              disabled={busy || saving}
              variant="outline"
              onClick={() => void discard(false)}
            >
              {t("copilotDiscard")}
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p
          role="alert"
          className="max-h-28 overflow-auto px-4 py-2 text-destructive"
        >
          {error}
        </p>
      )}
      {aiEnabled && (
        <div className="m-3 flex items-end gap-2 rounded-xl border p-2 focus-within:border-primary">
          <textarea
            ref={composer}
            disabled={busy}
            aria-label={t("copilotAsk")}
            rows={2}
            maxLength={4000}
            className="min-w-0 flex-1 resize-none bg-transparent p-1 outline-none"
            value={input}
            placeholder={draft ? t("copilotAdjust") : t("copilotAskOrEdit")}
            onChange={(event) => setInput(event.target.value)}
            onPointerDown={() => {
              if (!deckMode && currentId === target) {
                const next = readCardSelection(editor);
                if (next) {
                  selection.current = next;
                  setScope(next);
                }
              }
            }}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                send();
              }
            }}
          />
          <Button
            size="icon"
            aria-label={t("copilotSend")}
            disabled={!input.trim() || busy || (!deckMode && !page)}
            onClick={send}
          >
            <ArrowUp className="size-4" />
          </Button>
        </div>
      )}
      <AlertDialog
        open={confirm || confirmApply}
        onOpenChange={(open) => {
          if (!open && draft && focus && !deckMode)
            getState().setCurrentSlideId(focus);
          if (!open) {
            setConfirm(false);
            setConfirmApply(false);
            destination.current = null;
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("copilotPending")}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm && exitText}
              {review && (
                <>
                  <span className="block">
                    {t("reviewConfirm", {
                      accepted: review.accepted.size,
                      rejected: review.rejected.size,
                      pending: review.pending.length,
                    })}
                  </span>
                  {review.pending.length > 0 && (
                    <span className="block">{t("reviewUnseen")}</span>
                  )}
                  <ReviewWarning review={review} />
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="sm:flex-wrap">
            <AlertDialogCancel>{t("copilotContinue")}</AlertDialogCancel>
            {confirm && copilotRun && (
              <Button
                disabled={saving}
                variant="outline"
                onClick={() => void keep()}
              >
                {t("piKeep")}
              </Button>
            )}
            {confirm && (
              <Button
                disabled={busy || saving}
                variant="outline"
                onClick={() => void discard()}
              >
                {t("copilotDiscard")}
              </Button>
            )}
            <Button disabled={!canApply} onClick={() => void apply(confirm)}>
              {confirm && review ? t("reviewApplyClose") : applyLabel}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={saving}>
        <AlertDialogContent>
          <AlertDialogTitle>{t("piApplying")}</AlertDialogTitle>
          <AlertDialogDescription>
            <Loader2 className="animate-spin" />
          </AlertDialogDescription>
        </AlertDialogContent>
      </AlertDialog>
      {!deckMode && preview && previewDeck && (
        <AlertDialog open={expanded} onOpenChange={setExpanded}>
          <AlertDialogContent className="max-h-[90vh] overflow-auto sm:max-w-5xl">
            <AlertDialogHeader>
              <AlertDialogTitle>
                {original ? t("copilotOriginal") : t("copilotPreview")}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {t("copilotReadOnly", { page: previewNumber })}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <DraftPage deck={previewDeck} page={preview} prefix="expanded" />
            <AlertDialogCancel>{t("copilotReturn")}</AlertDialogCancel>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </section>
  );
}
