"use client";

import { Button } from "@/components/ui/button";
import { project, type Draft } from "@/lib/presentation/copilot-draft";
import {
  reviewItems,
  selectedGroups,
  type ReviewItem,
  type ReviewSelection,
} from "@/lib/presentation/copilot-review";
import { cn } from "@/lib/utils";
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronUp,
  Minus,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SlideThumbnail } from "../sidebar/SlideThumbnail";
import { DraftPage } from "./DraftPage";

export function buildReview(draft: Draft, selection: ReviewSelection) {
  const { base, groups } = draft;
  const items = reviewItems(draft);
  const proposed = project(base, groups);
  const accepted = new Set(selection.acceptedItemIds);
  const rejected = new Set(selection.rejectedItemIds);
  const pending = items.filter(
    (i) => !accepted.has(i.id) && !rejected.has(i.id),
  );
  const partial = items.filter(
    (item) =>
      !accepted.has(item.id) &&
      items.some(
        (other) => item.groupId === other.groupId && accepted.has(other.id),
      ),
  );
  let result;
  try {
    result = project(base, selectedGroups(draft, selection.acceptedItemIds));
  } catch {
    // A partial selection can temporarily remove the last page.
    result = null;
  }
  const original = new Map(
    base.slides.map((page, i) => [page.id, { page, number: i + 1 }]),
  );
  const positions = new Map<string, number>(
    result?.slides.map((s, i) => [s.id, i + 1] as const),
  );
  const byPage = new Map(items.map((item) => [item.slideId, item]));
  const pages = [...proposed.slides];
  // Keep tombstones visible even though they are absent from the proposal.
  for (const [i, page] of base.slides.entries()) {
    if (byPage.get(page.id)?.op !== "delete") continue;
    const prior = base.slides[i - 1];
    const index = prior ? pages.findIndex((s) => s.id === prior.id) + 1 : 0;
    pages.splice(index, 0, page);
  }
  const theme = byPage.get(undefined);
  const rows = pages.map((page) => ({ page, item: byPage.get(page.id) }));
  const changed = rows.filter((r) => r.item);
  const ordered = changed.flatMap((r) => (r.item ? [r.item] : []));
  if (theme) ordered.push(theme);
  return {
    base,
    proposed,
    accepted,
    rejected,
    pending,
    partial,
    result,
    original,
    positions,
    rows,
    changed,
    ordered,
    theme,
  };
}

export type Review = ReturnType<typeof buildReview>;

type Props = {
  review: Review;
  selection: ReviewSelection;
  onSelect: (selection: ReviewSelection) => void;
  previewId?: string;
  onPreview: (id: string) => void;
  busy: boolean;
};

function useLabels(review: Review) {
  const t = useTranslations("editor");
  return (item: ReviewItem) => {
    const { slideId, op } = item;
    if (!slideId) return t("agentTheme", { name: review.proposed.theme });
    const before = review.original.get(slideId)?.number;
    const after = review.positions.get(slideId);
    const action = t(
      op === "insert"
        ? "agentInsert"
        : op === "delete"
          ? "agentRemove"
          : op === "move"
            ? "agentMove"
            : "agentUpdate",
    );
    let position = before ? t("reviewSource", { n: before }) : t("reviewFirst");
    if (op === "insert") {
      const index = review.proposed.slides.findIndex((s) => s.id === slideId);
      const anchor = review.proposed.slides
        .slice(0, index)
        .reverse()
        .find((s) => review.original.has(s.id));
      if (anchor)
        position = t("reviewAfter", {
          n: review.original.get(anchor.id)!.number,
        });
    }
    const outcome =
      after && before !== after
        ? t("reviewResult", { n: after })
        : review.accepted.has(item.id) && op === "delete" && review.result
          ? t("reviewRemoved")
          : "";
    return action + " · " + position + (outcome ? " → " + outcome : "");
  };
}

