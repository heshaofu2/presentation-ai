import { type PlateSlide } from "@/components/notebook/presentation/utils/parser";
import { type NotebookAgentToolCall } from "@/lib/notebook/agent-activity";
import { type NotebookSelectedChunk } from "@/lib/notebook/attachments";
import { type PresentationCustomization } from "@/lib/presentation/customization";

export type PresentationPatch = {
  id: string;
  content?: {
    slides: PlateSlide[];
    config?: Record<string, unknown>;
  };
  title?: string;
  theme?: string;
  prompt?: string;
  outline?: string[];
  searchResults?: Array<{ query: string; results: unknown[] }>;
  toolCalls?: NotebookAgentToolCall[];
  selectedChunks?: NotebookSelectedChunk[];
  imageSource?: string;
  presentationStyle?: string;
  customization?: PresentationCustomization;
  language?: string;
  thumbnailUrl?: string | null;
};
