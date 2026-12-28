"use client";

import { useTranslations } from "next-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link2, RefreshCw, Share2 } from "lucide-react";
import { useState } from "react";

import {
  getPresentationShareSettings,
  updatePresentationSharing,
} from "@/app/_actions/presentation/sharedPresentationActions";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { presentationSharePath } from "@/lib/presentation/share-link";

export function ShareButton({ presentationId }: { presentationId: string }) {
  const t = useTranslations("sharing");
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState("");
  const queryClient = useQueryClient();
  const queryKey = ["presentation-share", presentationId];
  const query = useQuery({
    queryKey,
    queryFn: () => getPresentationShareSettings(presentationId),
    enabled: open,
  });
  const settings = query.data?.success ? query.data.settings : null;
  const shareUrl =
    settings?.enabled && settings.shareId && typeof window !== "undefined"
      ? new URL(presentationSharePath(settings.shareId), window.location.origin)
          .href
      : "";

  async function update(
    operation: Parameters<typeof updatePresentationSharing>[1],
  ) {
    setPending(true);
    setFeedback("");
    try {
      await queryClient.cancelQueries({ queryKey });
      const result = await updatePresentationSharing(
        presentationId,
        operation,
        settings?.shareId ?? undefined,
      );
      if (result.success) {
        queryClient.setQueryData(queryKey, result);
        if (operation === "replace") setFeedback(t("linkReplacedThePreviousLinkHasExpired"));
      } else {
        await query.refetch();
        setFeedback(t("sharingSettingsChangedOrCouldNotBeUpdated"));
      }
    } catch {
      setFeedback(t("couldNotUpdateSharingSettingsTryAgain"));
    } finally {
      setPending(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setFeedback(t("linkCopied"));
    } catch {
      setFeedback(t("selectTheLinkAndCopyItManually"));
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setFeedback("");
      }}
    >
      <DialogTrigger asChild>
        <Button variant="ghost" className="h-9 gap-1.5" aria-label={t("share")}>
          <Share2 className="size-4" />
          <span className="hidden sm:inline">{t("share")}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="w-[calc(100%-1.5rem)] rounded-lg">
        <DialogHeader>
          <DialogTitle>{t("sharePresentation")}</DialogTitle>
          <DialogDescription>
            {t("anyoneWithAValidLinkCanViewWithout")}
          </DialogDescription>
        </DialogHeader>
        {settings ? (
          <>
            <div className="flex items-center justify-between gap-4">
              <label htmlFor="presentation-link-sharing" className="text-sm">
                {t("enableLinkSharing")}
              </label>
              <Switch
                id="presentation-link-sharing"
                checked={settings.enabled}
                disabled={pending || query.isFetching}
                onCheckedChange={(checked) =>
                  void update(checked ? "enable" : "disable")
                }
              />
            </div>
            {shareUrl && (
              <div className="flex gap-2">
                <Input
                  aria-label={t("shareLink")}
                  value={shareUrl}
                  readOnly
                  onFocus={(event) => event.currentTarget.select()}
                />
                <Button
                  className="shrink-0"
                  disabled={pending || query.isFetching}
                  onClick={() => void copyLink()}
                >
                  <Link2 className="size-4" />
                  {t("copyLink")}
                </Button>
              </div>
            )}
            {settings.shareId && (
              <div>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={pending || query.isFetching}
                    >
                      <RefreshCw className="size-4" />
                      {t("replaceLink")}
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>{t("replaceShareLink")}</AlertDialogTitle>
                      <AlertDialogDescription>
                        {t("allPreviousLinksWillStopWorkingPermanently")}
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
                      <AlertDialogAction onClick={() => void update("replace")}>
                        {t("replace")}
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            )}
          </>
        ) : query.isFetching ? (
          <p className="text-sm text-muted-foreground">{t("loadingSharingSettings")}</p>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">{t("couldNotLoadSharingSettings")}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void query.refetch()}
            >
              {t("retry")}
            </Button>
          </div>
        )}
        {feedback && (
          <p role="status" className="text-sm text-muted-foreground">
            {feedback}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
