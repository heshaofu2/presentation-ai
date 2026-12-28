"use client";

import { useTranslations } from "next-intl";
import { KEYS } from "platejs";
import { useEditorRef, useEditorSelector } from "platejs/react";

import ColorPicker from "@/components/ui/color-picker";
import { ToolbarButton } from "./toolbar";

export function FontColorPickerToolbarButton() {
  const t = useTranslations("format");
  const editor = useEditorRef();

  const color = useEditorSelector(
    (editor) => (editor.api.mark(KEYS.color) as string) ?? "#000000",
    [],
  );

  const handleColorChange = (newColor: string) => {
    if (editor.selection) {
      editor.tf.select(editor.selection);
      editor.tf.focus();
      editor.tf.addMarks({ [KEYS.color]: newColor });
    }
  };

  return (
    <ColorPicker value={color} onChange={handleColorChange}>
      <ToolbarButton tooltip={t("fontColor")}>
        <div
          className="size-5 rounded border border-border"
          style={{ backgroundColor: color }}
        />
      </ToolbarButton>
    </ColorPicker>
  );
}
