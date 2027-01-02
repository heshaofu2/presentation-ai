import { isDeepStrictEqual } from "node:util";

// No database, browser or live document handle. Only the serializable state
// survives a worker restart; the per-response conflict set starts empty.
export function createWorkspace(editor, job, state, scope, owner) {
  const {
    draftBase,
    indexedCard,
    getCanvasSummary,
    NodeApi,
    compileChanges,
    describeFailure,
    stage,
    project,
    targets,
  } = editor;
  const base = draftBase(job);
  let deck = project(base, state.groups);
  if (!state.rounds.length && !deck.slides.some((p) => p.id === scope.slideId))
    throw Error("Invalid focus");
  state.assets ??= [];
  const written = new Set();
  const offset = (id) => state.pages.find((p) => p.id === id)?.refOffset ?? 0;
  function outlineText(node) {
    if (node.type === "excalidraw") return "[画布] " + getCanvasSummary(node);
    if (node.type === "img") return "[图片] " + (node.alt || "");
    if (typeof node.text === "string") return node.text;
    return (node.children ?? []).map(outlineText).join(" ");
  }

  function modelBlock(node) {
    if (node.type === "excalidraw")
      return { type: node.type, id: node.id, labels: getCanvasSummary(node) };
    if (Array.isArray(node.children))
      node.children = node.children.map(modelBlock);
    return node;
  }

  const card = (slide) => {
    const copy = indexedCard(slide, offset(slide.id)).card;
    copy.content = copy.content.map(modelBlock);
    return copy;
  };
  // Re-number only after a shape change. Text edits and page moves keep
  // existing handles; removed nodes must never point at another text leaf.
  function nextOffset(id, before, changes, current) {
    const structural = changes.some(
      (c) =>
        c.id === id &&
        (c.op === "rewrite" ||
          (c.op === "edit" &&
            c.operations.some(
              (op) =>
                !["text", "layout", "background", "chart"].includes(op.op),
            ))),
    );
    const original = before.slides.find((s) => s.id === id);
    return (
      current + (structural && original ? indexedCard(original).paths.size : 0)
    );
  }
  function readSlide({ id, start = 0, limit = 20 }) {
    const slide = deck.slides.find((s) => s.id === id);
    if (!slide) throw Error("Unknown slide");
    const { content } = card(slide);
    return {
      id,
      start,
      total: content.length,
      content: content.slice(start, start + limit),
    };
  }
  const outline = (start, limit) =>
    deck.slides.slice(start, start + limit).map((s, i) => {
      const text = s.content
        .map((block) => {
          const value = outlineText(block).replace(/\s+/g, " ").trim();
          const empty = !value && /^(h[1-6]|p)$/.test(block.type);
          return `[${block.type}${empty ? ":empty" : ""}] ${value}`.trim();
        })
        .join("\n");
      return {
        id: s.id,
        page: i + start + 1,
        hidden: s.hidden,
        ...(s.rootImage?.url && { hasRootMedia: true }),
        summary: text.slice(0, 480),
        ...(text.length > 480 && { truncated: true }),
      };
    });
  const edit =
    (op) =>
    async ({ title, requirement, remaining, targetScope, ...input }) => {
      const commands = op === "group" ? input.changes : [{ ...input, op }];
      if (targetScope === "current" || targetScope === "lastApplied") {
        const permitted = targetScope === "current" ? [scope.slideId] : job.lastApplied?.slideIds;
        if (!permitted?.length || permitted.some(id => !deck.slides.some(s=>s.id === id))) {
          throw Error("Requested slides no longer available. Ask which slides to edit.");
        }
        for (const change of commands) {
          const target = change.op === "insert" ? change.after : change.id;
          if (!permitted.includes(target)) throw Error("Outside the requested slides. Ask for clarification.");
        }
      }
      // Local probes have no authenticated asset store.
      if (
        !owner &&
        commands.some((c) => c.xml && /<(?:IMG|IMAGE)\b/i.test(c.xml))
      )
        throw Error("No image uploads in this probe");
      const assets = new Set();
      let changes;
      try {
        changes = await compileChanges(
          commands,
          scope,
          owner ?? "p0-local-only",
          assets,
        );
      } catch (e) {
        throw Error(describeFailure(e));
      }
      // The calls in one response share input. Only successful writes
      // reserve resources; distinct pages can always advance together.
      const keys = changes.flatMap(targets);
      if (keys.some((k) => written.has(k)))
        throw Error(
          "OVERLAP: this response already changed the same target. Review the draft before editing it again.",
        );
      for (const c of changes) {
        if (c.op !== "edit") continue;
        const start = offset(c.id);
        for (const op of c.operations) {
          if (op.op !== "text") continue;
          const index = Number(op.ref.slice(1)) - start;
          if (!/^t[1-9]\d*$/.test(op.ref) || index < 1)
            throw Error("Unknown textRef. Read the current page.");
          op.ref = "t" + index;
        }
      }
      const next = stage(base, state.groups, { title, changes }, scope);
      const candidate = project(base, next);
      if (isDeepStrictEqual(candidate, deck)) throw Error("No change");
      // stage assigns the final page ID. Keep that ID in feedback, the
      // checkpoint and the accepted document, including after page moves.
      const latest = next.at(-1);
      const touched = latest.changes
        .slice(-changes.length)
        .filter((c) => c.op !== "theme")
        .map((c) => (c.op === "insert" ? c.page.id : c.id));
      const before = deck;
      for (const key of keys) written.add(key);
      state.assets = [...new Set([...state.assets, ...assets])];
      state.groups = next;
      deck = candidate;
      state.revision++;
      state.remaining = remaining ?? null;
      const changed = [...new Set(touched)].map((id) => {
        const previous = state.pages.find((p) => p.id === id);
        state.pages = state.pages.filter((p) => p.id !== id);
        state.pages.push({
          id,
          revision: state.revision,
          refOffset: nextOffset(id, before, changes, previous?.refOffset ?? 0),
          requirement: requirement ?? title,
          writes: (previous?.writes ?? 0) + 1,
        });
        const pos = deck.slides.findIndex((s) => s.id === id);
        if (pos < 0) return { id, deleted: true };
        const card = deck.slides[pos];
        return {
          id,
          page: pos + 1,
          ...(touched.length <= 3
            ? {
                blocks: card.content.slice(0, 10).map((b) => ({
                  type: b.type,
                  text: NodeApi.string(b).slice(0, 160),
                })),
              }
            : {}),
          textRefs: [...indexedCard(card, offset(id)).paths.keys()].slice(
            0,
            100,
          ),
          heading: card.content[0]
            ? NodeApi.string(card.content[0]).slice(0, 130)
            : "",
        };
      });
      return {
        ok: true,
        remaining: state.remaining,
        theme: deck.theme,
        total: deck.slides.length,
        changed,
        applied: title,
      };
    };

  // Only the final content of each affected slide crosses into review.
  // Keep structural dependencies and group IDs for selection and conflict checks.
  function finish() {
    if (state.status !== "completed") return;
    const finalPages = new Map(deck.slides.map((page) => [page.id, page]));
    const groups = state.groups.map((group) => {
      const materialized = new Set();
      const changes = [];
      for (const c of group.changes) {
        if (c.op === "insert") {
          const final = finalPages.get(c.page.id);
          changes.push(final ? { ...c, page: final, prepared: true } : c);
          materialized.add(c.page.id);
        } else if (
          c.op === "edit" ||
          c.op === "rewrite" ||
          c.op === "replace"
        ) {
          const final = finalPages.get(c.id);
          if (final && !materialized.has(c.id)) {
            changes.push({ op: "replace", id: c.id, page: final });
            materialized.add(c.id);
          }
        } else changes.push(c);
      }
      return { ...group, changes };
    });
    const result = project(base, groups);
    if (!isDeepStrictEqual(deck, result))
      throw Error("Draft integrity failure");
    const serialized = state.assets.length ? JSON.stringify(groups) : "";
    return {
      groups,
      page: finalPages.get(scope.slideId),
      assets: state.assets.filter((id) => serialized.includes("/" + id)),
    };
  }
  return {
    get deck() {
      return deck;
    },
    card,
    readSlide,
    outline,
    edit,
    endTurn: () => written.clear(),
    finish,
  };
}
