// @ts-nocheck
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import {
  type ClientUploadedFileData,
  type UploadFilesOptions,
} from "uploadthing/types";
import * as z from "zod";

import { type OurFileRouter } from "@/app/api/uploadthing/core";
import { uploadFiles } from "@/hooks/globals/useUploadthing";

export type UploadedFile<T = unknown> = ClientUploadedFileData<T>;

interface UseUploadFileProps
  extends Partial<
    Pick<
      UploadFilesOptions<OurFileRouter["editorUploader"]>,
      "headers" | "input" | "onUploadBegin" | "onUploadProgress" | "skipPolling"
    >
  > {
  onUploadComplete?: (file: UploadedFile) => void;
  onUploadError?: (error: unknown) => void;
}

export function useUploadFile({
  onUploadComplete,
  onUploadError,
  ...props
}: UseUploadFileProps = {}) {
  const t = useTranslations("format");
  const [uploadedFile, setUploadedFile] = React.useState<UploadedFile>();
  const [uploadingFile, setUploadingFile] = React.useState<File>();
  const [progress, setProgress] = React.useState<number>(0);
  const [isUploading, setIsUploading] = React.useState(false);

  async function uploadThing(file: File) {
    setIsUploading(true);
    setUploadingFile(file);

    try {
      let nextUploadedFile: UploadedFile;
      if (file.type.startsWith("image/")) {
        const response = await fetch("/api/slides/images", {
          method: "POST",
          headers: { "x-slide-upload": "1" },
          body: file,
        });
        const result = await response.json();
        if (!response.ok || !result.url)
          throw new Error(result.message || t("imageNotUploaded"));
        nextUploadedFile = {
          key: result.assetId,
          name: file.name,
          type: result.contentType,
          size: file.size,
          url: result.url,
          ufsUrl: result.url,
          appUrl: result.url,
        } as UploadedFile;
      } else {
        const files = await uploadFiles("editorUploader", {
          ...props,
          files: [file],
          onUploadProgress: (event) => {
            setProgress(Math.min(event.progress, 100));
            props.onUploadProgress?.(event);
          },
        });
        if (!files[0]) throw new Error(t("uploadIncomplete"));
        nextUploadedFile = files[0];
      }
      setUploadedFile(nextUploadedFile);

      onUploadComplete?.(nextUploadedFile);

      return nextUploadedFile;
    } catch (error) {
      onUploadError?.(error);
      toast.error(
        file.type.startsWith("image/") ? t("imageNotUploaded") : t("fileNotUploaded"),
        {
          description: getErrorMessage(error),
          action: { label: t("retry"), onClick: () => void uploadThing(file) },
        },
      );
      return undefined;
    } finally {
      setProgress(0);
      setIsUploading(false);
      setUploadingFile(undefined);
    }
  }

  return {
    isUploading,
    progress,
    uploadedFile,
    uploadFile: uploadThing,
    uploadingFile,
  };
}

export function showErrorToast(error: unknown) {
  toast.error(getErrorMessage(error));
}

export function getErrorMessage(err: unknown) {
  const unknownError = "Something went wrong, please try again later.";

  if (err instanceof z.ZodError) {
    const errors = err.issues.map((issue) => {
      return issue.message;
    });

    return errors.join("\n");
  } else if (err instanceof Error) {
    return err.message;
  } else {
    return unknownError;
  }
}
