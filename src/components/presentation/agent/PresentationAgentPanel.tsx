"use client";

import { ArrowUp, Loader2, Sparkles, X } from "lucide-react";
import { useSession } from "next-auth/react";
import { useTranslations } from "next-intl";
import { useEditorRef } from "platejs/react";
import { useEffect, useRef, useState } from "react";

import StaticPresentationEditor from "@/components/notebook/presentation/editor/presentation-editor-static";
import { type PlateSlide } from "@/components/notebook/presentation/utils/parser";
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
import {
  CardEditError,
  applyOperations,
  commitDraft,
  prepareTurn,
} from "@/lib/presentation/card-copilot";
import {
  describeCardLayout,
  getCardText,
  reflowCard,
  rewriteCardText,
} from "@/lib/presentation/card-edit";
import {
  cardEditResultSchema,
  type CardEditRequest,
} from "@/lib/presentation/card-edit-contract";
import {
  turnResult,
  type ChatMessage,
} from "@/lib/presentation/copilot-contract";
import { usePresentationState } from "@/states/presentation-state";
import { SlideThumbnail } from "../sidebar/SlideThumbnail";
import { readCardSelection } from "./card-selection";

type Draft = { original: PlateSlide; card: PlateSlide };
const getState = usePresentationState.getState;

async function requestTurn(
  request: CardEditRequest,
  history: ChatMessage[],
  draft: Draft | null,
  signal: AbortSignal,
  t: ReturnType<typeof useTranslations<"editor">>,
) {
  const state = getState();
  const slide = state.slides.find((s) => s.id === request.slideId);
  if (!slide) throw new Error(t("thisCardIsNoLongerAvailable"));
  const original = draft?.original ?? structuredClone(slide);
  const card = draft?.card ?? original;
  const { operation, prompt } = request;
  const input =
    operation === "conversation"
      ? prepareTurn(
          state,
          card,
          request.selection ?? null,
          history,
          prompt,
          draft?.original,
        )
      : {
          operation,
          prompt,
          ...(operation === "rewrite"
            ? { text: getCardText(card.content) }
            : { blocks: describeCardLayout(card.content) }),
        };
  const response = await fetch("/api/presentation/edit-card", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input, (_, value) =>
      typeof value === "string" && /^data:(image|video|audio)\//i.test(value)
        ? "[仅媒体，未读取画面]"
        : value,
    ),
    signal,
  });
  const payload = await response.json();
  if (!response.ok)
    throw new Error(
      t(
        response.status === 413
          ? "copilotTooLarge"
          : response.status === 403
            ? "copilotUnavailable"
            : "aIEditingFailedTryAgain",
      ),
    );
  let updated: PlateSlide;
  let message = t("copilotPreviewReady");
  if (operation === "conversation") {
    const parsed = turnResult.safeParse(payload);
    if (!parsed.success) throw new Error(t("aIEditingFailedTryAgain"));
    const result = parsed.data;
    if (result.type === "reply") return { message: result.message, draft };
    updated = applyOperations(card, result.operations);
    message = result.message;
  } else {
    const edit = cardEditResultSchema.parse(payload);
    updated = {
      ...card,
      content:
        edit.operation === "rewrite"
          ? rewriteCardText(card.content, edit.text)
          : reflowCard(card.content, edit.layout),
    };
  }
  if (JSON.stringify(updated) === JSON.stringify(card))
    return { message: t("aISuggestedNoChanges"), draft };
  return { message, draft: { original, card: updated } };
}

