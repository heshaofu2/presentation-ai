"use client";

import { useTranslations } from "next-intl";
import { productName } from "@/config/brand";
import { signOut, useSession } from "next-auth/react";
import { CircleUserRound } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function AccountMenu() {
  const t = useTranslations("account");
  const { data } = useSession();
  if (!data?.user) return null;
  const user = data.user;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t("account")}>
          <CircleUserRound className="size-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        <DropdownMenuLabel>{user.maskedPhone || user.email || productName}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/presentation/account">{t("accountSettings")}</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/presentation/cli">{t("skillImportToken")}</Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void signOut({ redirectTo: "/auth/signin" })}>
          {t("signOut2")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
