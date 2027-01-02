import { type PlateSlide } from "@/components/notebook/presentation/utils/parser";
import { env } from "@/env";
import { cloudModel } from "@/lib/ai/cloud-model";
import {
  chat,
  selection,
  type ChatMessage,
} from "@/lib/presentation/copilot-contract";
import {
  draftBase,
  project,
  selectGroups,
  type Deck,
  type Group,
} from "@/lib/presentation/copilot-draft";
import {
  emptySelection,
  reviewItems,
  selectedGroups,
  validateSelection,
  workingGroups,
  type ParentReview,
  type ReviewSelection,
} from "@/lib/presentation/copilot-review";
import { getPresentationCustomization } from "@/lib/presentation/customization";
import { aiForbidden, auth } from "@/server/auth";
import { db } from "@/server/db";
import { savePresentationVersion } from "@/server/presentation-save";
import { readBoundedBody } from "@/server/slide-request";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { pin } from "./copilot-plugin";

const groupIds = z.array(z.string().min(1).max(100)).max(256);
const itemIds = z.array(z.string().min(1).max(200)).max(512);
const reviewFields = {
  acceptedItemIds: itemIds.optional(),
  rejectedItemIds: itemIds.optional(),
  reviewRevision: z.number().int().nonnegative().optional(),
};
const choice = z
  .object({
    groupIds: groupIds.optional(),
    ...reviewFields,
    baseVersion: z.string().datetime().optional(),
  })
  .strict();

const start = z
  .object({
    id: z.string().uuid(),
    documentId: z.string().min(1).max(180),
    slideId: z.string().min(1).max(180),
    parentId: z.string().uuid().optional(),
    appliedRunId: z.string().uuid().optional(),
    mode: z.enum(["slide", "deck"]).default("slide"),
    groupIds: groupIds.optional(),
    ...reviewFields,
    baseVersion: z.string().datetime(),
    prompt: z.string().trim().min(1).max(4000),
    operation: z.enum(["conversation", "rewrite", "layout"]),
    selection: selection.nullish(),
    history: z.array(chat).max(8),
  })
  .strict();
type Snapshot = {
  slides: PlateSlide[];
  page: number;
  theme: string;
  customization: unknown;
  prompt: string;
  history: ChatMessage[];
  selection?: unknown;
  operation: string;
};
type Output = {
  groups: Group[];
  answer: string;
  selectionState?: ReviewSelection;
};
type AppliedPages = { slideIds: string[]; deletedIds: string[] };
type Receipt = {
  groupIds?: string[];
  acceptedItemIds?: string[];
  appliedPages?: AppliedPages;
  reviewRevision?: number;
};

function reviewChoice(input: z.infer<typeof choice>): ReviewSelection | null {
  if (
    !input.acceptedItemIds ||
    input.reviewRevision === undefined ||
    input.groupIds
  )
    return null;
  return {
    acceptedItemIds: [...input.acceptedItemIds].sort(),
    rejectedItemIds: [...(input.rejectedItemIds ?? [])].sort(),
    reviewRevision: input.reviewRevision,
  };
}
function hasReviewFields(input: z.infer<typeof choice>) {
  return (
    input.acceptedItemIds !== undefined ||
    input.rejectedItemIds !== undefined ||
    input.reviewRevision !== undefined
  );
}
export const fail = (status = 409) => new Response(null, { status });
const json = (value: unknown) =>
  Response.json(value, { headers: { "Cache-Control": "no-store" } });
export async function identify(req: Request) {
  const session = await auth();
  if (!session?.user.id) return fail(401);
  if (!session.user.aiEnabled) return aiForbidden();
  if (
    req.headers.get("sec-fetch-site") === "cross-site" ||
    (req.method === "POST" &&
      !req.headers.get("content-type")?.startsWith("application/json"))
  )
    return fail(400);
  return session.user.id;
}
export function accessible(ownerId: string) {
  return {
    ownerId,
    expiresAt: { gt: new Date() },
    document: { userId: ownerId, trashExpiresAt: null },
  };
}
const fields = {
  editedAt: true,
  title: true,
  presentation: {
    select: { theme: true, language: true, content: true, customization: true },
  },
} as const;
type DocumentVersion = {
  title: string;
  presentation: {
    theme: string;
    language: string | null;
    content: unknown;
    customization: unknown;
  } | null;
};
// Hydrating a document can advance editedAt without changing any input.
// Only allow the new version when the actual model inputs are identical.
function sameBase(raw: unknown, doc: DocumentVersion) {
  const base = raw as Snapshot & {
    title: string;
    language: string | null;
    customization: unknown;
  };
  const p = doc.presentation;
  return (
    !!p &&
    doc.title === base.title &&
    p.language === base.language &&
    p.theme === base.theme &&
    isDeepStrictEqual(p.customization, base.customization) &&
    isDeepStrictEqual((p.content as Snapshot).slides, base.slides)
  );
}

