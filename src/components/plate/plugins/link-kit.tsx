"use client";

import { LinkPlugin } from "@platejs/link/react";
import { IS_APPLE } from "platejs";

import { LinkElement } from "@/components/plate/ui/link-node";
import { LinkFloatingToolbar } from "@/components/plate/ui/link-toolbar";

export const LinkKit = [
  LinkPlugin.configure({
    options: {
      triggerFloatingLinkHotkeys: IS_APPLE ? "meta+k" : "meta+k, ctrl+k",
    },
    render: {
      node: LinkElement,
      afterEditable: () => <LinkFloatingToolbar />,
    },
  }),
];
