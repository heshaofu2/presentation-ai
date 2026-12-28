"use client";

import { useTranslations } from "next-intl";
import { basicBlockItems, usePaletteItems, type PaletteItem } from "./elements";
import { PaletteItemsPanel } from "./ElementsPanel";

function getBasicBlockFilterValue(item: PaletteItem): string {
  return item.category ?? "Basic blocks";
}

export function BasicBlocksPanel({ isLoaded }: { isLoaded: boolean }) {
  const t = useTranslations("editor");
  return (
    <PaletteItemsPanel
      emptyMessage={t("noBasicBlocksMatchYourSearch")}
      getFilterValue={getBasicBlockFilterValue}
      isLoaded={isLoaded}
      paletteItems={usePaletteItems(basicBlockItems)}
      searchPlaceholder={t("searchBasicBlocks")}
      source="basicBlocks"
    />
  );
}
