"use client";

import { useLocale, useTranslations } from "next-intl";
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
  const locale = useLocale();
  const t = useTranslations("dashboard");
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
      if (restored) toast.success(t("restoredAsAPrivatePresentation"));
      else toast.error(t("thisPresentationIsNoLongerInTheTrash"));
    },
    onError: () =>
      toast.error(t("couldNotRestoreTryAgain")),
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey }),
        client.invalidateQueries({ queryKey: ["presentations"] }),
      ]),
  });

  if (trash.isPending) {
    return (
      <p role="status" className="p-8 text-center text-sm">
        {t("loadingTrash")}
      </p>
    );
  }
  if (trash.isError) {
    return (
      <div className="flex items-center justify-center gap-3 p-8 text-sm">
        {t("couldNotLoadTrash")}
        <Button
          variant="outline"
          size="sm"
          onClick={() => void trash.refetch()}
        >
          {t("retry")}
        </Button>
      </div>
    );
  }

  return (
    <div className="divide-y divide-border text-sm">
      <p className="bg-muted/30 px-4 py-3 text-muted-foreground">
        {t("presentationsArePermanentlyDeletedAfter30DaysSharing")}
      </p>
      {!trash.data.length && (
        <div className="flex flex-col items-center gap-3 py-16">
          <Trash2 className="size-7 text-muted-foreground" />
          <p className="font-medium">{t("trashIsEmpty")}</p>
        </div>
      )}
      {trash.data.map(({ id, title, trashExpiresAt }) => (
        <div key={id} className="flex items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium" title={title}>
              {title || t("untitledPresentation")}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t("restoreBy")}{" "}
              {trashExpiresAt?.toLocaleString(locale, {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            aria-label={`${t("restore")} ${title || t("untitledPresentation")}`}
            disabled={restore.isPending}
            onClick={() => restore.mutate(id)}
          >
            {restore.isPending && restore.variables === id ? (
              <Loader2 className="mr-2 size-4 animate-spin" />
            ) : (
              <RotateCcw className="mr-2 size-4" />
            )}
            {t("restore")}
          </Button>
        </div>
      ))}
    </div>
  );
}
