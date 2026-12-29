"use client";

import { Languages } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { localeCookie } from "./locale";

export function LanguageSwitch() {
  const locale = useLocale();
  const t = useTranslations("common");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const next = locale === "en" ? "zh-CN" : "en";
  return (
    <Button
      variant="ghost"
      size="sm"
      type="button"
      disabled={pending}
      title={t("language")}
      onClick={() => {
        document.cookie = `${localeCookie}=${next}; Path=/; Max-Age=31536000; SameSite=Lax`;
        startTransition(() => router.refresh());
      }}
    >
      <Languages size={16} />
      <span lang={next}>{next === "en" ? "English" : "中文"}</span>
    </Button>
  );
}
