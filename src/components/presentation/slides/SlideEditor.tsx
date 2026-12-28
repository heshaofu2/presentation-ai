"use client";

import { DeleteConfirmDialog } from "./slide-editor/DeleteConfirmDialog";
import { MagicMenuDropdown } from "./slide-editor/MagicMenuDropdown";
import { MoreOptionsDropdown } from "./slide-editor/MoreOptionsDropdown";
import { PaletteDropdown } from "./slide-editor/PaletteDropdown";
import {
  SlideEditorProvider,
  useSlideEditorContext,
} from "./slide-editor/SlideEditorContext";

interface SlideEditorProps {
  slideId: string;
  onDuplicate?: () => void;
  onDelete?: () => void;
}

export function SlideEditor({
  slideId,
  onDuplicate,
  onDelete,
}: SlideEditorProps) {
  return (
    <SlideEditorProvider
      slideId={slideId}
      onDuplicate={onDuplicate}
      onDelete={onDelete}
    >
      <SlideEditorContent />
    </SlideEditorProvider>
  );
}

function SlideEditorContent() {
  const { showDeleteConfirm, setShowDeleteConfirm, onDelete } =
    useSlideEditorContext();

  return (
    <div className="flex items-center gap-1">
      {/* More Options Dropdown */}
      <MoreOptionsDropdown />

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
