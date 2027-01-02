import { slideSignature } from "@/components/notebook/presentation/editor/utils/slideSignature";
import { type PlateSlide } from "@/components/notebook/presentation/utils/parser";
import { type CompiledChange } from "@/lib/presentation/compile-changes";
import { nanoid } from "nanoid";
import { applyOperations, CardEditError } from "./card-copilot";
import { type CardOperation, type Scope } from "./copilot-contract";
import {
  getPresentationCustomization,
  getPresentationThemeCustomization,
} from "./customization";
import { type ThemeProperties, type Themes, themes } from "./themes";

export type Deck = {
  slides: PlateSlide[];
  theme: string;
  customThemeData: ThemeProperties | null;
  themeDataByTheme?: Record<string, ThemeProperties | null | undefined>;
};
export function draftBase(input: {
  slides: PlateSlide[];
  theme: string;
  customization?: unknown;
}): Deck {
  const customization = getPresentationCustomization(input.customization);
  return {
    slides: input.slides,
    theme: input.theme,
    customThemeData: getPresentationThemeCustomization(
      customization,
      input.theme,
    ),
    themeDataByTheme: customization?.themeDataByTheme,
  };
}

export type Group = {
  linkedId?: string;
  id: string;
  title: string;
  changes: CompiledChange[];
  originals: PlateSlide[];
  themeBefore?: string;
  order?: string[];
};
export type Draft = { base: Deck; groups: Group[] };
export type RenderDraft = { deck: Deck; page: PlateSlide };

// The browser chooses IDs, never the operations or their execution order.
export function selectGroups(groups: Group[], ids: string[]) {
  const wanted = new Set(ids);
  const selected = groups.filter((g) => wanted.has(g.id));
  check(wanted.size === ids.length && selected.length === ids.length);
  return selected;
}

const signature = (deck: Deck) =>
  JSON.stringify([deck.theme, deck.customThemeData, deck.themeDataByTheme]);

export function indexedCard(slide: PlateSlide, offset = 0) {
  const card = structuredClone(slide);
  const paths = new Map<string, number[]>();
  function walk(nodes: unknown[], parent: number[]) {
    nodes.forEach((node, i) => {
      if (!node || typeof node !== "object") return;
      const path = [...parent, i];
      if ("textRef" in node) delete node.textRef;
      if ("text" in node && typeof node.text === "string") {
        const textRef = "t" + (offset + paths.size + 1);
        paths.set(textRef, path);
        Object.assign(node, { textRef });
      } else if ("children" in node && Array.isArray(node.children))
        walk(node.children, path);
    });
  }
  walk(card.content, []);
  return { card, paths };
}

function check(valid: unknown): asserts valid {
  if (!valid) throw new CardEditError("copilotInvalid");
}
function edit(card: PlateSlide, item: Extract<CompiledChange, { op: "edit" }>) {
  const { paths } = indexedCard(card);
  let shifted = false;
  const edits: CardOperation[] = item.operations.map((op) => {
    if (op.op === "text") {
      check(!shifted);
      const path = paths.get(op.ref);
      check(path);
      return { op: "text", path, value: op.value };
    }
    if (op.op === "delete")
      check(!protectedContent(card.content[op.index]) && !shifted);
    if (!["text", "layout", "background", "chart"].includes(op.op))
      shifted = true;
    return op;
  });
  return applyOperations(card, edits);
}

function protectedContent(node: unknown): boolean {
  if (!node || typeof node !== "object") return false;
  if (
    "type" in node &&
    typeof node.type === "string" &&
    [
      "img",
      "excalidraw",
      "media_embed",
      "video",
      "audio",
      "file",
      "infographic",
    ].includes(node.type)
  )
    return true;
  return (
    "children" in node &&
    Array.isArray(node.children) &&
    node.children.some(protectedContent)
  );
}
function mutate(deck: Deck, item: CompiledChange) {
  const slides = deck.slides;
  const locate = (id: string) => {
    const position = slides.findIndex((s) => s.id === id);
    check(position >= 0);
    return position;
  };
  if (item.op === "theme") {
    check(Object.hasOwn(themes, item.theme));
    const previous =
      deck.theme === item.theme
        ? deck.customThemeData
        : deck.themeDataByTheme?.[item.theme];
    const source = previous ?? themes[item.theme as Themes];
    deck.theme = item.theme;
    deck.customThemeData = item.colors
      ? { ...source, colors: { ...source.colors, ...item.colors } }
      : (previous ?? null);
    return;
  }
  if (item.op === "insert" || item.op === "move") {
    const page =
      item.op === "insert"
        ? { ...item.page }
        : slides.splice(locate(item.id), 1)[0]!;
    if (item.op === "insert" && !item.prepared) {
      const anchor = slides.find((s) => s.id === item.after) ?? slides[0];
      if (anchor)
        Object.assign(page, {
          formatCategory: anchor.formatCategory,
          aspectRatio: anchor.aspectRatio,
          width: anchor.width,
        });
    }
    check(!slides.some((s) => s.id === page.id));
    slides.splice(item.after === null ? 0 : locate(item.after) + 1, 0, page);
    return;
  }
  const i = locate(item.id);
  const card = slides[i]!;
  if (item.op === "delete") {
    check(slides.length > 1);
    slides.splice(i, 1);
    return;
  }
  if (item.op === "replace") {
    check(item.page.id === item.id);
    slides[i] = item.page;
    return;
  }
  if (item.op === "edit") {
    slides[i] = edit(card, item);
    return;
  }
  const { page, index = 0, count = card.content.length } = item;
  check(!card.isImageSlide && index + count <= card.content.length);
  const content = card.content.slice();
  const removed = content.splice(index, count, ...page.content);
  // XML cannot round-trip media, canvas scenes or all editor extensions.
  check(!removed.some(protectedContent));
  if (removed.some((n) => n.type.startsWith("chart-"))) {
    for (const chart of removed.filter((n) => n.type.startsWith("chart-"))) {
      check(
        page.content.some(
          (n) =>
            n.type.startsWith("chart-") &&
            JSON.stringify(n.data) === JSON.stringify(chart.data),
        ),
      );
    }
  }
  slides[i] = {
    ...card,
    content,
    ...(page.layoutType ? { layoutType: page.layoutType } : {}),
    ...(page.rootImage
      ? { rootImage: page.rootImage }
      : card.rootImage && page.layoutType
        ? { rootImage: { ...card.rootImage, layoutType: page.layoutType } }
        : {}),
  };
}

