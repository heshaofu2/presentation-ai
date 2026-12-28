"use client";

import {
  fetchPresentationTrash,
  restorePresentation,
} from "@/app/_actions/notebook/presentation/presentationActions";
import { Button } from "@/components/ui/button";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, RotateCcw, Trash2 } from "lucide-react";
import { useSession } from "next-auth/react";
import { toast } from "sonner";

export function PresentationTrash() {
  const { data: session } = useSession();
  const client = useQueryClient();
  const queryKey = ["presentation-trash", session?.user.id];
  const trash = useQuery({
    queryKey,
    queryFn: () => fetchPresentationTrash(),
    enabled: !!session?.user.id,
  });
  const restore = useMutation({
    mutationFn: restorePresentation,
    onSuccess: (restored) => {
      if (restored) toast.success("已恢复为私有文稿");
      else toast.error("这份文稿已不在回收站。");
    },
    onError: () =>
      toast.error("恢复失败，请重试。"),
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey }),
        client.invalidateQueries({ queryKey: ["presentations"] }),
      ]),
  });

  if (trash.isPending) {
    return (
      <p role="status" className="p-8 text-center text-sm">
        正在加载回收站…
      </p>
    );
  }
  if (trash.isError) {
    return (
      <div className="flex items-center justify-center gap-3 p-8 text-sm">
        无法加载回收站。
        <Button
          variant="outline"
          size="sm"
          onClick={() => void trash.refetch()}
        >
          重试
        </Button>
      </div>
    );
  }

  return (
    <div className="divide-y divide-border text-sm">
      <p className="bg-muted/30 px-4 py-3 text-muted-foreground">
        文稿将在 30 天后永久删除。恢复后，分享链接仍处于关闭状态。
      </p>
      {!trash.data.length && (
        <div className="flex flex-col items-center gap-3 py-16">
          <Trash2 className="size-7 text-muted-foreground" />
          <p className="font-medium">回收站为空</p>
        </div>
      )}
      {trash.data.map(({ id, title, trashExpiresAt }) => (
        <div key={id} className="flex items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium" title={title}>
              {title || "未命名文稿"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              恢复截止时间{" "}
              {trashExpiresAt?.toLocaleString(undefined, {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            aria-label={`恢复 ${title || "未命名文稿"}`}
            disabled={restore.isPending}
            onClick={() => restore.mutate(id)}
          >
            {restore.isPending && restore.variables === id ? (
              <Loader2 className="mr-2 size-4 animate-spin" />
            ) : (
              <RotateCcw className="mr-2 size-4" />
            )}
            恢复
          </Button>
        </div>
      ))}
    </div>
  );
}
