"use client";

import { useLocale, useTranslations } from "next-intl";
import { MessageSquare, Trash2 } from "lucide-react";
import { nanoid } from "nanoid";
import { NodeApi } from "platejs";
import { useEffect, useRef, useState } from "react";

import { type PlateSlide } from "@/components/notebook/presentation/utils/parser";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  commentTargets,
  type CommentTarget,
} from "@/lib/presentation/component-comments";
import { cn } from "@/lib/utils";
import { usePresentationState } from "@/states/presentation-state";

export function CommentsButton() {
  const t = useTranslations("editor");
  const count = usePresentationState((s) =>
    s.slides.reduce(
      (sum, slide) => sum + (slide.componentComments?.length ?? 0),
      0,
    ),
  );
  const active = usePresentationState((s) => s.activeRightPanel === "comments");
  return (
    <Button
      variant={active ? "secondary" : "ghost"}
      className="h-9 gap-1.5"
      aria-expanded={active}
      aria-label={t("allCommentsCount", { count })}
      title={t("allComments")}
      onClick={() => {
        const state = usePresentationState.getState();
        if (active) state.setActiveRightPanel(null);
        else state.openComments();
      }}
    >
      <MessageSquare className="size-4" />
      <span className="hidden sm:inline">{t("comments")}</span>
      {!!count && (
        <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">
          {count}
        </span>
      )}
    </Button>
  );
}

function componentLabel(
  t: ReturnType<typeof useTranslations<"editor">>,
  slide: PlateSlide,
  nodeId: string | null,
  targets = commentTargets(slide),
) {
  if (nodeId === null) return slide.rootImage?.query || t("layoutMedia");
  const node = targets.get(nodeId);
  if (!node) return "";
  const text = NodeApi.string(node).trim().slice(0, 42);
  if (text) return text;
  if (node.type === "img") return t("commentImage");
  if (node.type === "p") return t("emptyParagraph");
  return String(node.type);
}

function CommentForm({
  target,
  label,
}: {
  target: CommentTarget;
  label: string;
}) {
  const t = useTranslations("editor");
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (window.matchMedia("(hover: hover)").matches)
      input.current?.focus({ preventScroll: true });
  }, [target]);

  function submit() {
    const text = draft.trim();
    const state = usePresentationState.getState();
    const slide = state.slides.find((item) => item.id === target.slideId);
    if (!text || !slide || state.isReadOnly || state.isPresenting) return;
    state.updateSlide(slide.id, {
      componentComments: [
        { id: nanoid(), nodeId: target.nodeId, text, createdAt: Date.now() },
        ...(slide.componentComments ?? []),
      ],
    });
    setDraft("");
    input.current?.focus();
  }

  return (
    <form
      className="shrink-0 space-y-2 border-t p-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="truncate text-xs font-medium text-muted-foreground">
        {label}
      </div>
      <Textarea
        ref={input}
        aria-label={t("commentText")}
        placeholder={t("commentPlaceholder")}
        className="max-h-40 resize-y"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (
            event.key === "Enter" &&
            (event.ctrlKey || event.metaKey) &&
            !event.nativeEvent.isComposing
          ) {
            event.preventDefault();
            submit();
          }
        }}
      />
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground">
          {t("commentShortcut")}
        </span>
        <Button type="submit" size="sm" disabled={!draft.trim()}>
          {t("postComment")}
        </Button>
      </div>
    </form>
  );
}

export function CommentsPanel() {
  const t = useTranslations("editor");
  const locale = useLocale();
  const slides = usePresentationState((s) => s.slides);
  const target = usePresentationState((s) => s.commentTarget);
  const openComments = usePresentationState((s) => s.openComments);
  const index = slides.findIndex((slide) => slide.id === target?.slideId);
  const selected = slides[index];
  const label = selected && target && componentLabel(t, selected, target.nodeId);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!target) return;
    const root = document.getElementById(`presentation-root-${target.slideId}`);
    const id = CSS.escape(target.nodeId ?? "");
    const anchor = root?.querySelector(`[data-comment-anchor="${id}"]`);
    // Some nested layouts render the block without its own drag controls.
    const component =
      anchor ?? root?.querySelector(`[data-block-id="${id}"]`) ?? root;
    component?.scrollIntoView({ block: "center", behavior: "smooth" });
    if (!anchor) {
      component?.animate(
        [
          { outline: "3px solid #f59e0b" },
          { outline: "3px solid transparent" },
        ],
        2000,
      );
    }
    list.current
      ?.querySelector('[aria-pressed="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [target]);

  return (
    <div data-comments-panel className="flex h-full flex-col">
      <div ref={list} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {!slides.some((slide) => slide.componentComments?.length) && (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-sm text-muted-foreground">
            <MessageSquare className="mb-1 size-6" />
            <p className="font-medium text-foreground">{t("noComments")}</p>
            {!label && (
              <p>{t("commentHint")}</p>
            )}
          </div>
        )}
        {slides.map((slide, page) => {
          if (!slide.componentComments?.length) return null;
          const targets = commentTargets(slide);
          return slide.componentComments.map((comment) => {
            const active =
              slide.id === target?.slideId && comment.nodeId === target.nodeId;
            return (
              <div
                key={comment.id}
                className={cn(
                  "relative rounded-lg border hover:border-primary/50",
                  active && "border-primary/60 bg-primary/5",
                )}
              >
                <button
                  type="button"
                  aria-pressed={active}
                  className="w-full rounded-lg p-3 text-left"
                  onClick={() =>
                    openComments({ slideId: slide.id, nodeId: comment.nodeId })
                  }
                >
                  <span className="block truncate pr-8 text-xs text-muted-foreground">
                    {t("commentPage", {
                      page: page + 1,
                      label: componentLabel(t, slide, comment.nodeId, targets),
                    })}
                  </span>
                  <span className="my-2 block text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
                    {comment.text}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {new Date(comment.createdAt).toLocaleString(locale, {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="absolute top-1 right-1 size-7 text-muted-foreground hover:text-destructive"
                  aria-label={t("deleteComment")}
                  onClick={() => {
                    usePresentationState.getState().updateSlide(slide.id, {
                      componentComments: slide.componentComments?.filter(
                        (item) => item.id !== comment.id,
                      ),
                    });
                  }}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            );
          });
        })}
      </div>
      {label && target && (
        <CommentForm
          key={JSON.stringify(target)}
          target={target}
          label={t("commentPage", { page: index + 1, label })}
        />
      )}
    </div>
  );
}
