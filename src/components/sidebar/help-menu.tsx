"use client";

import { useTranslations } from "next-intl";
import { productName } from "@/config/brand";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useIsMobile } from "@/hooks/use-mobile";
import { ExternalLink, Keyboard } from "lucide-react";
import { useState } from "react";

interface HelpMenuProps {
  hideKeyboardShortcutsOnMobile?: boolean;
}

export function HelpMenu({
  hideKeyboardShortcutsOnMobile = false,
}: HelpMenuProps = {}) {
  const t = useTranslations("editor");
  const [keyboardShortcutsOpen, setKeyboardShortcutsOpen] = useState(false);
  const isMobile = useIsMobile();
  const shouldShowKeyboardShortcuts =
    !hideKeyboardShortcutsOnMobile || !isMobile;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="icon"
            className="size-9 rounded-full bg-transparent text-sm"
          >
            ?<span className="sr-only">{t("openHelpMenu")}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {shouldShowKeyboardShortcuts ? (
            <DropdownMenuItem onClick={() => setKeyboardShortcutsOpen(true)}>
              <Keyboard className="mr-3 h-5 w-5" />
              <span>{t("keyboardShortcuts")}</span>
            </DropdownMenuItem>
          ) : null}

          <DropdownMenuItem asChild>
            <a
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center"
            >
              <ExternalLink className="mr-3 h-5 w-5" />
              <span>{t("visit")}{productName}{t("home")}</span>
            </a>
          </DropdownMenuItem>

          <DropdownMenuSeparator />

          <div className="px-2 py-2 text-xs text-muted-foreground">
            {productName}
          </div>
        </DropdownMenuContent>
      </DropdownMenu>

      {shouldShowKeyboardShortcuts ? (
        <Dialog
          open={keyboardShortcutsOpen}
          onOpenChange={setKeyboardShortcutsOpen}
        >
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>{t("keyboardShortcuts")}</DialogTitle>
              <DialogDescription>
                {t("quickAccessToCommonActions")}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="flex items-center justify-between">
                <span className="text-sm">{t("openHelpMenu")}</span>
                <kbd className="rounded bg-muted px-2 py-1.5 text-xs font-semibold">
                  ?
                </kbd>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm">{t("search")}</span>
                <kbd className="rounded bg-muted px-2 py-1.5 text-xs font-semibold">
                  Ctrl + K
                </kbd>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm">{t("save")}</span>
                <kbd className="rounded bg-muted px-2 py-1.5 text-xs font-semibold">
                  Ctrl + S
                </kbd>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}
