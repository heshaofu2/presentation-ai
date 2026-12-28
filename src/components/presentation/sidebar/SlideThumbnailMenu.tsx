import { Copy, Ellipsis, Trash2 } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";

import { PRESENTATION_PORTAL_CONTENT_CLASS } from "@/components/presentation/overlay-layers";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function SlideThumbnailMenu({
  children,
  index,
  count,
  onDuplicate,
  onDelete,
}: {
  children: ReactNode;
  index: number;
  count: number;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const action = useRef<(() => void) | null>(null);
  const label = count > 1 ? ` ${count} 张卡片` : "卡片";

  return (
    <div
      className="group/thumbnail relative flex flex-col"
      onContextMenu={(event) => {
        event.preventDefault();
        setOpen(true);
      }}
    >
      {children}
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger
          aria-label={`第 ${index + 1} 张卡片操作`}
          className="absolute top-1 right-1 z-10 flex size-6 items-center justify-center rounded-md border bg-background text-foreground opacity-0 shadow-sm hover:bg-accent focus-visible:opacity-100 group-hover/thumbnail:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100"
        >
          <Ellipsis className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          side="right"
          className={PRESENTATION_PORTAL_CONTENT_CLASS}
          onCloseAutoFocus={(event) => {
            // Wait until the closing menu releases focus before moving it.
            if (!action.current) return;
            event.preventDefault();
            action.current();
            action.current = null;
          }}
        >
          <DropdownMenuItem
            onSelect={() => {
              action.current = onDuplicate;
            }}
          >
            <Copy />
            复制{label}
          </DropdownMenuItem>
          <DropdownMenuItem
            className="text-destructive focus:text-destructive"
            onSelect={() => {
              action.current = onDelete;
            }}
          >
            <Trash2 />
            删除{label}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
