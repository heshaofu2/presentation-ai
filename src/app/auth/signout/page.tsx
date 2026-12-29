"use client";

import { useTranslations } from "next-intl";
import { returnPath } from "@/lib/account";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { signOut } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";

export default function SignOut() {
  const t = useTranslations("account");
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = returnPath(searchParams.get("callbackUrl"));

  const handleSignOut = async () => {
    await signOut({ callbackUrl });
  };

  const handleCancel = () => {
    router.push(callbackUrl);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 dark:bg-slate-900 px-4">
      <Card className="w-full max-w-md shadow-lg">
        <CardHeader className="space-y-1 text-center">
          <CardTitle className="text-2xl font-bold">{t("signOut")}</CardTitle>
          <CardDescription>{t("areYouSureYouWantToSignOut")}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="flex flex-col space-y-4">
            <Button onClick={handleSignOut}>{t("yesSignMeOut")}</Button>
            <Button variant="outline" onClick={handleCancel}>
              {t("noTakeMeBack")}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
