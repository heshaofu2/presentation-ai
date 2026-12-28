import { useTranslations } from "next-intl";
export default function ShareUnavailable() {
  const t = useTranslations("sharing");
  return (
    <main className="grid min-h-dvh place-items-center px-6 text-center">
      <div>
        <h1 className="text-xl font-semibold">{t("shareLinkUnavailable")}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("askTheAuthorToCheckSharingSettingsOr")}
        </p>
      </div>
    </main>
  );
}
