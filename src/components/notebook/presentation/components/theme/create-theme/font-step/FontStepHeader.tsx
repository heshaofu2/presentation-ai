// font-step/components/FontStepHeader.tsx
import { useTranslations } from "next-intl";
import { Type } from "lucide-react";

export function FontStepHeader() {
  const t = useTranslations("theme");
  return (
    <div className="border-b border-border p-6">
      <div className="text-center">
        <h2 className="mb-2 flex items-center justify-center gap-2 text-2xl font-bold text-foreground">
          <Type className="size-6" />
          {t("fonts")}
        </h2>
        <p className="text-sm text-muted-foreground">
          {t("chooseFromOurFontPairingsOrCreateYour")}
        </p>
      </div>
    </div>
  );
}
