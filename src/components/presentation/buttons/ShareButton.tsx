"use client";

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
        if (operation === "replace") setFeedback("已更换链接，旧链接已失效。");
      } else {
        await query.refetch();
        setFeedback("分享设置已变化或无法更新，请重试。");
      }
    } catch {
      setFeedback("无法更新分享设置，请重试。");
    } finally {
      setPending(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setFeedback("已复制链接。");
    } catch {
      setFeedback("无法自动复制，请选中链接后手动复制。");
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
        <Button variant="ghost" className="h-9 gap-1.5" aria-label="分享">
          <Share2 className="size-4" />
          <span className="hidden sm:inline">分享</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="w-[calc(100%-1.5rem)] rounded-lg">
        <DialogHeader>
          <DialogTitle>分享演示文稿</DialogTitle>
          <DialogDescription>
            任何拿到有效链接的人都可以免登录查看。
          </DialogDescription>
        </DialogHeader>
        {settings ? (
          <>
            <div className="flex items-center justify-between gap-4">
              <label htmlFor="presentation-link-sharing" className="text-sm">
                开启链接分享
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
                  aria-label="分享链接"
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
                  复制链接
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
                      更换链接
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>更换分享链接</AlertDialogTitle>
                      <AlertDialogDescription>
                        更换后，已发出的旧链接会永久失效。
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>取消</AlertDialogCancel>
                      <AlertDialogAction onClick={() => void update("replace")}>
                        确认更换
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            )}
          </>
        ) : query.isFetching ? (
          <p className="text-sm text-muted-foreground">正在加载分享设置…</p>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">无法读取分享设置。</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void query.refetch()}
            >
              重试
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
