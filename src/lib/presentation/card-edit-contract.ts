import { z } from "zod";
import { type CardSelection } from "./copilot-contract";

export const cardLayoutSchema = z.object({
  orientation: z.enum(["horizontal", "vertical"]),
  boxType: z.enum(["outline", "sideline"]),
});

export type CardLayout = z.infer<typeof cardLayoutSchema>;

export const cardEditResultSchema = z.discriminatedUnion("operation", [
  z.object({
    operation: z.literal("rewrite"),
    text: z.array(z.string().min(1)),
  }),
  z.object({
    operation: z.literal("layout"),
    layout: cardLayoutSchema,
  }),
]);

export type CardEditRequest = {
  id: string;
  slideId: string;
  prompt: string;
  operation: "rewrite" | "layout" | "conversation";
  selection?: CardSelection | null;
};
