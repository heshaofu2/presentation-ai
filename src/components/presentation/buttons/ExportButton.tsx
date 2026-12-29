// components/export-ppt-button.tsx
"use client";

import { useTranslations } from "next-intl";
import { Download, Loader2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useToast } from "@/components/ui/use-toast";
import { raiseError } from "@/lib/raise-error";
import { usePresentationState } from "@/states/presentation-state";
import { scanAllSlides } from "../export/domSlideScanner";
import { exportPresentationToPptx } from "../export/domToPptxConverter";

const EXPORT_SUCCESS_TOAST_DURATION_MS = 10000;
const FALLBACK_DOWNLOAD_LINK_TTL_MS = 60000;

function startDownload(blob: Blob, fileName: string) {
  const downloadUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = downloadUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  window.setTimeout(() => {
    URL.revokeObjectURL(downloadUrl);
  }, FALLBACK_DOWNLOAD_LINK_TTL_MS);

  return downloadUrl;
}

export function ExportButton() {
  const t = useTranslations("editor");
    const [isExportDialogOpen, setIsExportDialogOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const { toast } = useToast();

  const handleExport = async () => {
    try {
      setIsExporting(true);

      // Get all slide IDs
      const { slides, currentPresentationTitle } =
        usePresentationState.getState();
      const slideIds = slides.map((slide) => slide.id);

      if (slideIds.length === 0) {
        raiseError(new Error(t("noSlidesToExport")));
      }

      // Show single toast with loader
      const { update, dismiss } = toast({
        title: t("exportingPresentation"),
        description: (
          <div className="flex items-center gap-2">
            <Loader2 className="size-4 animate-spin" />
            <span>{t("scanningSlides")}</span>
          </div>
        ),
        duration: Infinity, // Keep open until we dismiss
      });

      // Scan all slides in the DOM (now parallel)
      const scanResults = await scanAllSlides(slides);

      if (scanResults.length === 0) {
        raiseError(
          new Error(
            t("scanFailed"),
          ),
        );
      }

      update({
        description: (
          <div className="flex items-center gap-2">
            <Loader2 className="size-4 animate-spin" />
            <span>{t("generatingPowerPoint")}</span>
          </div>
        ),
      });

      const result = await exportPresentationToPptx(
        scanResults,
        slides,
        currentPresentationTitle ?? "presentation",
      );
      const downloadUrl = startDownload(result.blob, result.fileName);

      dismiss();

      toast({
        title: t("exportComplete"),
        description: (
          <p>
            {t("powerPointDownloadHasStartedIfItDidNot")}{" "}
            <a
              className="font-medium text-foreground underline underline-offset-4"
              download={result.fileName}
              href={downloadUrl}
            >
              {t("clickHere")}
            </a>
            .
          </p>
        ),
        duration: EXPORT_SUCCESS_TOAST_DURATION_MS,
      });

      setIsExportDialogOpen(false);
    } catch (error) {
      toast({
        title: t("exportFailed"),
        description:
          error instanceof Error
            ? error.message
            : t("thereWasAnErrorExportingYourPresentation"),
        variant: "destructive",
      });
      console.error("Export error:", error);
      setIsExporting(false);
    }
    setIsExporting(false);
  };

  return (
    <Dialog open={isExportDialogOpen} onOpenChange={setIsExportDialogOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="relative size-9 px-0 sm:h-9 sm:w-auto sm:gap-1.5 sm:px-3"
        >
          <span className="sr-only">
            {t("exportPresentation")}
          </span>
          <Download className="size-4 sm:mr-1" />
          <span className="hidden sm:inline">
            {t("export")}
          </span>
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {t("exportPresentation2")}
          </DialogTitle>
          <DialogDescription>
            {t("chooseAFormatToExportYourPresentation")}
          </DialogDescription>
        </DialogHeader>

        <div className="py-4">
          <Label className="mb-2 block">
            {t("exportFormat")}
          </Label>
          <RadioGroup
            value="pptx"
            className="grid gap-4"
          >
            <Label
              htmlFor="pptx"
              className={`flex cursor-pointer items-start space-x-4 rounded-xl border p-4 transition-all hover:bg-accent hover:text-accent-foreground ${
                "border-primary bg-accent/50 ring ring-primary"
              }`}
            >
              <RadioGroupItem value="pptx" id="pptx" className="mt-3" />
              <div className="flex-1 space-y-1">
                <div className="flex items-center gap-3">
                  <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Download className="size-5" />
                  </div>
                  <div>
                    <span className="block text-base font-semibold">
                      {t("powerPointPptx")}
                    </span>
                    <p className="text-sm leading-snug text-muted-foreground">
                      {t("standardPowerPointFile")}
                    </p>
                  </div>
                </div>
              </div>
            </Label>
          </RadioGroup>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="secondary"
            onClick={() => setIsExportDialogOpen(false)}
            disabled={isExporting}
          >
            {t("cancel")}
          </Button>
          <Button type="button" onClick={handleExport} disabled={isExporting}>
            {isExporting ? (
              <>
                <Loader2 className="mr-2 size-4 animate-spin" />
                {t("exporting")}
              </>
            ) : (
              t("exportToPowerPoint")
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
