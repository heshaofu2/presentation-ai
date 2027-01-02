import { nanoid } from "nanoid";
import { type CompiledChange } from "./compile-changes";
import { project, type Draft, type Group } from "./copilot-draft";

export type ReviewSelection = {
  acceptedItemIds: string[];
  rejectedItemIds: string[];
  reviewRevision: number;
};

export const emptySelection: ReviewSelection = {
  acceptedItemIds: [],
  rejectedItemIds: [],
  reviewRevision: 0,
};

export type ReviewItem = {
  id: string;
  slideId?: string;
  groupId: string;
  title: string;
  op: "theme" | "insert" | "delete" | "move" | "replace";
  after?: string | null;
};

function pageOf(c: CompiledChange) {
  if (c.op === "theme") return undefined;
  return c.op === "insert" ? c.page.id : c.id;
}

function keyOf(c: CompiledChange) {
  return c.op === "theme" ? "theme" : "page:" + pageOf(c);
}

// The worker materializes final contents. Keep the position change on the
// same item, even when a later tool call also rewrote that page.
export function reviewItems({ base, groups }: Draft) {
  const items = new Map<string, ReviewItem>();
  const original = new Set(base.slides.map((s) => s.id));
  for (const group of groups) {
    for (const c of group.changes) {
      const id = keyOf(c);
      const slideId = pageOf(c);
      if (c.op === "delete" && slideId && !original.has(slideId)) {
        items.delete(id);
        continue;
      }
      const item = items.get(id) ?? {
        id,
        slideId,
        groupId: group.linkedId ?? group.id,
        title: group.title,
        op: "replace",
      };
      if (c.op === "insert" || c.op === "move") {
        item.after = c.after;
        if (item.op !== "insert") item.op = c.op;
      }
      if (c.op === "theme" || c.op === "delete") item.op = c.op;
      items.set(id, item);
    }
  }
  return [...items.values()];
}

export function validateSelection(draft: Draft, ids: string[]) {
  const keys = new Set(reviewItems(draft).map((item) => item.id));
  for (const id of ids) {
    if (!keys.delete(id)) throw Error("Unknown or duplicate review item");
  }
}

// Replay the author's order in parallel with the chosen subset. If an
// insertion depends on a skipped page, use its nearest surviving predecessor.
export function selectedGroups(draft: Draft, ids: string[]) {
  validateSelection(draft, ids);
  const chosen = new Set(ids);
  const order = draft.base.slides.map((s) => s.id);
  const present = new Set(order);
  const result: Group[] = [];
  for (const group of draft.groups) {
    const changes: CompiledChange[] = [];
    for (const c of group.changes) {
      const include = chosen.has(keyOf(c));
      if (c.op === "insert" || c.op === "move") {
        const id = c.op === "insert" ? c.page.id : c.id;
        if (c.op === "move") order.splice(order.indexOf(id), 1);
        const at = c.after === null ? 0 : order.indexOf(c.after) + 1;
        if (c.after !== null && !at) throw Error("Missing insertion point");
        order.splice(at, 0, id);
        if (include) {
          let index = at - 1;
          while (index >= 0 && !present.has(order[index]!)) index--;
          changes.push({ ...c, after: order[index] ?? null });
          present.add(id);
        }
        continue;
      }
      if (c.op === "delete") {
        order.splice(order.indexOf(c.id), 1);
        if (include) present.delete(c.id);
      }
      if (include) changes.push(c);
    }
    if (!changes.length) continue;
    const structural = changes.some((c) => "after" in c || c.op === "delete");
    result.push({
      ...group,
      changes,
      originals: group.originals.filter((s) => chosen.has("page:" + s.id)),
      order: structural ? group.order : undefined,
      themeBefore: changes.some((c) => c.op === "theme")
        ? group.themeBefore
        : undefined,
    });
  }
  return result;
}

export function workingGroups(draft: Draft, selection: ReviewSelection) {
  validateSelection(draft, [
    ...selection.acceptedItemIds,
    ...selection.rejectedItemIds,
  ]);
  const excluded = new Set(selection.rejectedItemIds);
  const ids = reviewItems(draft)
    .map((i) => i.id)
    .filter((id) => !excluded.has(id));
  return selectedGroups(draft, ids);
}

export type ParentReview = { groups: Group[]; selection: ReviewSelection };

// Rejected proposals stay available for comparison but never enter the
// model's working deck. Reattach them only after a successful follow-up.
export function continueReview(
  base: Draft["base"],
  previous: ParentReview,
  groups: Group[],
) {
  const prior = { base, groups: previous.groups };
  const before = workingGroups(prior, previous.selection);
  const current = { base, groups };
  const items = reviewItems(current);
  const received = new Set(items.map((i) => i.id));
  const rejectedItemIds = previous.selection.rejectedItemIds.filter(
    (id) => !received.has(id),
  );
  const decisions = new Set(previous.selection.acceptedItemIds);
  const oldItems = new Map(
    reviewItems({ base, groups: before }).map((i) => [i.id, i]),
  );
  const oldDeck = project(base, before);
  const next = project(base, groups);
  const acceptedItemIds = items
    .filter((item) => {
      const old = oldItems.get(item.id);
      if (
        !decisions.has(item.id) ||
        !old ||
        item.op !== old.op ||
        item.after !== old.after
      )
        return false;
      if (item.op === "theme")
        return (
          oldDeck.theme === next.theme &&
          JSON.stringify(oldDeck.customThemeData) ===
            JSON.stringify(next.customThemeData)
        );
      const samePage = (p: Draft["base"]["slides"][number]) =>
        p.id === item.slideId;
      return (
        JSON.stringify(oldDeck.slides.find(samePage)) ===
        JSON.stringify(next.slides.find(samePage))
      );
    })
    .map((i) => i.id);

  const restored = selectedGroups(prior, rejectedItemIds);
  const present = new Set(next.slides.map((s) => s.id));
  const fullOrder = project(base, previous.groups).slides.map((s) => s.id);
  const priorItems = reviewItems(prior);
  for (const group of restored) {
    for (const c of group.changes) {
      if (c.op === "insert" || c.op === "move") {
        const id = c.op === "insert" ? c.page.id : c.id;
        const position = fullOrder.indexOf(id);
        if (position >= 0)
          c.after =
            fullOrder
              .slice(0, position)
              .reverse()
              .find((s) => present.has(s)) ?? null;
        present.add(id);
      }
      if (c.op === "delete") present.delete(c.id);
    }
    const related = priorItems
      .filter((i) => i.groupId === (group.linkedId ?? group.id))
      .map((i) => i.id);
    const sibling = groups.find((g) =>
      g.changes.some((c) => related.includes(keyOf(c))),
    );
    if (sibling) group.linkedId = sibling.linkedId ?? sibling.id;
    if (groups.some((g) => g.id === group.id)) group.id = nanoid();
  }
  // Rejoin group fragments while retaining the order in which they must run.
  const combined = [...groups, ...restored];
  project(base, combined);
  return {
    groups: combined,
    selection: { acceptedItemIds, rejectedItemIds, reviewRevision: 0 },
  };
}
