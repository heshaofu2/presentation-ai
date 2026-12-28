import { getTranslations } from "next-intl/server";
import { productName } from "@/config/brand";
import { policyVersion } from "@/lib/account";

export default async function Policy() {
  const t = await getTranslations("policy");
  const contact = process.env.PRESENTATION_ACCOUNT_CONTACT;
  return (
    <article
      className="mx-auto max-w-2xl space-y-5 px-6 py-14 leading-7"
    >
      <p className="text-muted-foreground">{productName} · {policyVersion}</p>
      <h1 className="text-2xl font-semibold">{t("terms")}</h1>
      <p>
        {t("termsIntro", { product: productName })}
      </p>
      <p>
        {t("ownership", { product: productName })}
      </p>
      <h2 id="privacy" className="pt-5 text-2xl font-semibold">
        {t("privacy")}
      </h2>
      <p>
        {t("phone")}
      </p>
      <p>
        {t("data")}
      </p>
      <p>
        {t("support")}
      </p>
      <p>
        {t("operator")} ·{" "}
        {contact || (t("contact"))}
      </p>
    </article>
  );
}
