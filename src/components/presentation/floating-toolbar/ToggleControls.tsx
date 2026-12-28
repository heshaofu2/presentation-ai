"use client";

import { useTranslations } from "next-intl";
import { ListOrdered, MinusIcon } from "lucide-react";

import { ToolbarButton, ToolbarGroup } from "@/components/plate/ui/toolbar";
import { useToolbarContext } from "./ToolbarContext";

export function ToggleControls() {
  const t = useTranslations("editor");
  const {
    supportsNumberedControl,
    supportsShowLineControl,
    currentNumbered,
    currentShowLine,
    handleNodePropertyUpdate,
  } = useToolbarContext();

  if (!supportsNumberedControl && !supportsShowLineControl) {
    return null;
  }

  return (
    <>
      {/* Numbered Control */}
      {supportsNumberedControl && (
        <ToolbarGroup>
          <ToolbarButton
            pressed={currentNumbered}
            onClick={() => {
              handleNodePropertyUpdate("numbered", !currentNumbered);
            }}
            tooltip={t("toggleNumbered")}
          >
            <ListOrdered className="size-4" />
          </ToolbarButton>
        </ToolbarGroup>
      )}

      {/* Show Line Control */}
      {supportsShowLineControl && (
        <ToolbarGroup>
          <ToolbarButton
            pressed={currentShowLine}
            onClick={() => {
              handleNodePropertyUpdate("showLine", !currentShowLine);
            }}
            tooltip={t("toggleShowLine")}
          >
            <MinusIcon className="size-4" />
          </ToolbarButton>
        </ToolbarGroup>
      )}
    </>
  );
}
