"use client";

import { CalloutPlugin } from "@platejs/callout/react";
import { KEYS, PathApi } from "platejs";

import { CalloutElement } from "@/components/plate/ui/callout-node";

export const CalloutKit = [
  CalloutPlugin.configure({
    node: {
      component: CalloutElement,
    },
    rules: {
      break: { empty: "default" },
    },
  }).overrideEditor(({ editor, tf: { insertFragment } }) => ({
    transforms: {
      insertFragment(fragment, options) {
        const selection = editor.selection;
        const block = selection && editor.api.block({ at: selection.anchor });
        if (
          options?.at ||
          !selection ||
          block?.[0].type !== KEYS.callout ||
          !PathApi.isAncestor(block[1], selection.focus.path)
        ) {
          return insertFragment(fragment, options);
        }

        // Older callouts hold inline content directly. Paste into a paragraph
        // inside the callout so a block fragment cannot replace the callout.
        const path = block[1];
        editor.tf.withoutNormalizing(() => {
          editor.tf.wrapNodes(
            { type: KEYS.p, children: [] },
            {
              at: path,
              match: (_node, childPath) => childPath.length === path.length + 1,
            },
          );
          insertFragment(fragment, options);
        });
      },
    },
  })),
];
