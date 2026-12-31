"use client";

import { usePresentationState } from "@/states/presentation-state";
import { type PresentationPatch } from "./save-types";

type Patch = Omit<PresentationPatch, "id">;
type Request = { expected: string; requestId: string; patch: Patch };
type Journal = { version: string; flight?: Request; next?: Patch };
type Result = { success: boolean; message: string };
type Status = "idle" | "saving" | "saved" | "error" | "conflict" | "login";
type Session = {
  id: string;
  key: string;
  backupKey: string;
  journal: Journal;
  blocked: boolean;
  otherDraft?: { key: string; data: Journal };
  timer?: ReturnType<typeof setTimeout>;
  running?: Promise<Result>;
  retry: number;
  queuedAt?: number;
  storageFailed?: boolean;
};
const sessions = new Map<string, Session>();
const draftListeners = new Set<() => void>();
export function subscribeDrafts(listener: () => void) {
  draftListeners.add(listener);
  return () => {
    draftListeners.delete(listener);
  };
}

const ok = { success: true, message: "Saved" };
const conflict = {
  success: false,
  message: "文稿已在其他页面更新，请刷新后继续编辑。",
};

function status(s: Session, value: Status) {
  const state = usePresentationState.getState();
  if (state.currentPresentationId === s.id) state.setSavingStatus(value);
}

function persist(s: Session) {
  // The tab copy handles refresh. The persistent copy also survives closing the tab.
  try {
    if (s.journal.flight || s.journal.next) {
      const data = JSON.stringify(s.journal);
      sessionStorage.setItem(s.key, data);
      localStorage.setItem(s.backupKey, data);
    } else {
      sessionStorage.removeItem(s.key);
      localStorage.removeItem(s.backupKey);
    }
    s.storageFailed = false;
    return true;
  } catch {
    s.storageFailed = true;
    status(s, "error");
    return false;
  }
}

function schedule(s: Session, delay: number) {
  clearTimeout(s.timer);
  s.timer = setTimeout(() => {
    void flush(s);
  }, delay);
}

async function drain(s: Session): Promise<Result> {
  while (!s.blocked && (s.journal.flight || s.journal.next)) {
    if (!s.journal.flight) {
      s.journal.flight = {
        requestId: crypto.randomUUID(),
        expected: s.journal.version,
        patch: s.journal.next!,
      };
      delete s.journal.next;
      s.queuedAt = undefined;
      persist(s);
    }
    const flight = s.journal.flight;
    status(s, "saving");
    try {
      const reply = await fetch(
        `/api/presentation/${encodeURIComponent(s.id)}/save`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(flight),
          signal: AbortSignal.timeout(20000),
        },
      );
      if (reply.status === 409) {
        s.blocked = true;
        status(s, "conflict");
        return conflict;
      }
      if (
        reply.status === 401 ||
        reply.status === 403 ||
        reply.status === 400
      ) {
        status(s, reply.status === 401 ? "login" : "error");
        return { success: false, message: (await reply.json()).message };
      }
      if (!reply.ok) throw new Error("Save failed");
      const receipt = (await reply.json()) as {
        version: string;
        current: string;
      };
      if (!receipt.version || !receipt.current)
        throw new Error("Missing save acknowledgement");
      if (receipt.current !== receipt.version) {
        s.blocked = true;
        status(s, "conflict");
        return conflict;
      }
      s.journal.version = receipt.version;
      delete s.journal.flight;
      s.retry = 0;
      persist(s);
    } catch {
      status(s, "error");
      schedule(s, Math.min(30000, 1000 * 2 ** Math.min(s.retry++, 5)));
      return { success: false, message: "未保存，连接恢复后将重试。" };
    }
  }
  status(s, s.blocked ? "conflict" : "saved");
  return s.blocked ? conflict : ok;
}

function flush(s: Session) {
  clearTimeout(s.timer);
  s.running ??= drain(s).finally(() => {
    s.running = undefined;
  });
  return s.running;
}

export function openSaveSession(
  doc: { id: string; userId: string; editedAt: Date | string },
  reset = false,
) {
  const existing = sessions.get(doc.id);
  if (
    existing &&
    existing.key === `presentation-draft:${doc.userId}:${doc.id}` &&
    (!reset ||
      existing.running ||
      existing.journal.next ||
      existing.journal.flight)
  )
    return existing;
  const key = `presentation-draft:${doc.userId}:${doc.id}`;
  const version = new Date(doc.editedAt).toISOString();
  let journal: Journal = { version };
  try {
    const saved = sessionStorage.getItem(key);
    if (saved) journal = JSON.parse(saved) as Journal;
  } catch {
    /* A disabled storage area still allows online saves. */
  }
  let backupKey =
    existing?.key === key
      ? existing.backupKey
      : key + ":" + crypto.randomUUID();
  let otherDraft: Session["otherDraft"];
  try {
    const pointer = sessionStorage.getItem(key + ":pointer");
    const navigation = performance.getEntriesByType("navigation")[0] as
      | PerformanceNavigationTiming
      | undefined;
    if (pointer && navigation?.type === "reload") backupKey = pointer;
    sessionStorage.setItem(key + ":pointer", backupKey);
    for (const k of Object.keys(localStorage)) {
      if (!k.startsWith(key + ":") || k === backupKey) continue;
      const data = JSON.parse(localStorage.getItem(k)!) as Journal;
      if (
        data?.version &&
        (data.flight || data.next) &&
        (!otherDraft || data.version >= otherDraft.data.version)
      )
        otherDraft = { key: k, data };
    }
  } catch {
    /* Online editing remains available when browser storage is disabled. */
  }
  const session: Session = {
    id: doc.id,
    key,
    backupKey,
    otherDraft,
    journal,
    blocked: false,
    retry: 0,
  };
  sessions.set(doc.id, session);
  for (const listener of draftListeners) listener();
  if (journal.next || journal.flight) {
    // A lost acknowledgement can be replayed safely using the original request ID.
    session.blocked = journal.version !== version && !journal.flight;
    if (!session.blocked) schedule(session, 0);
    status(session, session.blocked ? "conflict" : "saving");
  }
  return session;
}