export function project(base: Deck, groups: Group[]): Deck {
  const deck: Deck = {
    slides: base.slides.slice(),
    theme: base.theme,
    customThemeData: base.customThemeData,
    themeDataByTheme: base.themeDataByTheme,
  };
  for (const group of groups) {
    if (
      group.originals.some(
        (original) =>
          slideSignature(base.slides.find((s) => s.id === original.id)) !==
          slideSignature(original),
      ) ||
      (group.themeBefore !== undefined &&
        signature(base) !== group.themeBefore) ||
      (group.order &&
        JSON.stringify(base.slides.map((s) => s.id)) !==
          JSON.stringify(group.order))
    )
      throw new CardEditError("copilotStale");
    for (const change of group.changes) mutate(deck, change);
  }
  return deck;
}

export function targets(change: CompiledChange) {
  if (change.op === "theme") return ["theme"];
  const result = [
    "page:" + (change.op === "insert" ? change.page.id : change.id),
  ];
  // An anchor references a position, not the original page's text.
  // Structural changes of the anchor itself must still stay linked.
  if ("after" in change)
    result.push(change.after === null ? "first" : "position:" + change.after);
  if (change.op === "insert") result.push("position:" + change.page.id);
  if (change.op === "move" || change.op === "delete")
    result.push("position:" + change.id);
  return result;
}

export function stage(
  base: Deck,
  groups: Group[],
  input: Pick<Group, "title" | "changes">,
  scope: Scope,
) {
  const added = input.changes.map((c) =>
    c.op === "insert" ? { ...c, page: { ...c.page, id: nanoid() } } : c,
  );
  const keys = new Set<string>();
  for (const [i, change] of added.entries()) {
    // Inserts in one response cannot refer to IDs generated by the editor.
    // Chain consecutive inserts at the same anchor in the author's order.
    const prior = input.changes[i - 1];
    const previous = added[i - 1];
    if (change.op === "insert" && prior?.op === "insert" &&
        previous?.op === "insert" && prior.after === change.after)
      change.after = previous.page.id;
    check(
      scope.mode === "deck" ||
        ((change.op === "edit" || change.op === "rewrite") &&
          change.id === scope.slideId),
    );
    for (const k of targets(change)) keys.add(k);
  }
  const other: Group[] = [];
  const changes: CompiledChange[] = [];
  const titles = new Set<string>();
  for (const group of groups) {
    if (group.changes.some((c) => targets(c).some((k) => keys.has(k)))) {
      changes.push(...group.changes);
      titles.add(group.title);
      for (const c of group.changes) for (const k of targets(c)) keys.add(k);
    } else other.push(group);
  }
  titles.add(input.title);
  changes.push(...added);
  const group: Group = {
    id: nanoid(),
    title: keys.size === 1 ? input.title : [...titles].join(" · "),
    changes,
    originals: base.slides.filter((page) => keys.has("page:" + page.id)),
    themeBefore: keys.has("theme") ? signature(base) : undefined,
    order: changes.some((c) => ["insert", "move", "delete"].includes(c.op))
      ? base.slides.map((s) => s.id)
      : undefined,
  };
  const next = [...other, group];
  const checked = project(base, next);
  // If the last original page goes away, its replacement is required to
  // keep every selectable combination a nonempty presentation.
  if (!checked.slides.some((p) => base.slides.some((old) => old.id === p.id))) {
    const required = next.filter((g) => g.order);
    const independent = next.filter((g) => !g.order);
    const merged: Group = {
      id: nanoid(),
      title: required.map((g) => g.title).join(" · "),
      changes: required.flatMap((g) => g.changes),
      originals: required.flatMap((g) => g.originals),
      order: base.slides.map((s) => s.id),
      themeBefore: required.find((g) => g.themeBefore)?.themeBefore,
    };
    return [...independent, merged];
  }
  return next;
}
