import { type CardSelection } from "./copilot-contract";

export type CardEditRequest = {
  id: string;
  slideId: string;
  prompt: string;
  resume?: boolean;
  operation: "rewrite" | "layout" | "conversation";
  mode?: "slide" | "deck";
  selection?: CardSelection | null;
};
