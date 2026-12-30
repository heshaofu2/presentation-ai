"use client";

import { type useSortable } from "@dnd-kit/sortable";
import { Copy, GripVertical, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";

import { PRESENTATION_PORTAL_CONTENT_CLASS } from "@/components/presentation/overlay-layers";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useSlideEditorContext } from "./SlideEditorContext";
import { SlideVisibilityMenuItem } from "./SlideVisibilityMenuItem";

export interface MoreOptionsDropdownProps {
  dragHandle?: ReturnType<typeof useSortable>;
}

export function MoreOptionsDropdown({ dragHandle }: MoreOptionsDropdownProps) {
  const t = useTranslations("editor");
  const { slideId, isMenuOpen, setIsMenuOpen, setShowDeleteConfirm, onDuplicate } =
    useSlideEditorContext();
  const dragged = useRef(false);
  const isDragging = dragHandle?.isDragging;

  useEffect(() => {
    // Escape can end a drag before the pointer is released over the handle.
    if (isDragging) dragged.current = true;
  }, [isDragging]);

  return (
    <DropdownMenu open={isMenuOpen} onOpenChange={setIsMenuOpen}>
      <DropdownMenuTrigger
        asChild
        onPointerDown={(event) => {
          // Radix normally opens on press. Wait for a click so dragging can start.
          event.preventDefault();
          dragged.current = false;
        }}
        onKeyDown={(event) => {
          if (isDragging) event.preventDefault();
        }}
      >
        <Button
          ref={dragHandle?.setActivatorNodeRef}
          type="button"
          variant="ghost"
          size="icon"
          className={cn(
            "size-8! rounded-full border border-white/20 bg-background/80 shadow backdrop-blur-md hover:bg-background",
            dragHandle
              ? "cursor-grab touch-none active:cursor-grabbing"
              : "cursor-pointer",
          )}
          {...dragHandle?.attributes}
          {...dragHandle?.listeners}
          aria-label={t("cardMenu")}
          title={dragHandle ? t("cardHandleHint") : t("cardMenu")}
          onClick={(event) => {
            if (!dragged.current || event.detail === 0) setIsMenuOpen(true);
          }}
        >
          <GripVertical className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className={cn(PRESENTATION_PORTAL_CONTENT_CLASS, "w-48")}
      >
        <DropdownMenuItem onSelect={onDuplicate} className="cursor-pointer">
          <Copy className="mr-2 size-4" />
          {t("duplicateCard")}
        </DropdownMenuItem>

        <SlideVisibilityMenuItem ids={[slideId]} />
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => setShowDeleteConfirm(true)}
          className="cursor-pointer text-destructive focus:text-destructive"
        >
          <Trash2 className="mr-2 size-4" />
          {t("delete")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