export async function enqueue(req: Request, ownerId: string) {
  if (!cloudModel(env).apiKey) return fail(503);
  const raw = await readBoundedBody(req, 192000);
  if (!raw) return fail(413);
  let payload: unknown;
  try {
    payload = JSON.parse(raw.toString());
  } catch {
    return fail(400);
  }
  const parsed = start.safeParse(payload);
  if (!parsed.success) return fail(400);
  const input = parsed.data;
  const {
    id,
    documentId,
    slideId,
    parentId,
    mode,
    baseVersion,
    prompt,
    selection,
    operation,
    history,
  } = input;
  const fingerprint = createHash("sha256")
    .update(JSON.stringify(input))
    .digest("hex");
  return db.$transaction(async (tx) => {
    // Use the same lock order as apply: task, then document.
    if (parentId) {
      await tx.$queryRaw`SELECT id FROM "CopilotRun" WHERE id=${parentId} AND "ownerId"=${ownerId} FOR UPDATE`;
    }
    // Serialize submissions for one document. The model never holds this lock.
    await tx.$queryRaw`SELECT id FROM "BaseDocument" WHERE id=${documentId} AND "userId"=${ownerId} FOR UPDATE`;
    const doc = await tx.baseDocument.findFirst({
      where: {
        id: documentId,
        userId: ownerId,
        type: "PRESENTATION",
        trashExpiresAt: null,
      },
      select: fields,
    });
    if (!doc?.presentation) return fail(404);
    const accepted = () =>
      Response.json(
        { id },
        { status: 202, headers: { "Cache-Control": "no-store" } },
      );
    const existing = await tx.copilotRun.findUnique({
      where: { id },
      select: { ownerId: true, fingerprint: true },
    });
    if (existing)
      return existing.ownerId === ownerId &&
        existing.fingerprint === fingerprint
        ? accepted()
        : fail();
    if (doc.editedAt.toISOString() !== baseVersion) return fail();
    const p = doc.presentation;
    const { slides } = p.content as unknown as { slides: PlateSlide[] };
    if (
      !Array.isArray(slides) ||
      new Set(slides.map((s) => s.id)).size !== slides.length
    )
      return fail();
    if (input.groupIds && (!parentId || mode !== "deck")) return fail(400);
    const decisions = reviewChoice(input);
    if (hasReviewFields(input) && (!decisions || !parentId || mode !== "deck"))
      return fail(400);
    let previousReview: ParentReview | undefined;
    let lastApplied: AppliedPages | undefined;
    if (input.appliedRunId) {
      const receipt = await tx.copilotRun.findFirst({
        where: {
          ...accessible(ownerId),
          documentId,
          id: input.appliedRunId,
          status: "applied",
        },
        select: { result: true },
      });
      if (!receipt?.result) return fail();
      lastApplied = (receipt.result as unknown as Receipt).appliedPages;
    }
    let groups: Group[] = [];
    if (parentId) {
      const parent = await tx.copilotRun.findFirst({
        where: {
          ...accessible(ownerId),
          id: parentId,
          documentId,
          mode,
          ...(mode === "slide" ? { slideId } : {}),
          status: "review",
        },
      });
      if (!parent || !sameBase(parent.snapshot, doc)) return fail();
      const output = parent.result as unknown as Output;
      const offered = output.groups;
      if (mode === "deck" && !input.groupIds && !decisions) return fail(400);
      if (
        decisions &&
        decisions.reviewRevision !==
          (output.selectionState?.reviewRevision ?? 0)
      )
        return fail();
      try {
        if (decisions) {
          previousReview = { groups: offered, selection: decisions };
          groups = workingGroups(
            {
              base: draftBase(parent.snapshot as unknown as Snapshot),
              groups: offered,
            },
            decisions,
          );
        } else
          groups = input.groupIds
            ? selectGroups(offered, input.groupIds)
            : offered;
      } catch {
        return fail(400);
      }
    }
    const active = await tx.copilotRun.findFirst({
      where: {
        ownerId,
        documentId,
        status: { in: ["queued", "running"] },
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    });
    if (active) return Response.json({ busy: true }, { status: 409 });
    const base = draftBase({
      slides,
      theme: p.theme,
      customization: p.customization,
    });
    // A follow-up may target a page that exists only in the selected draft.
    let page: number;
    try {
      page =
        project(base, groups).slides.findIndex((s) => s.id === slideId) + 1;
    } catch {
      return fail(400);
    }
    if (!page) return fail();
    const registry = process.env.COPILOT_PLUGIN_DIR;
    const plugin = registry ? await pin(registry).catch(() => null) : undefined;
    if (plugin === null) return fail(503);
    const snapshot = {
      plugin,
      previousReview,
      lastApplied,
      slides,
      page,
      theme: p.theme,
      language: p.language,
      customization: p.customization,
      title: doc.title,
      prompt,
      selection,
      history,
      operation,
      groups,
    };
    await tx.copilotRun.create({
      data: {
        id,
        documentId,
        ownerId,
        slideId,
        mode,
        parentId,
        baseVersion: doc.editedAt,
        fingerprint,
        snapshot: JSON.parse(JSON.stringify(snapshot)),
        expiresAt: new Date(Date.now() + 7 * 86400000),
      },
    });
    return accepted();
  });
}

export async function readRun(ownerId: string, id: string) {
  const run = await db.copilotRun.findFirst({
    where: { ...accessible(ownerId), id },
    select: {
      id: true,
      status: true,
      documentId: true,
      slideId: true,
      mode: true,
      baseVersion: true,
      progress: true,
      appliedAt: true,
    },
  });
  if (!run) return;
  if (!["review", "answered", "failed"].includes(run.status)) return run;
  const finished = await db.copilotRun.findFirst({
    where: { ...accessible(ownerId), id, status: run.status },
    select: { snapshot: true, result: true },
  });
  if (!finished) return;
  const { history, prompt, page, selection } =
    finished.snapshot as unknown as Snapshot;
  return {
    ...run,
    history,
    prompt,
    page,
    selection,
    ...(run.status === "review"
      ? { base: draftBase(finished.snapshot as unknown as Snapshot) }
      : {}),
    ...(finished.result as unknown as Output),
  };
}

// Keep the other theme overrides, media settings and presentation metadata.
function themePatch(snapshot: Snapshot, deck: Deck) {
  const { themeData: _legacy, ...rest } =
    getPresentationCustomization(snapshot.customization) ?? {};
  return {
    theme: deck.theme,
    customization: {
      ...rest,
      themeSource: "selected",
      themeDataByTheme: {
        ...rest.themeDataByTheme,
        ...(deck.customThemeData ? { [deck.theme]: deck.customThemeData } : {}),
      },
    },
  };
}
export async function decide(
  req: Request,
  ownerId: string,
  id: string,
  action: string,
) {
  if (!["apply", "discard", "cancel", "keep"].includes(action))
    return fail(404);
  const raw = await readBoundedBody(req, 192000);
  if (!raw) return fail(413);
  let input: z.infer<typeof choice>;
  try {
    input = choice.parse(JSON.parse(raw.toString()));
  } catch {
    return fail(400);
  }
  const decisions = reviewChoice(input);
  if (
    hasReviewFields(input) &&
    (!decisions || !["apply", "keep"].includes(action))
  )
    return fail(400);
  if (action === "keep" && !decisions) return fail(400);
  if (
    action === "apply" &&
    (input.rejectedItemIds || (decisions && !decisions.acceptedItemIds.length))
  )
    return fail(400);
  const ids = input.groupIds?.slice().sort();
  if (ids && (!ids.length || new Set(ids).size !== ids.length))
    return fail(400);
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "CopilotRun" WHERE id=${id} AND "ownerId"=${ownerId} FOR UPDATE`;
    const row = await tx.copilotRun.findFirst({
      where: { ...accessible(ownerId), id },
    });
    if (!row) return fail(404);
    const whole = row.mode === "deck";
    if (
      action === "apply" &&
      (whole
        ? (!ids && !decisions) || !input.baseVersion
        : !!ids || !!decisions)
    )
      return fail(400);
    if (action === "apply" && row.status === "applied") {
      const receipt = row.result as unknown as Receipt;
      if (
        !isDeepStrictEqual(receipt.groupIds, ids) ||
        !isDeepStrictEqual(
          receipt.acceptedItemIds,
          decisions?.acceptedItemIds,
        ) ||
        receipt.reviewRevision !== decisions?.reviewRevision
      )
        return fail();
      const doc = await tx.baseDocument.findUnique({
        where: { id: row.documentId },
        select: fields,
      });
      if (
        !doc?.presentation ||
        doc.editedAt.getTime() !== row.appliedAt?.getTime()
      )
        return fail();
      const p = doc.presentation;
      return json({
        version: row.appliedAt,
        appliedPages: receipt.appliedPages,
        ...(whole
          ? {
              deck: draftBase({
                slides: (p.content as unknown as Snapshot).slides,
                theme: p.theme,
                customization: p.customization,
              }),
            }
          : {}),
      });
    }
    if (
      row.status === "review" &&
      (await tx.copilotRun.count({
        where: { parentId: id, status: { in: ["queued", "running"] } },
      }))
    )
      return fail();
    if (action === "cancel" || action === "discard") {
      const status = action === "cancel" ? "cancelled" : "discarded";
      if (row.status === status) return json({ status });
      const valid =
        action === "cancel"
          ? ["queued", "running"]
          : ["review", "answered", "failed"];
      if (!valid.includes(row.status)) return fail();
      await tx.copilotRun.update({
        where: { id },
        data: {
          status,
          snapshot: {},
          result: {},
          checkpoint: {},
          lease: null,
          leaseUntil: null,
        },
      });
      return json({ status });
    }
    if (row.status !== "review") return fail();
    const snapshot = row.snapshot as unknown as Snapshot;
    const output = row.result as unknown as Output;
    const offered = output.groups;
    if (decisions) {
      if (!whole) return fail(400);
      const current = output.selectionState ?? emptySelection;
      if (action === "keep") {
        try {
          validateSelection({ base: draftBase(snapshot), groups: offered }, [
            ...decisions.acceptedItemIds,
            ...decisions.rejectedItemIds,
          ]);
        } catch {
          return fail(400);
        }
        const selectionState = {
          ...decisions,
          reviewRevision: decisions.reviewRevision + 1,
        };
        if (isDeepStrictEqual(selectionState, current))
          return json({ selectionState });
        if (current.reviewRevision !== decisions.reviewRevision) return fail();
        await tx.copilotRun.update({
          where: { id },
          data: {
            result: JSON.parse(JSON.stringify({ ...output, selectionState })),
          },
        });
        return json({ selectionState });
      }
      if (decisions.reviewRevision !== current.reviewRevision) return fail();
    }
    let groups: Group[];
    try {
      groups = decisions
        ? selectedGroups(
            { base: draftBase(snapshot), groups: offered },
            decisions.acceptedItemIds,
          )
        : ids
          ? selectGroups(offered, ids)
          : offered;
    } catch {
      return fail(400);
    }
    if (
      !groups.length ||
      (!whole &&
        groups.some((g) =>
          g.changes.some(
            (c) =>
              !(c.op === "edit" || c.op === "rewrite" || c.op === "replace") ||
              c.id !== row.slideId,
          ),
        ))
    )
      return fail();
    const doc = await tx.baseDocument.findUnique({
      where: { id: row.documentId },
      select: fields,
    });
    if (!doc?.presentation) return fail(404);
    const p = doc.presentation;
    const current = draftBase({
      slides: (p.content as unknown as Snapshot).slides,
      theme: p.theme,
      customization: p.customization,
    });
    // A known version may include newer edits on other pages. Recheck the
    // selected original pages, ordering and theme against that exact version.
    if (whole) {
      if (
        input.baseVersion !== doc.editedAt.toISOString() ||
        !sameBase({ ...snapshot, slides: current.slides }, doc)
      )
        return fail();
    } else if (!sameBase(snapshot, doc)) return fail();
    let draft: Deck;
    try {
      draft = project(current, groups);
    } catch {
      return fail();
    }
    const themed = groups.some((g) => g.changes.some((c) => c.op === "theme"));
    const changesSlides = groups.some((g) =>
      g.changes.some((c) => c.op !== "theme"),
    );
    const items = reviewItems({ base: current, groups });
    const changed = new Set(items.map((i) => i.slideId));
    const appliedPages = {
      slideIds: draft.slides.filter((s) => changed.has(s.id)).map((s) => s.id),
      deletedIds: current.slides
        .filter(
          (s) => changed.has(s.id) && !draft.slides.some((p) => p.id === s.id),
        )
        .map((s) => s.id),
    };
    const record = {
      groupIds: ids,
      acceptedItemIds: decisions?.acceptedItemIds,
      reviewRevision: decisions?.reviewRevision,
      appliedPages,
    };
    const receipt = await savePresentationVersion(
      row.documentId,
      ownerId,
      doc.editedAt.toISOString(),
      id,
      { copilotRun: id, ...record },
      () => ({
        ...(changesSlides ? { content: { slides: draft.slides } } : {}),
        ...(themed ? themePatch(snapshot, draft) : {}),
      }),
      tx,
    );
    if (!("version" in receipt) || !receipt.version)
      return fail(receipt.status);
    await tx.copilotRun.update({
      where: { id },
      data: {
        status: "applied",
        appliedAt: receipt.version,
        snapshot: {},
        result: JSON.parse(JSON.stringify(record)),
      },
    });
    return json({
      version: receipt.version,
      appliedPages,
      ...(whole ? { deck: draft } : {}),
    });
  });
}
