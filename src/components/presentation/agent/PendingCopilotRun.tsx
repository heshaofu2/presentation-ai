"use client";
import { Button } from "@/components/ui/button";
import { usePresentationState } from "@/states/presentation-state";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { pendingRuns, type RunSummary } from "./copilot-runs";

export function PendingCopilotRun({ id }: { id: string }) {
  const t = useTranslations("editor");
  const open = usePresentationState((s) => s.activeRightPanel === "agent");
  const [run, setRun] = useState<RunSummary>();
  const page = usePresentationState(
    (s) => s.slides.findIndex((p) => p.id === run?.slideId) + 1,
  );
  useEffect(() => {
    setRun(undefined);
    if (open) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const runs = await pendingRuns(id, controller.signal);
        if (controller.signal.aborted) return;
        const next =
          runs.find((r) => ["running", "queued"].includes(r.status)) ?? runs[0];
        setRun(next);
        if (next && ["running", "queued"].includes(next.status))
          timer = setTimeout(refresh, 3000);
      } catch {
        /* The next panel close or document load refreshes the list. */
      }
    }
    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [id, open]);
  if (open || !run) return null;
  return (
    <Button
      size="sm"
      variant="outline"
      onClick={() => {
        const state = usePresentationState.getState();
        if (state.currentPresentationId !== id || state.cardEditRequest) return;
        if (page) {
          state.setCurrentSlideId(run.slideId);
          requestAnimationFrame(() => {
            document
              .querySelector(`[data-slide-frame="${CSS.escape(run.slideId)}"]`)
              ?.scrollIntoView({ block: "center" });
          });
        }
        state.setCardEditRequest({
          id: run.id,
          slideId: run.slideId,
          mode: run.mode,
          resume: true,
          prompt: "",
          operation: "conversation",
        });
        state.setActiveRightPanel("agent");
      }}
    >
      {run.mode === "deck"
        ? t("piDeckResume")
        : t(
            run.status === "running" || run.status === "queued"
              ? "piRunning"
              : "piResume",
            { page: page || "–" },
          )}
    </Button>
  );
}
