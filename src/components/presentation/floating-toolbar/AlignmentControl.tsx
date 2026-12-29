"use client";

import { useTranslations } from "next-intl";
import { AlignCenter, AlignLeft, AlignRight } from "lucide-react";

import { ToolbarButton, ToolbarGroup } from "@/components/plate/ui/toolbar";
import { useToolbarContext } from "./ToolbarContext";

export function AlignmentControl() {
  const t = useTranslations("editor");
  const {
    supportsAlignmentControl,
    currentAlignment,
    alignmentOptions,
    handleNodePropertyUpdate,
    isCurrentElementChart,
  } = useToolbarContext();

  // Don't show alignment controls for charts
  if (isCurrentElementChart) {
    return null;
  }

  // If element supports specific alignment options, use those
  if (supportsAlignmentControl) {
    return (
      <ToolbarGroup>
        {alignmentOptions.includes("left") && (
          <ToolbarButton
            onClick={() => {
              handleNodePropertyUpdate("alignment", "left");
            }}
            pressed={currentAlignment === "left"}
            tooltip={t("alignLeft")}
            size="sm"
          >
            <AlignLeft className="size-4" />
          </ToolbarButton>
        )}
        {alignmentOptions.includes("center") && (
          <ToolbarButton
            onClick={() => {
              handleNodePropertyUpdate("alignment", "center");
            }}
            pressed={currentAlignment === "center"}
            tooltip={t("alignCenter2")}
            size="sm"
          >
            <AlignCenter className="size-4" />
          </ToolbarButton>
        )}
        {alignmentOptions.includes("right") && (
          <ToolbarButton
            onClick={() => {
              handleNodePropertyUpdate("alignment", "right");
            }}
            pressed={currentAlignment === "right"}
            tooltip={t("alignRight")}
            size="sm"
          >
            <AlignRight className="size-4" />
          </ToolbarButton>
        )}
      </ToolbarGroup>
    );
  }

  // Default alignment controls for all elements
  return (
    <ToolbarGroup>
      <ToolbarButton
        onClick={() => {
          handleNodePropertyUpdate("alignment", "left");
        }}
        pressed={currentAlignment === "left"}
        tooltip={t("alignLeft")}
        size="sm"
      >
        <AlignLeft className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => {
          handleNodePropertyUpdate("alignment", "center");
        }}
        pressed={currentAlignment === "center"}
        tooltip={t("alignCenter2")}
        size="sm"
      >
        <AlignCenter className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => {
          handleNodePropertyUpdate("alignment", "right");
        }}
        pressed={currentAlignment === "right"}
        tooltip={t("alignRight")}
        size="sm"
      >
        <AlignRight className="size-4" />
      </ToolbarButton>
    </ToolbarGroup>
  );
}
