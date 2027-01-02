import { CardEditError } from "@/lib/presentation/card-copilot";
import { type CardEditRequest } from "@/lib/presentation/card-edit-contract";
import { type ChatMessage } from "@/lib/presentation/copilot-contract";
import { type Deck, type Group } from "@/lib/presentation/copilot-draft";
import { type ReviewSelection } from "@/lib/presentation/copilot-review";
import { confirmedVersion } from "@/lib/presentation/save-client";

const url = "/api/copilot/runs";
export type RunSummary = {
  id: string;
  slideId: string;
  mode: "deck" | "slide";
  status: string;
};
type Progress = {
  turn?: number;
  plugin?: string | null;
  tool?: string;
  skills: string[];
  stopReason?: string;
  errorCode?: string;
};
export type CopilotRun = RunSummary & {
  baseVersion: string;
  progress?: Progress;
  prompt: string;
  page: number;
  history: ChatMessage[];
  answer: string;
  groups: Group[];
  selectionState?: ReviewSelection;
  base: Deck;
  selection: CardEditRequest["selection"];
};
async function post(path: string, data: unknown, signal?: AbortSignal) {
  const send = () =>
    fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
      signal,
    });
  // The run ID is also the idempotency key for a lost acknowledgement.
  let res;
  try {
    res = await send();
  } catch (e) {
    if (signal?.aborted) throw e;
    res = await send();
  }
  if (res.status === 409) {
    if ((await res.json().catch(() => null))?.busy)
      throw new Error("copilotBusy");
    throw new CardEditError("copilotStale");
  }
  if (!res.ok) throw Error("Copilot request failed");
  return res.json();
}

export function changeRun(
  id: string,
  action: "apply" | "discard" | "cancel" | "keep",
  choice?:
    | ReviewSelection
    | {
        acceptedItemIds: string[];
        reviewRevision: number;
        baseVersion: string;
      },
): Promise<{ version: string; deck?: Deck }> {
  return post(`${url}/${id}/${action}`, choice ?? {});
}

export async function pendingRuns(
  documentId: string,
  signal: AbortSignal,
): Promise<RunSummary[]> {
  const res = await fetch(
    url + "?documentId=" + encodeURIComponent(documentId),
    { signal },
  );
  if (!res.ok) throw Error("Unavailable");
  return res.json();
}

function observe(
  path: string,
  signal: AbortSignal,
  progress: (p?: Progress) => void,
) {
  return new Promise<void>((resolve) => {
    const stream = new EventSource(path);
    const timer = setTimeout(stop, 32000);
    function stop() {
      stream.close();
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
      resolve();
    }
    signal.addEventListener("abort", stop, { once: true });
    stream.onmessage = (e) => {
      const event = JSON.parse(e.data);
      if (event.status === "finished") stop();
      else progress(event.progress);
    };
    stream.onerror = stop;
    if (signal.aborted) stop();
  });
}

export async function runCopilot(
  documentId: string,
  request: CardEditRequest,
  history: ChatMessage[],
  parent: CopilotRun | undefined,
  decisions: ReviewSelection,
  appliedRunId: string | undefined,
  signal: AbortSignal,
  progress: (p?: Progress) => void,
): Promise<CopilotRun> {
  if (!request.resume) {
    const baseVersion = await confirmedVersion(documentId);
    if (!baseVersion) throw new CardEditError("copilotStale");
    await post(
      url,
      {
        id: request.id,
        documentId,
        slideId: request.slideId,
        baseVersion,
        parentId: parent?.id,
        mode: request.mode ?? "slide",
        ...(parent && request.mode === "deck" ? decisions : {}),
        appliedRunId,
        prompt: request.prompt,
        operation: request.operation,
        selection: request.selection,
        history: history
          .slice(-8)
          .map((m) => ({ ...m, content: m.content.slice(0, 4000) })),
      },
      signal,
    );
  }
  const path = url + "/" + request.id;
  for (;;) {
    signal.throwIfAborted();
    if (typeof EventSource !== "undefined")
      await observe(path, signal, progress);
    const response = await fetch(path, { signal });
    if (!response.ok) throw Error("Unavailable");
    const run: CopilotRun = await response.json();
    if (
      run.slideId !== request.slideId ||
      (run.mode !== (request.mode ?? "slide") &&
        !(run.status === "review" && run.mode === "deck"))
    )
      throw Error("Wrong slide");
    progress(run.progress);
    if (["review", "answered", "failed"].includes(run.status)) return run;
    if (run.status !== "queued" && run.status !== "running")
      throw Error("Task failed");
    await new Promise((resolve) => setTimeout(resolve, 900));
  }
}
