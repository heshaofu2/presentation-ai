import {
  type Deck,
  type Draft,
  type Group,
} from "@/lib/presentation/copilot-draft";
import { useTranslations } from "next-intl";
import { type Dispatch, type SetStateAction } from "react";

// A group can contain several corrective writes to the same slide.
// Review the net change once, while keeping its operations intact for replay.
function reviewItems(group: Group) {
  const items = new Map<string, Group["changes"][number]>();
  for (const c of group.changes) {
    if (c.op === "theme") {
      items.set("theme", c);
      continue;
    }
    const key = "page:" + (c.op === "insert" ? c.page.id : c.id);
    const previous = items.get(key);
    if (previous?.op === "insert" && c.op === "delete") items.delete(key);
    else if (
      !previous ||
      c.op === "delete" ||
      (c.op === "move" && previous.op !== "insert")
    )
      items.set(key, c);
  }
  return [...items.values()];
}

export function ChangeReview({
  draft,
  pending,
  ignored,
  setIgnored,
  busy,
  previewId,
  onPreview,
}: {
  draft: Draft;
  pending: Deck;
  ignored: Set<string>;
  setIgnored: Dispatch<SetStateAction<Set<string>>>;
  busy: boolean;
  previewId?: string;
  onPreview: (id: string) => void;
}) {
  const t = useTranslations("editor");
  return (
    <div className="mb-3 space-y-2">
      <p className="text-xs text-muted-foreground">{t("piGroupHint")}</p>
      <div className="flex justify-between text-xs">
        <strong>
          {t("agentSelected", {
            selected: draft.groups.length - ignored.size,
            total: draft.groups.length,
          })}
        </strong>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            setIgnored(
              ignored.size ? new Set() : new Set(draft.groups.map((g) => g.id)),
            )
          }
        >
          {ignored.size ? t("agentAll") : t("agentNone")}
        </button>
      </div>
      {draft.groups.map((group) => {
        const items = reviewItems(group);
        return (
          <div
            key={group.id}
            className={
              ignored.has(group.id)
                ? "flex items-start gap-2 rounded-lg border p-2 opacity-60"
                : "flex items-start gap-2 rounded-lg border border-primary/30 bg-primary/5 p-2"
            }
          >
            <input
              type="checkbox"
              aria-label={group.title}
              disabled={busy}
              checked={!ignored.has(group.id)}
              onChange={() =>
                setIgnored((prev) => {
                  const next = new Set(prev);
                  if (next.has(group.id)) next.delete(group.id);
                  else next.add(group.id);
                  return next;
                })
              }
              className="mt-1 accent-primary"
            />
            <div className="min-w-0 flex-1">
              <div className="wrap-anywhere text-xs font-medium">
                {group.title}
              </div>
              {items.length > 1 && (
                <small className="text-muted-foreground">
                  {t("agentLinked")}
                </small>
              )}
              {items.map((c, j) => {
                if (c.op === "theme")
                  return (
                    <div key={j} className="text-xs text-muted-foreground">
                      {t("agentTheme", { name: c.theme })}
                    </div>
                  );
                const id = c.op === "insert" ? c.page.id : c.id;
                const before =
                  draft.base.slides.findIndex((s) => s.id === id) + 1;
                const after = pending.slides.findIndex((s) => s.id === id) + 1;
                return (
                  <button
                    key={j}
                    type="button"
                    disabled={busy || (!before && !after)}
                    className="mr-2 block text-left text-xs text-primary hover:underline"
                    onClick={() => {
                      onPreview(id);
                    }}
                  >
                    {t(
                      c.op === "delete"
                        ? "agentRemove"
                        : c.op === "insert"
                          ? "agentInsert"
                          : c.op === "move"
                            ? "agentMove"
                            : "agentUpdate",
                    )}{" "}
                    ·{" "}
                    {before === after && before ? (
                      before
                    ) : (
                      <>
                        {before || "–"} → {after || "–"}
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
      <select
        aria-label={t("agentReview")}
        className="w-full rounded-md border bg-background p-1 text-xs"
        value={previewId ?? ""}
        onChange={(e) => {
          onPreview(e.target.value);
        }}
      >
        {!previewId && <option value="">{t("copilotOriginal")}</option>}
        {pending.slides.map((p, i) => (
          <option key={p.id} value={p.id}>
            {t("copilotPage", {
              page: i + 1,
              count: pending.slides.length,
            })}{" "}
            {p.hidden ? t("agentHidden") : ""}
          </option>
        ))}
      </select>
    </div>
  );
}
