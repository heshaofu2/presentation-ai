"use client";

import { useTranslations } from "next-intl";
import {
  BoldIcon,
  ItalicIcon,
  StrikethroughIcon,
  UnderlineIcon,
  WandSparklesIcon,
} from "lucide-react";
import { KEYS } from "platejs";
import { useEditorReadOnly } from "platejs/react";

import { AIToolbarButton } from "./ai-toolbar-button";
import { AlignToolbarButton } from "./align-toolbar-button";
import { CommentToolbarButton } from "./comment-toolbar-button";
import { FontColorPickerToolbarButton } from "./font-color-picker-toolbar-button";
import { FontFamilyToolbarButton } from "./font-family-toolbar-button";
import { FontSizeToolbarButton } from "./font-size-toolbar-button";
import { HighlightToolbarButton } from "./highlight-toolbar-button";
import {
  BulletedListToolbarButton,
  NumberedListToolbarButton,
  TodoListToolbarButton,
} from "./list-toolbar-button";
import { MarkToolbarButton } from "./mark-toolbar-button";
import { SuggestionToolbarButton } from "./suggestion-toolbar-button";
import { TextCaseToolbarButton } from "./text-case-toolbar-button";
import { TextToDiagramToolbarButton } from "./text-to-diagram-toolbar-button";
import { ToolbarGroup } from "./toolbar";
import { TurnIntoToolbarButton } from "./turn-into-toolbar-button";

export function FloatingToolbarButtons() {
  const t = useTranslations("format");
  const readOnly = useEditorReadOnly();

  return (
    <>
      {!readOnly && (
        <>
          {/* Font Controls Group */}
          <ToolbarGroup>
            <FontFamilyToolbarButton />
            <TurnIntoToolbarButton />
            <FontSizeToolbarButton />
            <FontColorPickerToolbarButton />
            <TextCaseToolbarButton />
          </ToolbarGroup>

          {/* Text Formatting Group */}
          <ToolbarGroup>
            <MarkToolbarButton nodeType={KEYS.bold} tooltip={t("boldB")}>
              <BoldIcon />
            </MarkToolbarButton>

            <MarkToolbarButton nodeType={KEYS.italic} tooltip={t("italicI")}>
              <ItalicIcon />
            </MarkToolbarButton>

            <MarkToolbarButton
              nodeType={KEYS.underline}
              tooltip={t("underlineU")}
            >
              <UnderlineIcon />
            </MarkToolbarButton>

            <MarkToolbarButton
              nodeType={KEYS.strikethrough}
              tooltip={t("strikethroughM")}
            >
              <StrikethroughIcon />
            </MarkToolbarButton>
          </ToolbarGroup>

          {/* Lists & Quote Group */}
          <ToolbarGroup>
            <TodoListToolbarButton />
            <BulletedListToolbarButton />
            <NumberedListToolbarButton />
            <HighlightToolbarButton />
            <AlignToolbarButton />
          </ToolbarGroup>

          {/* AI & Actions Group */}
          <ToolbarGroup>
            <AIToolbarButton tooltip={t("aICommands")}>
              <WandSparklesIcon />
            </AIToolbarButton>

            <TextToDiagramToolbarButton />
            <CommentToolbarButton />
            <SuggestionToolbarButton />
          </ToolbarGroup>
        </>
      )}
    </>
  );
}
