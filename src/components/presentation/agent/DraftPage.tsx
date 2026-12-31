import { ThemeBackground } from "@/components/notebook/presentation/components/theme/ThemeBackground";
import StaticPresentationEditor from "@/components/notebook/presentation/editor/presentation-editor-static";
import { type RenderDraft } from "@/lib/presentation/copilot-draft";
import { resolvePresentationThemeData } from "@/lib/presentation/theme-resolution";

export function DraftPage({
  page,
  deck,
  prefix,
}: RenderDraft & { prefix: string }) {
  const theme = resolvePresentationThemeData(deck);
  return (
    <ThemeBackground
      suppressThemeUpdates
      themeDataOverride={theme ?? undefined}
      className="min-h-0"
    >
      <StaticPresentationEditor
        initialContent={page}
        id={prefix + "-" + page.id}
        className="min-h-75"
      />
    </ThemeBackground>
  );
}