export function PresentationAgentPanel() {
  const t = useTranslations("editor");
  const aiEnabled = useSession().data?.user.aiEnabled;
  const request = usePresentationState((s) => s.cardEditRequest);
  const [presentationId] = useState(() => getState().currentPresentationId);
  const currentId = usePresentationState((s) => s.currentSlideId);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const ending = useRef(false);
  const target = draft?.card.id ?? request?.slideId ?? currentId;
  const page = usePresentationState(
    (s) => s.slides.findIndex((slide) => slide.id === target) + 1,
  );
  const count = usePresentationState((s) => s.slides.length);
  const editor = useEditorRef(target ?? undefined);
  const busy = !!request && !!aiEnabled;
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
    if (draft && request.slideId !== draft.card.id) {
      getState().setCardEditRequest(null);
      setConfirm(true);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const active = () =>
      !signal.aborted &&
      !ending.current &&
      getState().cardEditRequest?.id === request.id &&
      getState().currentPresentationId === presentationId;
    setError("");
    selection.current = request.selection;
    setScope(request.selection);
    const requestPage =
      getState().slides.findIndex((s) => s.id === request.slideId) + 1;
    // A mount can be cancelled before the first effect finishes (Strict Mode).
    void Promise.resolve()
      .then(async () => {
        if (!active()) return;
        const result = await requestTurn(request, history, draft, signal, t);
        if (!active()) return;
        getState().setCardEditRequest(null);
        setHistory([
          ...history,
          { role: "user", content: request.prompt, page: requestPage },
          { role: "assistant", content: result.message, page: requestPage },
        ]);
        setDraft(result.draft);
        setShowOriginal(false);
      })
      .catch((reason: unknown) => {
        if (!active()) return;
        getState().setCardEditRequest(null);
        setError(
          reason instanceof CardEditError
            ? t(reason.key)
            : reason instanceof Error
              ? reason.message
              : t("aIEditingFailedTryAgain"),
        );
        setInput(request.prompt);
      });
    return () => controller.abort();
  }, [request, aiEnabled, presentationId, draft, history]);

  useEffect(() => {
    if (!busy) composer.current?.focus();
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [busy]);

  useEffect(() => {
    if (!draft) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    const intercept = (event: MouseEvent) => {
      if (
        event.target instanceof Element &&
        event.target.closest(
          'a[href]:not([target="_blank"]), [data-leaves-editor]',
        ) &&
        !event.metaKey &&
        !event.ctrlKey
      ) {
        event.preventDefault();
        event.stopPropagation();
        setConfirm(true);
      }
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", intercept, true);
    const unsubscribe = usePresentationState.subscribe((state, prev) => {
      if (ending.current || state.currentPresentationId !== presentationId)
        return;
      if (
        prev.activeRightPanel === "agent" &&
        state.activeRightPanel !== "agent"
      ) {
        state.setActiveRightPanel("agent");
        setConfirm(true);
      }
    });
    return () => {
      unsubscribe();
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", intercept, true);
    };
  }, [draft, presentationId]);

  function finish() {
    ending.current = true;
    getState().setCardEditRequest(null);
    getState().setActiveRightPanel(null);
  }
  function apply() {
    if (!draft || busy || ending.current) return;
    setConfirm(false);
    try {
      const state = getState();
      if (!aiEnabled || state.currentPresentationId !== presentationId)
        throw new Error(t("copilotUnavailable"));
      state.setSlides(commitDraft(state.slides, draft.original, draft.card));
      finish();
    } catch (reason) {
      setError(
        reason instanceof CardEditError
          ? t(reason.key)
          : t("copilotApplyFailed"),
      );
    }
  }
  function send() {
    if (!input.trim() || busy || !target) return;
    if (draft && currentId && currentId !== target) {
      setConfirm(true);
      return;
    }
    getState().setCardEditRequest({
      id: crypto.randomUUID(),
      slideId: target,
      operation: "conversation",
      prompt: input.trim(),
      selection: selection.current,
    });
    setInput("");
  }
  const preview = draft && (showOriginal ? draft.original : draft.card);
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
          {page ? t("copilotPage", { page, count }) : t("copilotNoCard")}
          {first
            ? " · " +
              (scope?.cells && scope.cells.length > 1
                ? t("copilotRange", { count: scope.cells.length })
                : t("copilotCell", { row: first[0] + 1, col: first[1] + 1 }))
            : scope?.ancestors?.length
              ? ` · ${scope.ancestors.at(-1)}`
              : ""}
        </span>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("closeCardAIEditor")}
          onClick={() => (draft ? setConfirm(true) : finish())}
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
              {request.prompt}
            </div>
            <p
              role="status"
              className="flex items-center gap-2 text-muted-foreground"
            >
              <Loader2 className="size-4 animate-spin" />
              {t("copilotWorking")}
            </p>
          </>
        )}
        {aiEnabled === false && (
          <p>{t("aIEditingIsUnavailableForThisAccount")}</p>
        )}
      </div>
      {draft && preview && (
        <div className="max-h-[48%] overflow-y-auto border-t px-4 py-3">
          <div className="mb-2 flex items-center justify-between">
            <strong>
              {showOriginal ? t("copilotOriginal") : t("copilotPreview")}
            </strong>
            <button
              type="button"
              className="text-xs text-muted-foreground hover:underline"
              onClick={() => setShowOriginal(!showOriginal)}
            >
              {showOriginal ? t("copilotBack") : t("copilotCompare")}
            </button>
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
            <StaticPresentationEditor
              initialContent={preview}
              id={`preview-${preview.id}`}
              className="min-h-75"
            />
          </SlideThumbnail>
          <div className="mt-3 flex gap-2">
            <Button disabled={busy} onClick={apply}>
              {t("copilotApply")}
            </Button>
            <Button variant="outline" onClick={finish}>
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
            aria-label={t("copilotAsk")}
            rows={2}
            maxLength={4000}
            className="min-w-0 flex-1 resize-none bg-transparent p-1 outline-none"
            value={input}
            placeholder={draft ? t("copilotAdjust") : t("copilotAskOrEdit")}
            onChange={(event) => setInput(event.target.value)}
            onPointerDown={() => {
              if (currentId === target) {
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
            disabled={!input.trim() || busy || !page}
            onClick={send}
          >
            <ArrowUp className="size-4" />
          </Button>
        </div>
      )}
      <AlertDialog
        open={confirm}
        onOpenChange={(open) => {
          if (!open && draft) getState().setCurrentSlideId(draft.card.id);
          setConfirm(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("copilotPending")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("copilotExit", { page })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("copilotContinue")}</AlertDialogCancel>
            <Button variant="outline" onClick={finish}>
              {t("copilotDiscard")}
            </Button>
            <Button disabled={busy} onClick={apply}>
              {t("copilotApply")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {preview && (
        <AlertDialog open={expanded} onOpenChange={setExpanded}>
          <AlertDialogContent className="max-h-[90vh] overflow-auto sm:max-w-5xl">
            <AlertDialogHeader>
              <AlertDialogTitle>
                {showOriginal ? t("copilotOriginal") : t("copilotPreview")}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {t("copilotReadOnly", { page })}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <StaticPresentationEditor
              initialContent={preview}
              id={`expanded-${preview.id}`}
              className="min-h-75 border"
            />
            <AlertDialogCancel>{t("copilotReturn")}</AlertDialogCancel>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </section>
  );
}
