"use client";

import { useLocale, useTranslations } from "next-intl";
import { generationLanguage } from "@/i18n/locale";
import { openSaveSession } from "@/lib/presentation/save-client";
import {
  createBlankPresentation,
  duplicatePresentation,
} from "@/app/_actions/notebook/presentation/presentationActions";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { usePresentationHistoryState } from "@/states/presentation-history-state";
import { usePresentationState } from "@/states/presentation-state";
import { useMutation } from "@tanstack/react-query";
import {
  Copy,
  FileEdit,
  FolderOpen,
  Menu,
  Palette,
  Plus,
  Redo,
  Settings,
  Undo,
} from "lucide-react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { toast } from "sonner";

export function PresentationMenu({
  readOnly = false,
}: {
  readOnly?: boolean;
}) {
  const t = useTranslations("editor");
  const currentPresentationId = usePresentationState(
    (state) => state.currentPresentationId,
  );
  const setCurrentPresentation = usePresentationState(
    (state) => state.setCurrentPresentation,
  );
  const setActiveRightPanel = usePresentationState(
    (state) => state.setActiveRightPanel,
  );
  const undo = usePresentationHistoryState((state) => state.undo);
  const redo = usePresentationHistoryState((state) => state.redo);
  const canUndo = usePresentationHistoryState((state) => state.canUndo);
  const canRedo = usePresentationHistoryState((state) => state.canRedo);
  const locale = useLocale();
  const router = useRouter();
  const { data: session } = useSession();

  const { mutateAsync: duplicatePresentationMutation, isPending: isDuplicating } =
    useMutation({
      mutationFn: async () => {
        if (!currentPresentationId) {
          toast.error(t("currentPresentationIsNotAvailable"));
          throw new Error("CURRENT_PRESENTATION_ID_MISSING");
        }

        return duplicatePresentation(currentPresentationId);
      },
      onSuccess: (data) => {
        if (data.success && data.presentation) {
          openSaveSession(data.presentation);
          setCurrentPresentation(data.presentation.id, data.presentation.title);
          router.push(`/presentation/${data.presentation.id}`);
          return;
        }

        toast.error(t("failedToDuplicatePresentation"));
      },
      onError: () => {
        toast.error(t("failedToDuplicatePresentation"));
      },
    });

  const {
    mutateAsync: createBlankPresentationMutation,
    isPending: isCreatingBlank,
  } = useMutation({
    mutationFn: async () => {
      const theme = usePresentationState.getState().theme;
      const language = generationLanguage(locale);

      return createBlankPresentation(
        t("untitledPresentation"),
        theme ??
          (localStorage.getItem("theme") === "dark" ? "ebony" : "mystique"),
        language,
      );
    },
    onSuccess: (data) => {
      if (data.success && data.presentation) {
        openSaveSession(data.presentation);
        setCurrentPresentation(data.presentation.id, data.presentation.title);
        router.push(`/presentation/${data.presentation.id}`);
        return;
      }

      toast.error(t("failedToCreatePresentation"));
    },
    onError: () => {
      toast.error(t("failedToCreatePresentation"));
    },
  });

  const focusTitleInput = useCallback(() => {
    window.setTimeout(() => {
      const presentationTitleInput = document.getElementById(
        "presentation-title-input",
      );
      presentationTitleInput?.focus();
    }, 250);
  }, []);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("openPresentationMenu")}
          className="rounded-full"
        >
          <Menu className="h-5 w-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-64 p-2">
        <div className="px-2 py-1.5 text-xs font-medium tracking-[0.08em] text-muted-foreground uppercase">
          {t("file")}
        </div>
        <DropdownMenuItem
          data-leaves-editor=""
          disabled={isCreatingBlank}
          onClick={() => void createBlankPresentationMutation()}
          className="rounded-md"
        >
          <Plus className="mr-2 h-4 w-4" />
          {t("newPresentation")}
        </DropdownMenuItem>
        {!readOnly ? (
          <DropdownMenuItem onClick={focusTitleInput} className="rounded-md">
            <FileEdit className="mr-2 h-4 w-4" />
            {t("rename")}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem
          data-leaves-editor=""
          disabled={isDuplicating}
          onClick={() => void duplicatePresentationMutation()}
          className="rounded-md"
        >
          <Copy className="mr-2 h-4 w-4" />
          {readOnly ? t("cloneToMyAccount") : t("duplicate")}
        </DropdownMenuItem>

        {!readOnly ? (
          <>
            <DropdownMenuSeparator />
            <div className="px-2 py-1.5 text-xs font-medium tracking-[0.08em] text-muted-foreground uppercase">
              {t("edit")}
            </div>
            <DropdownMenuItem
              disabled={!canUndo}
              onClick={undo}
              className="rounded-md"
            >
              <Undo className="mr-2 h-4 w-4" />
              <span className="flex-1">{t("undo")}</span>
              <span className="text-xs text-muted-foreground">Ctrl+Z</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!canRedo}
              onClick={redo}
              className="rounded-md"
            >
              <Redo className="mr-2 h-4 w-4" />
              <span className="flex-1">{t("redo")}</span>
              <span className="text-xs text-muted-foreground">Ctrl+Y</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <div className="px-2 py-1.5 text-xs font-medium tracking-[0.08em] text-muted-foreground uppercase">
              {t("workspace")}
            </div>
            <DropdownMenuItem
              onClick={() => setActiveRightPanel("globalSettings")}
              className="rounded-md"
            >
              <Settings className="mr-2 h-4 w-4" />
              {t("pageSetup")}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => setActiveRightPanel("theme")}
              className="rounded-md"
            >
              <Palette className="mr-2 h-4 w-4" />
              {t("themePanel")}
            </DropdownMenuItem>
          </>
        ) : null}

        <DropdownMenuSeparator />
        <div className="px-2 py-1.5 text-xs font-medium tracking-[0.08em] text-muted-foreground uppercase">
          {t("view")}
        </div>
        {!readOnly && session?.user.aiEnabled ? (
          <DropdownMenuItem
            data-leaves-editor=""
            disabled={!currentPresentationId}
            onClick={() => {
              if (currentPresentationId) {
                router.push(`/presentation/generate/${currentPresentationId}`);
              }
            }}
            className="rounded-md"
          >
            <FolderOpen className="mr-2 h-4 w-4" />
            {t("backToPrompt")}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem
          data-leaves-editor=""
          onClick={() => router.push("/presentation")}
          className="rounded-md"
        >
          <FolderOpen className="mr-2 h-4 w-4" />
          {t("allPresentations")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
