// Keep references versioned by page. A change on another page does not
// invalidate a read, but new content on the same page always does.
export function readKey(name, args, state) {
  switch (name) {
    case "read_slide":
      return JSON.stringify([
        name,
        args.id,
        args.start ?? 0,
        args.limit ?? 20,
        state.pages.find((p) => p.id === args.id)?.revision ?? 0,
      ]);
    case "read_outline":
      return JSON.stringify([name, args.start ?? 0, state.revision]);
    case "load_skill":
      return JSON.stringify([name, args.name, args.reference ?? null]);
    case "get_component_docs":
      return JSON.stringify([
        name,
        ...new Set(args.tags.map((t) => t.toUpperCase()).sort()),
      ]);
    case "list_themes":
      return name;
  }
}

export function taskState(state, deck) {
  const pages = state.pages.map(({ id, revision, requirement, writes }) => {
    const pos = deck.slides.findIndex((s) => s.id === id);
    const record = { id, requirement, writes };
    if (pos < 0) return { ...record, removed: true };
    const blocks = deck.slides[pos].content;
    const detail = state.pages.length <= 6 || revision >= state.revision - 2;
    return {
      ...record,
      page: pos + 1,
      blockCount: blocks.length,
      blocks: blocks.slice(0, detail ? 10 : 1).map((b) => ({
        type: b.type,
        text: plainText(b).slice(0, detail ? 160 : 70),
      })),
    };
  });
  return {
    pages,
    remaining: state.remaining,
    stalledTurns: state.stalledTurns,
    lastError: state.lastError,
    ...(state.stalledTurns
      ? {
          notice:
            state.stalledTurns >= 2 &&
            state.rounds.at(-1)?.tools.some((t) => t.errorCode)
              ? "写入未通过校验。若用户未指定版式，优先用 edit_block 填写现有文本，或用 H1 和纯文本 P 简化排版。保留用户要求、范围和原内容。未成功写入不得声称已修改。"
              : "上一轮没有新进展。对照用户目标，修复明确问题或直接总结，不重复同一操作。",
        }
      : {}),
  };
}

function plainText(block) {
  if (typeof block?.text === "string") return block.text;
  return (block?.children ?? []).map(plainText).join(" ");
}

// After the initial tool response, keep useful source excerpts, not obsolete
// page nodes. The original tool results stay in the recoverable transcript.
export function rememberReference(state, call, text) {
  if (call.name === "load_skill") {
    const main = !call.arguments.reference;
    let source = main ? JSON.parse(text).instructions : text;
    if (main && call.arguments.name === "slides-author") {
      source = source
        .split("\n\n")
        .filter(
          (p) =>
            !p.startsWith("#") &&
            !p.includes("`slides ") &&
            !p.includes("scripts/") &&
            !p.includes("gamma.app/"),
        )
        .join("\n");
    }
    const key =
      call.arguments.name + "/" + (call.arguments.reference ?? "SKILL.md");
    state.references = [
      ...state.references.filter((r) => r.key !== key),
      { key, guidance: source.slice(0, 1400) },
    ].slice(-4);
  }
  if (call.name === "get_component_docs") {
    const { components } = JSON.parse(text);
    for (const [tag, rule] of Object.entries(components)) {
      state.components = [
        ...state.components.filter((c) => c.tag !== tag),
        {
          tag,
          children: rule.children,
          itemChildren: rule.itemChildren,
          childCount: rule.childCount,
          maxChildren: rule.maxChildren,
          example: rule.example?.slice(0, 350),
        },
      ].slice(-16);
    }
  }
}

// Never split a tool call/result pair. Keep the last observation and a bounded
// set of still-current page reads. An invalidated read cannot gate a fresh one.
export function projectMessages(messages, state, contextText, visible) {
  visible.clear();
  const first = messages.findIndex((m) => m.role === "assistant");
  if (first < 0) return messages;
  const prefix = messages.slice(0, first);
  const index = prefix.findIndex((m) => m.role === "user");
  if (index >= 0)
    prefix[index] = {
      ...prefix[index],
      content: [{ type: "text", text: contextText() }],
    };
  const batches = [];
  for (const m of messages.slice(first)) {
    if (m.role === "assistant") batches.push([]);
    batches.at(-1).push(m);
  }
  const kept = [];
  let remaining = 22000;
  for (let i = batches.length - 1; i >= 0; i--) {
    const batch = batches[i];
    const round = state.rounds[i];
    const calls = batch[0].content.filter((b) => b.type === "toolCall");
    const valid = calls.filter((call, j) => {
      const tool = round?.tools[j];
      return (
        tool?.ok &&
        tool.key &&
        readKey(call.name, call.arguments, state) === tool.key
      );
    });
    const last = i === batches.length - 1;
    let selected = batch;
    if (!last) {
      // A batch may mix several pages with documents. Keep complete pairs
      // only for pages which still have exactly the version we read.
      const current = valid.filter((c) => c.name === "read_slide");
      if (!current.length) continue;
      const ids = new Set(current.map((c) => c.id));
      selected = [
        { ...batch[0], content: current },
        ...batch.slice(1).filter((m) => ids.has(m.toolCallId)),
      ];
      if (selected.length !== current.length + 1) continue;
      const size = JSON.stringify(selected).length;
      if (size > remaining) continue;
      remaining -= size;
    }
    for (const call of valid)
      if (last || call.name === "read_slide")
        visible.add(readKey(call.name, call.arguments, state));
    kept.unshift(selected);
  }
  return [...prefix, ...kept.flat()];
}
