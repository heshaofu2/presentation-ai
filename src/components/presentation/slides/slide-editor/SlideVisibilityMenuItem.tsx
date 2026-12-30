import { Eye, EyeOff } from "lucide-react";
import { useTranslations } from "next-intl";

import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { retrySave } from "@/lib/presentation/save-client";
import { isVisibleSlide } from "@/lib/presentation/slide-visibility";
import { usePresentationState } from "@/states/presentation-state";

export function SlideVisibilityMenuItem({ ids }: { ids: string[] }) {
  const t = useTranslations("editor");
  const targets = new Set(ids);
  const hide = usePresentationState((s) =>
    s.slides.some((slide) => targets.has(slide.id) && isVisibleSlide(slide)),
  );
  const generating = usePresentationState((s) => s.isGeneratingPresentation);

  return (
    <DropdownMenuItem
      className="cursor-pointer"
      disabled={generating}
      onSelect={() => {
        const { setSlides, currentPresentationId } =
          usePresentationState.getState();
        setSlides((slides) =>
          slides.map((slide) =>
            targets.has(slide.id) ? { ...slide, hidden: hide } : slide,
          ),
        );
        // Flush the queued change immediately for existing share links.
        if (currentPresentationId) void retrySave(currentPresentationId);
      }}
    >
      {hide ? <EyeOff /> : <Eye />}
      {t(hide ? "hideSlides" : "showSlides", { count: ids.length })}
    </DropdownMenuItem>
  );
}
