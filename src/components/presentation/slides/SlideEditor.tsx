"use client";

import { DeleteConfirmDialog } from "./slide-editor/DeleteConfirmDialog";
import { MagicMenuDropdown } from "./slide-editor/MagicMenuDropdown";
import {
  MoreOptionsDropdown,
  type MoreOptionsDropdownProps,
} from "./slide-editor/MoreOptionsDropdown";
import { PaletteDropdown } from "./slide-editor/PaletteDropdown";
import {
  SlideEditorProvider,
  useSlideEditorContext,
} from "./slide-editor/SlideEditorContext";

interface SlideEditorProps extends MoreOptionsDropdownProps {
  slideId: string;
  onDuplicate?: () => void;
  onDelete?: () => void;
}

export function SlideEditor({
  slideId,
  dragHandle,
  onDuplicate,
  onDelete,
}: SlideEditorProps) {
  return (
    <SlideEditorProvider
      slideId={slideId}
      onDuplicate={onDuplicate}
      onDelete={onDelete}
    >
      <SlideEditorContent dragHandle={dragHandle} />
    </SlideEditorProvider>
  );
}

function SlideEditorContent({ dragHandle }: MoreOptionsDropdownProps) {
  const { showDeleteConfirm, setShowDeleteConfirm, onDelete } =
    useSlideEditorContext();

  return (
    <div className="flex items-center gap-1">
      <MoreOptionsDropdown dragHandle={dragHandle} />

      {/* Delete Confirmation Dialog */}
      <DeleteConfirmDialog
        open={showDeleteConfirm}
        onOpenChange={setShowDeleteConfirm}
        onConfirm={onDelete}
      />

      {/* Palette / Styling Dropdown */}
      <PaletteDropdown />

      {/* Magic Menu Dropdown */}
      <MagicMenuDropdown />
    </div>
  );
}
