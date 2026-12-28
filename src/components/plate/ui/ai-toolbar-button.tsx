"use client";

import { useTranslations } from "next-intl";
import { AIChatPlugin } from "@platejs/ai/react";
import { useEditorPlugin } from "platejs/react";
import type * as React from "react";

import { ToolbarButton } from "./toolbar";

export function AIToolbarButton(
  props: React.ComponentProps<typeof ToolbarButton>,
) {
  const t = useTranslations("format");
  const { api } = useEditorPlugin(AIChatPlugin);

  return (
    <ToolbarButton
      aria-label={t("aICommands")}
      {...props}
      onClick={() => {
        api.aiChat.show();
      }}
      onMouseDown={(e) => {
        e.preventDefault();
      }}
    />
  );
}
