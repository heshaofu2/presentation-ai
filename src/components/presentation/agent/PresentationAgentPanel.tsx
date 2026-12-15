"use client";

import { useSession } from "next-auth/react";
import { Sparkles, X } from "lucide-react";
import { useEffect, useState } from "react";

import { type PlateSlide } from "@/components/notebook/presentation/utils/parser";
import { Button } from "@/components/ui/button";
import {
  describeCardLayout,
  getCardText,
  reflowCard,
  rewriteCardText,
} from "@/lib/presentation/card-edit";
import {
  cardEditResultSchema,
  type CardEditRequest,
} from "@/lib/presentation/card-edit-contract";
import { usePresentationState } from "@/states/presentation-state";

type Proposal = {
  presentationId: string | null;
  original: PlateSlide["content"];
  content: PlateSlide["content"];
  preview: string[];
};

export function PresentationAgentPanel() {
  const aiEnabled = useSession().data?.user.aiEnabled;
  const request = usePresentationState((state) => state.cardEditRequest);

  function close() {
    const state = usePresentationState.getState();
    state.setCardEditRequest(null);
    state.setActiveRightPanel(null);
  }

  return (
    <div className="flex h-full w-104 flex-col border-l bg-background">
      <div className="flex items-center justify-between border-b p-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Sparkles className="size-4" />
          Edit this card
        </h2>
        <Button
          aria-label="Close card AI editor"
          variant="ghost"
          size="icon"
          onClick={close}
        >
          <X className="size-4" />
        </Button>
      </div>
      {!aiEnabled && <p className="p-4 text-sm">此账号暂未开通 AI 编辑。</p>}
      {aiEnabled && request && (
        <CardEditProposal key={request.id} request={request} close={close} />
      )}
    </div>
  );
}

function CardEditProposal({
  request,
  close,
}: {
  request: CardEditRequest;
  close: () => void;
}) {
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const { currentPresentationId, slides } = usePresentationState.getState();
    const original = slides.find(
      (slide) => slide.id === request.slideId,
    )?.content;
    if (!original) {
      setMessage("This card is no longer available.");
      return;
    }

    async function prepare(content: PlateSlide["content"]) {
      try {
        const input =
          request.operation === "rewrite"
            ? { text: getCardText(content) }
            : { blocks: describeCardLayout(content) };

        if (("text" in input ? input.text : input.blocks)?.length === 0) {
          setMessage(
            request.operation === "layout"
              ? "This card has no text blocks or boxes to rearrange."
              : "This card has no text to edit.",
          );
          return;
        }

        const response = await fetch("/api/presentation/edit-card", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            operation: request.operation,
            prompt: request.prompt,
            ...input,
          }),
          signal: controller.signal,
        });
        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload.error || "AI editing failed. Try again.");
        }

        const edit = cardEditResultSchema.parse(payload);
        const updated =
          edit.operation === "rewrite"
            ? rewriteCardText(content, edit.text)
            : reflowCard(content, edit.layout);

        if (JSON.stringify(updated) === JSON.stringify(content)) {
          setMessage("AI suggested no changes.");
          return;
        }

        const preview =
          edit.operation === "rewrite"
            ? edit.text.filter(
                (item, index) => item !== input.text?.[index]?.trim(),
              )
            : [
                `${edit.layout.orientation === "horizontal" ? "Side-by-side" : "Stacked"} ${edit.layout.boxType} boxes`,
              ];
        setProposal({
          presentationId: currentPresentationId,
          original: content,
          content: updated,
          preview,
        });
      } catch (error) {
        if (!controller.signal.aborted) {
          setMessage(
            error instanceof Error
              ? error.message
              : "AI editing failed. Try again.",
          );
        }
      }
    }

    void prepare(original);
    return () => controller.abort();
  }, [request]);

  function apply() {
    if (!proposal) return;
    const state = usePresentationState.getState();
    const current = state.slides.find((slide) => slide.id === request.slideId);
    if (
      state.currentPresentationId !== proposal.presentationId ||
      !current ||
      JSON.stringify(current.content) !== JSON.stringify(proposal.original)
    ) {
      setProposal(null);
      setMessage(
        "This card changed while AI was editing it. Run the command again.",
      );
      return;
    }
    state.updateSlide(request.slideId, { content: proposal.content });
    close();
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 p-4 text-sm">
      {proposal ? (
        <>
          <h3 className="font-medium">Suggested changes</h3>
          <ul className="min-h-0 space-y-2 overflow-y-auto">
            {proposal.preview.map((text, index) => (
              <li key={index} className="rounded-md border p-2">
                {text}
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <Button onClick={apply}>Apply to card</Button>
            <Button variant="outline" onClick={close}>
              Discard
            </Button>
          </div>
        </>
      ) : (
        <p role="status" className="text-muted-foreground">
          {message || "Preparing a suggestion…"}
        </p>
      )}
    </div>
  );
}
