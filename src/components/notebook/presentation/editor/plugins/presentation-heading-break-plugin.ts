import { KEYS, PathApi } from "platejs";
import { createPlatePlugin } from "platejs/react";

import { PRESENTATION_TITLE_ELEMENT } from "@/lib/presentation/element-keys";

import { isEmptyTextBlock } from "../utils/empty-text-block";

const headingTypes = new Set<string>([
  ...KEYS.heading,
  PRESENTATION_TITLE_ELEMENT,
]);

export const PresentationHeadingBreakPlugin = createPlatePlugin({
  key: "presentation-heading-break",
}).overrideEditor(({ editor, tf: { insertBreak } }) => ({
  transforms: {
    insertBreak() {
      const entry = editor.api.block();
      if (!entry) return insertBreak();

      const [block, path] = entry;
      if (
        path.length !== 1 ||
        !headingTypes.has(block.type) ||
        block.listStyleType ||
        !editor.api.isCollapsed() ||
        !editor.api.isAt({ end: true }) ||
        editor.api.isEmpty(path)
      ) {
        return insertBreak();
      }

      const nextPath = PathApi.next(path);
      const next = editor.api.node(nextPath)?.[0];
      if (next?.type !== KEYS.p || !isEmptyTextBlock(next)) {
        return insertBreak();
      }

      editor.tf.select(nextPath, { edge: "start" });
    },
  },
}));
