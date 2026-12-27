import { createTPlatePlugin } from "platejs/react";

import { isEmptyTextBlock } from "../utils/empty-text-block";

export const EmptyBlockPlugin = createTPlatePlugin({
  key: "only-when-empty",
  handlers: {
    onDOMBeforeInput: ({ editor, event }) => {
      // A composing keydown can be followed by a plain delete beforeinput.
      if (!editor.api.isComposing()) return;
      const input = "nativeEvent" in event ? event.nativeEvent : event;
      if (
        input instanceof InputEvent &&
        (input.inputType === "deleteContentBackward" ||
          input.inputType === "deleteContentForward")
      ) {
        return true;
      }
    },
    onKeyDown: ({ editor, event }) => {
      if (
        event.defaultPrevented ||
        (event.key !== "Backspace" && event.key !== "Delete") ||
        event.nativeEvent.isComposing ||
        editor.api.isComposing() ||
        !editor.api.isCollapsed()
      ) {
        return;
      }

      const blockEntry = editor.api.block();
      if (!blockEntry) return;

      const [block, blockPath] = blockEntry;
      const blockIndex = blockPath[0];

      if (
        blockIndex === undefined ||
        blockPath.length !== 1 ||
        editor.children.length <= 1 ||
        !isEmptyTextBlock(block)
      ) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      const nextSelectionIndex =
        blockIndex < editor.children.length - 1 ? blockIndex : blockIndex - 1;

      editor.tf.removeNodes({ at: blockPath });

      if (nextSelectionIndex >= 0 && editor.children[nextSelectionIndex]) {
        editor.tf.select([nextSelectionIndex]);
      }

      return true;
    },
    onChange: ({ editor, value }) => {
      // Check if the editor effectively has no children or is in an invalid state
      const isEmpty = !value || value.length === 0;
      if (isEmpty) {
        // Insert a default paragraph if completely empty
        editor.tf.insertNode({
          type: "p", // Make sure this matches your paragraph type key
          children: [{ text: "" }],
        });
      }
    },
  },
});
