import { pageLayouts } from "@/components/notebook/presentation/editor/component-options";
import { z } from "zod";

const index = z.number().int().nonnegative().max(100000);
const path = z.array(index).min(1).max(40);
const text = z.string().max(12000);
const color = z.string().regex(/^#[\da-f]{6}$/i);
const values = z.array(text).min(1).max(240);
const operation = z.union([
  z
    .object({
      op: z.literal("chart"),
      path,
      type: z.string().regex(/^chart-[a-z-]+$/),
    })
    .strict(),
  z.object({ op: z.literal("background"), path, color }).strict(),
  z
    .object({ op: z.enum(["insertColumn", "insertRow"]), path, index, values })
    .strict(),
  z.object({ op: z.enum(["deleteColumn", "deleteRow"]), path, index }).strict(),
  z.object({ op: z.literal("delete"), index }).strict(),
  z.object({ op: z.literal("move"), index, to: index }).strict(),
  z
    .object({
      op: z.literal("layout"),
      width: z.enum(["S", "M", "L"]).optional(),
      alignment: z.enum(["start", "center", "end"]).optional(),
      layoutType: z
        .enum(["left", "right", "vertical", "background", "none"])
        .optional(),
      bgColor: color.optional(),
    })
    .strict(),
]);
// Only the editor may resolve a text reference to a numeric leaf path.
export type CardOperation =
  | z.infer<typeof operation>
  | { op: "text"; path: number[]; value: string };
const message = z.string().trim().min(1).max(16000);
export const selection = z.object({
  kind: z.enum(["caret", "text", "blocks", "cells"]),
  paths: z.array(path).min(1).max(512),
  text: z.string().max(16000).optional(),
  offsets: z.tuple([index, index]).optional(),
  cells: z
    .array(z.tuple([index, index]))
    .max(512)
    .optional(),
  ancestors: z.array(z.string()).max(40).optional(),
});
export type CardSelection = z.infer<typeof selection>;
export const chat = z.object({
  page: index.optional(),
  role: z.enum(["user", "assistant"]),
  content: message,
});
export type ChatMessage = z.infer<typeof chat>;

const id = z.string().min(1).max(180);
export const scopeSchema = z.object({
  mode: z.enum(["slide", "deck"]),
  slideId: id,
});
export type Scope = z.infer<typeof scopeSchema>;

const layout = z.enum(pageLayouts).optional();
const xml = z.string().min(1).max(70000);
const anchor = id
  .nullable()
  .describe("Page ID to place after, null for first position");
export const writeSchema = z
  .object({
    id,
    xml,
    layout,
    index: index
      .optional()
      .describe("First top-level block, omit for full page"),
    count: index.optional().describe("Blocks to replace, 0 for insertion"),
  })
  .strict();
export const insertSchema = z.object({ after: anchor, xml, layout }).strict();
export const moveSchema = z.object({ id, after: anchor }).strict();
export const deleteSchema = z.object({ id }).strict();
export const themeSchema = z
  .object({
    theme: id,
    colors: z
      .object({
        primary: color.optional(),
        accent: color.optional(),
        background: color.optional(),
        text: color.optional(),
        heading: color.optional(),
        smartLayout: color.optional(),
        cardBackground: color.optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export const editSchema = z
  .object({
    id,
    operations: z
      .array(
        z.union([
          operation,
          z.object({ op: z.literal("text"), ref: id, value: text }).strict(),
        ]),
      )
      .min(1)
      .max(500),
  })
  .strict();
export const changeSchema = z.discriminatedUnion("op", [
  writeSchema.extend({ op: z.literal("rewrite") }),
  insertSchema.extend({ op: z.literal("insert") }),
  moveSchema.extend({ op: z.literal("move") }),
  deleteSchema.extend({ op: z.literal("delete") }),
  themeSchema.extend({ op: z.literal("theme") }),
  editSchema.extend({ op: z.literal("edit") }),
]);
export type Change = z.infer<typeof changeSchema>;
