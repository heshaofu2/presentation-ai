"use client";

import { LANGUAGE_OPTIONS, useLanguageLabel } from "@/i18n/languages";
import { useTranslations } from "next-intl";
import {
  Check,
  ChevronDown,
  Languages,
  Layers,
  Paperclip,
  RefreshCw,
  Search,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { getNotebookAttachmentRagId } from "@/lib/notebook/attachments";
import {
  getPresentationGenerationAspectRatioLabel,
  PRESENTATION_GENERATION_ASPECT_RATIO_OPTIONS,
  type PresentationGenerationAspectRatio,
} from "@/lib/presentation/aspect-ratio";
import { cn } from "@/lib/utils";
import { usePresentationState } from "@/states/presentation-state";

interface HeaderProps {
  onRegenerate?: () => void;
  isGeneratingOutlineOverride?: boolean;
}

export function Header({
  onRegenerate,
  isGeneratingOutlineOverride,
}: HeaderProps) {
  const t = useTranslations("generation");
  const common = useTranslations("common");
  const languageLabel = useLanguageLabel();
  const {
    presentationInput,
    setPresentationInput,
    numSlides,
    setNumSlides,
    language,
    setLanguage,
    webSearchEnabled,
    setWebSearchEnabled,
    generationAspectRatio,
    setGenerationAspectRatio,
    isGeneratingOutline: isGeneratingOutlineFromState,
    startOutlineGeneration,
    attachedFiles,
    selectedChunks,
    extractorRagIds,
    setCurrentExtractorRagId,
  } = usePresentationState();
  const isGeneratingOutline =
    isGeneratingOutlineOverride ?? isGeneratingOutlineFromState;
  const [isExpanded, setIsExpanded] = useState(false);
  const prompt = presentationInput.trim();
  const formatBadgeLabel =
    getPresentationGenerationAspectRatioLabel(generationAspectRatio);
  const hasKnownLanguage = LANGUAGE_OPTIONS.includes(language);
  const languageSelectValue = language.trim() || "en-US";
  const languageBadgeLabel = hasKnownLanguage ? languageLabel(language) : language;

  function handleRegenerate() {
    if (!prompt) {
      toast.error(t("pleaseEnterAPresentationTopic"));
      return;
    }

    if (onRegenerate) {
      onRegenerate();
      return;
    }

    startOutlineGeneration();
  }

  return (
    <Collapsible open={isExpanded} onOpenChange={setIsExpanded}>
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className={cn(
            "flex w-full items-center gap-2 rounded-lg border bg-muted/30 p-3 text-left transition-colors hover:bg-muted/40",
            isExpanded && "rounded-b-none",
          )}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <ChevronDown
              className={cn(
                "size-4 shrink-0 text-muted-foreground transition-transform",
                isExpanded && "rotate-180",
              )}
            />
            <span className="truncate text-sm font-medium">
              {prompt || t("untitledPresentation")}
            </span>
          </div>

          <div className="hidden shrink-0 items-center gap-1.5 sm:flex">
            <Badge variant="secondary" className="font-normal">
              {common("slides", { count: numSlides })}
            </Badge>
            <Badge variant="secondary" className="font-normal">
              {generationAspectRatio === "dynamic" ? t("dynamic") : formatBadgeLabel}
            </Badge>
            <Badge variant="secondary" className="font-normal">
              {languageBadgeLabel}
            </Badge>
            <Badge variant="secondary" className="font-normal">
              {webSearchEnabled ? t("searchOn") : t("searchOff")}
            </Badge>
            {attachedFiles.length > 0 ? (
              <Badge variant="outline" className="font-normal text-primary">
                {common("files", { count: attachedFiles.length })}
              </Badge>
            ) : null}
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={(event) => {
              event.stopPropagation();
              handleRegenerate();
            }}
            disabled={isGeneratingOutline || !prompt}
            className="h-7 shrink-0 gap-1.5 rounded-full px-3 text-xs"
          >
            <RefreshCw
              className={cn(
                "size-3.5",
                isGeneratingOutline && "animate-spin",
              )}
            />
            <span className="hidden sm:inline">{t("regenerate")}</span>
          </Button>
        </button>
      </CollapsibleTrigger>

      <CollapsibleContent>
        <div className="rounded-b-lg border border-t-0 bg-muted/30 p-4">
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5 sm:hidden">
              <Badge variant="secondary" className="font-normal">
                {common("slides", { count: numSlides })}
              </Badge>
              <Badge variant="secondary" className="font-normal">
                {generationAspectRatio === "dynamic" ? t("dynamic") : formatBadgeLabel}
              </Badge>
              <Badge variant="secondary" className="font-normal">
                {languageBadgeLabel}
              </Badge>
              <Badge variant="secondary" className="font-normal">
                {webSearchEnabled ? t("searchOn") : t("searchOff")}
              </Badge>
              {attachedFiles.length > 0 ? (
                <Badge variant="outline" className="font-normal text-primary">
                  {common("files", { count: attachedFiles.length })}
                </Badge>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="outline-prompt"
                className="text-xs font-medium text-muted-foreground"
              >
                {t("prompt")}
              </label>
              <Textarea
                id="outline-prompt"
                value={presentationInput}
                onChange={(event) => setPresentationInput(event.target.value)}
                disabled={isGeneratingOutline}
                rows={3}
                placeholder={t("describeThePresentationYouWantToGenerate")}
                className="min-h-20 resize-none rounded-xl border-border/50 bg-background px-3.5 py-2.5 text-sm shadow-none focus-visible:ring-2 focus-visible:ring-primary/30"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="outline-slides"
                  className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
                >
                  <Layers className="size-3.5" />
                  {t("slides2")}
                </label>
                <Select
                  value={String(numSlides)}
                  onValueChange={(value) => setNumSlides(Number(value))}
                >
                  <SelectTrigger
                    id="outline-slides"
                    className="h-9 rounded-lg bg-background"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Array.from({ length: 12 }, (_, index) => index + 1).map(
                      (slideCount) => (
                        <SelectItem
                          key={slideCount}
                          value={String(slideCount)}
                        >
                          {common("slides", { count: slideCount })}
                        </SelectItem>
                      ),
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="outline-aspect-ratio"
                  className="text-xs font-medium text-muted-foreground"
                >
                  {t("aspectRatio")}
                </label>
                <Select
                  value={generationAspectRatio}
                  onValueChange={(value) =>
                    setGenerationAspectRatio(
                      value as PresentationGenerationAspectRatio,
                    )
                  }
                >
                  <SelectTrigger
                    id="outline-aspect-ratio"
                    className="h-9 rounded-lg bg-background"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PRESENTATION_GENERATION_ASPECT_RATIO_OPTIONS.map(
                      (option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.value === "dynamic" ? t("dynamic") : option.label}
                        </SelectItem>
                      ),
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="outline-language"
                  className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
                >
                  <Languages className="size-3.5" />
                  {t("language")}
                </label>
                <Select value={languageSelectValue} onValueChange={setLanguage}>
                  <SelectTrigger
                    id="outline-language"
                    className="h-9 rounded-lg bg-background"
                  >
                    <SelectValue>{languageBadgeLabel}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {!hasKnownLanguage && language.trim() ? (
                      <SelectItem value={language}>{language}</SelectItem>
                    ) : null}
                    {LANGUAGE_OPTIONS.map((option) => (
                      <SelectItem key={option} value={option}>
                        {languageLabel(option)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="outline-web-search"
                  className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
                >
                  <Search className="size-3.5" />
                  {t("webSearch")}
                </label>
                <div className="flex h-9 items-center justify-between rounded-lg border bg-background px-3">
                  <span className="text-sm text-muted-foreground">
                    {webSearchEnabled ? t("enabled") : t("disabled")}
                  </span>
                  <Switch
                    id="outline-web-search"
                    checked={webSearchEnabled}
                    onCheckedChange={setWebSearchEnabled}
                  />
                </div>
              </div>
            </div>

            {attachedFiles.length > 0 ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-muted-foreground">
                    {t("attachedFiles")}
                  </span>
                  {selectedChunks.length > 0 ? (
                    <span className="text-xs text-muted-foreground">
                      {selectedChunks.length}{" "}
                      {selectedChunks.length === 1 ? "selection" : "selections"}
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {attachedFiles.map((file, index) => {
                    const ragId = getNotebookAttachmentRagId({
                      attachment: file,
                      attachments: attachedFiles,
                      extractorRagIds,
                      index,
                    });
                    const processed = Boolean(ragId);
                    const count = selectedChunks.filter(
                      (chunk) => chunk.ragId === ragId,
                    ).length;

                    return (
                      <button
                        key={file.fileAssetId ?? file.url}
                        type="button"
                        onClick={() => {
                          if (!processed || !ragId) {
                            return;
                          }

                          setCurrentExtractorRagId(ragId);
                        }}
                        className={cn(
                          "flex max-w-full items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors",
                          processed
                            ? "cursor-pointer border-primary/30 bg-primary/5 hover:bg-primary/10"
                            : "border-border bg-muted/40",
                        )}
                        title={processed ? t("fileProcessed") : file.name}
                      >
                        {count > 0 ? (
                          <span className="flex items-center gap-0.5 text-primary">
                            <Check className="size-3" />
                            <span className="font-medium">{count}</span>
                          </span>
                        ) : null}
                        <Paperclip className="size-3 shrink-0" />
                        <span className="max-w-48 truncate">{file.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