export function ReviewWarning({ review }: { review: Review }) {
  const t = useTranslations("editor");
  const label = useLabels(review);
  const related = review.ordered.filter((i) =>
    review.partial.some((p) => p.groupId === i.groupId),
  );
  if (!related.length) return null;
  const inserted = related.find((i) => i.op === "insert");
  const deleted = related.find((i) => i.op === "delete");
  const rewritten = related.find((i) => i.op === "replace");
  let message = t("reviewRisk");
  if (related.length === 2 && rewritten && (inserted || deleted)) {
    const missing = inserted
      ? !review.accepted.has(inserted.id)
      : review.accepted.has(deleted!.id);
    message = t(missing ? "reviewOmission" : "reviewDuplicate");
  }
  return (
    <span className="block text-amber-800 dark:text-amber-300">
      {message} {related.map((item) => label(item)).join(" / ")}
    </span>
  );
}

export function ChangeReview({
  review,
  selection,
  onSelect,
  previewId,
  onPreview,
  busy,
}: Props) {
  const t = useTranslations("editor");
  const label = useLabels(review);
  const [all, setAll] = useState(false);
  const [originalId, setOriginalId] = useState<string>();
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    setOriginalId(undefined);
  }, [review.base]);
  const viewport = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const lastChange = useRef<string | undefined>(undefined);
  const jump = useRef(true);
  const host = document.getElementById("copilot-review-host");
  const { ordered, accepted, rejected, original, theme } = review;
  const rows = all || !review.changed.length ? review.rows : review.changed;
  const active = ordered.find((item) => item.id === previewId);
  const focus =
    active?.slideId ?? (active ? rows[0]?.page.id : previewId?.slice(5));
  const itemIndex = ordered.findIndex((i) => i.id === previewId);
  const [nearby, setNearby] = useState<Set<string>>(new Set());

  function navigate(id: string) {
    jump.current = true;
    setOriginalId(undefined);
    onPreview(id);
    if (id === previewId) scrollToPage(focus);
  }
  function scrollToPage(id?: string) {
    const section = viewport.current?.querySelector<HTMLElement>(
      '[data-review-page="' + CSS.escape(id ?? "") + '"]',
    );
    if (section && viewport.current) {
      viewport.current.scrollTop = section.offsetTop - 12;
      jump.current = false;
    }
  }
  useEffect(() => {
    if (active) lastChange.current = active.id;
    if (jump.current) scrollToPage(focus);
    list.current
      ?.querySelector('[aria-current="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [previewId, focus, all, active, collapsed]);
  useEffect(() => {
    const root = viewport.current;
    if (!root) return;
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.reviewPage!;
          if (entry.isIntersecting) visible.add(id);
          else visible.delete(id);
        }
        setNearby(new Set(visible));
      },
      { root, rootMargin: "600px 0px" },
    );
    root
      .querySelectorAll("[data-review-page]")
      .forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [rows]);
  function decide(id: string, choice: "accept" | "reject") {
    const next = {
      ...selection,
      acceptedItemIds: selection.acceptedItemIds.filter((i) => i !== id),
      rejectedItemIds: selection.rejectedItemIds.filter((i) => i !== id),
    };
    if (choice === "accept" && !accepted.has(id)) next.acceptedItemIds.push(id);
    if (choice === "reject" && !rejected.has(id)) next.rejectedItemIds.push(id);
    onSelect(next);
  }
  function status(item: ReviewItem) {
    return t(
      accepted.has(item.id)
        ? "reviewAccepted"
        : rejected.has(item.id)
          ? "reviewRejected"
          : "reviewPending",
    );
  }
  function buttons(item: ReviewItem) {
    const remove = item.op === "delete";
    return (
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant={rejected.has(item.id) ? "secondary" : "outline"}
          disabled={busy}
          aria-pressed={rejected.has(item.id)}
          onClick={() => decide(item.id, "reject")}
        >
          {rejected.has(item.id) && <Check />}
          {t(item.op === "insert" ? "reviewSkip" : "reviewKeep")}
        </Button>
        <Button
          size="sm"
          variant={accepted.has(item.id) ? "default" : "outline"}
          disabled={busy}
          aria-pressed={accepted.has(item.id)}
          onClick={() => decide(item.id, "accept")}
        >
          {accepted.has(item.id) && <Check />}
          {t(remove ? "reviewDelete" : "reviewAccept")}
        </Button>
      </div>
    );
  }

  const canvas = (
    <div
      className="flex h-full flex-col bg-muted/40 text-sm text-foreground"
      data-review-canvas=""
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-background px-4 py-2">
        <div className="flex flex-wrap gap-1">
          <Button
            disabled={!review.changed.length}
            size="sm"
            aria-pressed={!all}
            variant={all ? "ghost" : "secondary"}
            onClick={() => {
              if (!all) return;
              jump.current = true;
              setAll(false);
              if (!active)
                onPreview(
                  ordered.find((i) => i.id === lastChange.current)?.id ??
                    ordered[0]!.id,
                );
            }}
          >
            {t("reviewChanges")}
          </Button>
          <Button
            size="sm"
            aria-pressed={all}
            variant={all ? "secondary" : "ghost"}
            onClick={() => {
              if (all) return;
              jump.current = true;
              setAll(true);
            }}
          >
            {t("reviewAll")}
          </Button>
        </div>
        <span className="text-xs text-muted-foreground">
          {t("reviewTotal", { n: review.result?.slides.length ?? 0 })}
        </span>
        <div className="flex items-center gap-2">
          <Button
            size="icon"
            variant="ghost"
            aria-label={t("reviewPrev")}
            disabled={itemIndex <= 0}
            onClick={() => navigate(ordered[itemIndex - 1]!.id)}
          >
            <ChevronUp />
          </Button>
          <span className="tabular-nums">
            {itemIndex < 0 ? "–" : itemIndex + 1} / {ordered.length}
          </span>
          <Button
            size="icon"
            variant="ghost"
            aria-label={t("reviewNext")}
            disabled={itemIndex >= ordered.length - 1}
            onClick={() => navigate(ordered[itemIndex + 1]!.id)}
          >
            <ChevronDown />
          </Button>
        </div>
      </div>
      {theme && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-background px-4 py-2">
          <span>
            {label(theme)} · {status(theme)}
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              setOriginalId(originalId === "theme" ? undefined : "theme")
            }
          >
            {t(originalId === "theme" ? "copilotBack" : "copilotCompare")}
          </Button>
          {buttons(theme)}
        </div>
      )}
      <div
        ref={viewport}
        className="relative min-h-0 flex-1 space-y-6 overflow-y-auto px-4 pt-3 pb-[40vh]"
        onScroll={(event) => {
          const root = event.currentTarget;
          if (jump.current || !review.changed.length) return;
          const sections = Array.from(
            root.querySelectorAll<HTMLElement>("[data-review-page]"),
          );
          const first = sections.find(
            (s) =>
              s.offsetTop + s.offsetHeight >
              root.scrollTop + Math.min(root.clientHeight / 3, 150),
          );
          const id = first?.dataset.reviewPage;
          if (
            id &&
            id !== focus &&
            (active?.op !== "theme" || root.scrollTop > 10)
          )
            onPreview("page:" + id);
        }}
      >
        {rows.map(({ page, item }) => {
          const old = original.get(page.id);
          const compare =
            !!old && (originalId === page.id || item?.op === "delete");
          const originalTheme =
            originalId === "theme" ||
            (rejected.has("theme") && active?.op !== "theme");
          const source = compare ? old.page : page;
          const id = "page:" + page.id;
          return (
            <section
              key={id}
              data-review-page={page.id}
              className={cn(
                "mx-auto max-w-6xl rounded-xl border bg-background p-3",
                focus === page.id && "border-blue-500 ring-1 ring-blue-500",
              )}
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <strong>
                    {item ? label(item) : t("reviewSource", { n: old!.number })}
                  </strong>
                  {page.hidden && <span>{t("agentHidden")}</span>}
                  {item && (
                    <span className="text-xs text-muted-foreground">
                      {status(item)} ·{" "}
                      {t(compare ? "copilotOriginal" : "copilotPreview")}
                    </span>
                  )}
                </div>
                {item && old && item.op !== "delete" && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      onPreview(id);
                      setOriginalId(compare ? undefined : page.id);
                    }}
                  >
                    <ArrowLeftRight />
                    {t(compare ? "copilotBack" : "copilotCompare")}
                  </Button>
                )}
              </div>
              {nearby.has(page.id) || focus === page.id ? (
                <SlideThumbnail
                  className="block w-full text-left"
                  isActive={false}
                  widthSize={source.width}
                  formatCategory={source.formatCategory}
                  aspectRatio={source.aspectRatio}
                  onClick={() => onPreview(id)}
                >
                  <DraftPage
                    deck={
                      compare || originalTheme ? review.base : review.proposed
                    }
                    page={source}
                    prefix={compare ? "original" : "review"}
                  />
                </SlideThumbnail>
              ) : (
                <div className="aspect-video bg-muted" />
              )}
              {item && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 flex-1 text-xs text-muted-foreground">
                    {item.title}
                  </span>
                  {buttons(item)}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );

  return (
    <>
      {host && createPortal(canvas, host)}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-1 text-xs">
        <button
          type="button"
          className="flex items-center gap-1 font-medium"
          aria-expanded={!collapsed}
          onClick={() => setCollapsed(!collapsed)}
        >
          {collapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
          {t("reviewSummary", {
            accepted: accepted.size,
            pending: review.pending.length,
          })}
        </button>
        <button
          type="button"
          className="text-primary hover:underline"
          disabled={busy || !review.pending.length}
          onClick={() =>
            onSelect({
              ...selection,
              acceptedItemIds: [
                ...accepted,
                ...review.pending.map((i) => i.id),
              ],
            })
          }
        >
          {t("reviewAcceptRest")}
        </button>
      </div>
      {!collapsed && (
        <div ref={list} className="max-h-[28vh] space-y-1 overflow-y-auto">
          {ordered.map((item) => (
            <div
              key={item.id}
              data-review-item={item.id}
              className={cn(
                "flex items-center gap-1 rounded-lg border px-2",
                item.id === previewId
                  ? "border-blue-500 bg-blue-500/5"
                  : "border-transparent hover:bg-muted",
              )}
            >
              <button
                type="button"
                aria-current={item.id === previewId}
                onClick={() => navigate(item.id)}
                className="min-w-0 flex-1 py-2 text-left text-xs"
              >
                <span className="block font-medium">{label(item)}</span>
                <span
                  className="block truncate text-muted-foreground"
                  title={item.title}
                >
                  {item.title}
                </span>
                <span className="text-muted-foreground">
                  {status(item)}
                  {ordered.some(
                    (other) =>
                      other.groupId === item.groupId && other.id !== item.id,
                  ) && " · " + t("agentLinked")}
                </span>
              </button>
              <Button
                size="icon"
                variant={accepted.has(item.id) ? "default" : "ghost"}
                aria-pressed={accepted.has(item.id)}
                disabled={busy}
                aria-label={t("reviewAccept")}
                title={t("reviewAccept")}
                onClick={() => decide(item.id, "accept")}
              >
                <Check />
              </Button>
              <Button
                size="icon"
                variant={rejected.has(item.id) ? "secondary" : "ghost"}
                aria-pressed={rejected.has(item.id)}
                disabled={busy}
                aria-label={t("reviewReject")}
                title={t("reviewReject")}
                onClick={() => decide(item.id, "reject")}
              >
                <Minus />
              </Button>
            </div>
          ))}
        </div>
      )}
      {!review.result && (
        <p role="alert" className="text-destructive">
          {t("reviewInvalid")}
        </p>
      )}
    </>
  );
}