function draftPatch(id: string) {
  const s = sessions.get(id);
  if (!s || s.blocked) return {};
  return { ...s.journal.flight?.patch, ...s.journal.next };
}

export function recoveredDraft(id: string) {
  const s = sessions.get(id);
  if (!s) return "";
  if (s.blocked && (s.journal.flight || s.journal.next))
    return JSON.stringify(
      { ...s.journal.flight?.patch, ...s.journal.next },
      null,
      2,
    );
  const other = s.otherDraft?.data;
  try {
    return (
      sessionStorage.getItem(s.key + ":conflict") ||
      (other
        ? JSON.stringify({ ...other.flight?.patch, ...other.next }, null, 2)
        : "")
    );
  } catch {
    return "";
  }
}

export function reloadLatest(id: string) {
  const s = sessions.get(id);
  if (s && (s.journal.next || s.journal.flight)) {
    sessionStorage.setItem(
      s.key + ":conflict",
      JSON.stringify(
        { ...s.journal.flight?.patch, ...s.journal.next },
        null,
        2,
      ),
    );
    sessionStorage.removeItem(s.key);
  }
  location.reload();
}

// Hand the worker a confirmed base, without creating an empty revision.
export async function confirmedVersion(id: string) {
  const s = sessions.get(id);
  if (!s || s.blocked) return;
  if (s.running || s.journal.flight || s.journal.next) await flush(s);
  if (!s.blocked && !s.journal.flight && !s.journal.next) return s.journal.version;
}

export function acceptSavedVersion(id: string, expected: string, version: string) {
  const s = sessions.get(id);
  if (!s || s.blocked || s.running || s.journal.flight || s.journal.next || s.journal.version !== expected) return false;
  s.journal.version = version;
  status(s, "saved");
  return true;
}

export function retrySave(id: string) {
  const s = sessions.get(id);
  if (s) return flush(s);
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", (event) => {
    if (
      [...sessions.values()].some(
        (s) => s.storageFailed && (s.journal.flight || s.journal.next),
      )
    )
      event.preventDefault();
  });
  window.addEventListener("online", () => {
    for (const s of sessions.values())
      if (!s.blocked && (s.journal.flight || s.journal.next)) void flush(s);
  });
}

export function updatePresentation(
  { id, ...patch }: PresentationPatch,
  delay = 0,
): Promise<Result> {
  const s = sessions.get(id);
  if (!s)
    return Promise.resolve({ success: false, message: "请刷新后再编辑。" });
  if (s.blocked) return Promise.resolve(conflict);
  // Freeze mutable editor nodes at the moment the edit was made.
  s.journal.next = {
    ...s.journal.next,
    ...(JSON.parse(JSON.stringify(patch)) as Patch),
  };
  const durable = persist(s);
  if (durable) status(s, "saving");
  if (delay && durable) {
    s.queuedAt ??= Date.now();
    schedule(
      s,
      Math.max(0, Math.min(delay, s.queuedAt + 2 * delay - Date.now())),
    );
    return Promise.resolve({ success: false, message: "等待保存" });
  }
  return flush(s);
}

export function activateSaveSession(id: string) {
  const s = sessions.get(id);
  if (s)
    status(
      s,
      s.blocked
        ? "conflict"
        : s.running || s.journal.flight || s.journal.next
          ? "saving"
          : "idle",
    );
}

export async function renameFromList(
  id: string,
  title: string,
  editedAt: Date,
  userId: string,
) {
  openSaveSession({ id, userId, editedAt }, true);
  return updatePresentation({ id, title });
}

export function canResumeDraft(id: string) {
  const s = sessions.get(id);
  return (
    !!s?.otherDraft &&
    !sessionStorage.getItem(s.key + ":conflict") &&
    !s.blocked &&
    !s.journal.flight &&
    !s.journal.next &&
    s.otherDraft.data.version === s.journal.version
  );
}

export function resumeDraft(id: string) {
  const s = sessions.get(id);
  if (!s?.otherDraft || !canResumeDraft(id)) return;
  s.journal = structuredClone(s.otherDraft.data);
  if (persist(s)) location.reload();
}

type LoadedDocument = NonNullable<
  Awaited<
    ReturnType<
      typeof import("@/app/_actions/notebook/presentation/presentationActions").getPresentation
    >
  >["presentation"]
>;
export function hydrateForEditing(doc: LoadedDocument & { canEdit: boolean }) {
  if (!doc.canEdit || !doc.presentation) return doc;
  openSaveSession(doc, true);
  const { title, ...draft } = draftPatch(doc.id);
  return {
    ...doc,
    title: title ?? doc.title,
    presentation: Object.assign({ ...doc.presentation }, draft),
  };
}
