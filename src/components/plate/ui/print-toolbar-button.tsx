"use client";

import { useTranslations } from "next-intl";
import { PrinterIcon } from "lucide-react";
import { useEditorRef } from "platejs/react";

import { printEditorElement } from "@/lib/print-editor";
import { ToolbarButton } from "./toolbar";

export function PrintToolbarButton() {
  const t = useTranslations("format");
  const editor = useEditorRef();

  return (
    <ToolbarButton
      tooltip={t("print")}
      onClick={() => {
        const editorNode = editor.api.toDOMNode(editor);
        const printTarget =
          editorNode?.closest<HTMLElement>(
            "[data-print-editor-surface='true']",
          ) ?? editorNode;

        if (!printTarget) {
          return;
        }

        printEditorElement(printTarget);
      }}
    >
      <PrinterIcon className="size-4" />
    </ToolbarButton>
  );
}
