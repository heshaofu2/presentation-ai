import { componentRule } from "@/components/notebook/presentation/editor/component-dsl";
import { type PlateSlide } from "@/components/notebook/presentation/utils/parser";
import {
  changeSchema,
  type Change,
  type Scope,
} from "@/lib/presentation/copilot-contract";
import { importSlideXml, SlideInputError } from "@/lib/presentation/import-dsl";
import { themes } from "@/lib/presentation/themes";

// Only completed workspaces may supply a final page. The model input
// schema deliberately has no such operation.
export type CompiledChange =
  | { op: "replace"; id: string; page: PlateSlide }
  | Exclude<Change, { xml: string }>
  | (Omit<Extract<Change, { op: "rewrite" }>, "xml"> & { page: PlateSlide })
  | {
      op: "insert";
      after: string | null;
      page: PlateSlide;
      prepared?: boolean;
    };

export async function compileChanges(
  input: Change[],
  scope: Scope,
  owner: string,
  assets = new Set<string>(),
) {
  const images = { ownerId: owner, pages: new Map<string, number>() };
  const result: CompiledChange[] = input.map((raw) => {
    const item = changeSchema.parse(raw);
    if (
      scope.mode === "slide" &&
      !(
        (item.op === "edit" || item.op === "rewrite") &&
        item.id === scope.slideId
      )
    )
      throw new Error("Outside slide scope");
    if (item.op === "theme" && !Object.hasOwn(themes, item.theme))
      throw new Error("Unknown theme");
    if (!("xml" in item)) return item;
    const { xml, layout, ...target } = item;
    const partial = target.op === "rewrite" && target.index !== undefined;
    if (target.op === "rewrite" && partial !== (target.count !== undefined))
      throw new Error("Use index and count together");
    if (/<\/?(?:PRESENTATION|SECTION)\b/i.test(xml))
      throw new Error("Supply only SECTION children");
    if (partial && layout) throw new Error("Use layout only for a whole page");
    const attr = layout ? ' layout="' + layout + '"' : "";
    const [page] = importSlideXml(
      "<PRESENTATION><SECTION" + attr + ">" + xml + "</SECTION></PRESENTATION>",
      1,
      !partial,
      images,
    );
    if (!page || (partial && page.rootImage))
      throw new Error("Use a full page for root images");
    if (page.rootImage && !page.layoutType) {
      page.layoutType = "left";
      page.rootImage.layoutType = "left";
    }
    return { ...target, page };
  });
  for (const asset of images.pages.keys()) assets.add(asset);
  return result;
}

export function describeFailure(reason: unknown) {
  if (reason instanceof SlideInputError) {
    const path = reason.path
      .split("/")
      .filter((t) => t !== "SECTION" && t !== "PRESENTATION");
    const parent = path
      .slice(0, -1)
      .reverse()
      .map(componentRule)
      .find((r) => r?.example);
    const example =
      parent?.example ?? componentRule(path.at(-1) ?? "")?.example;
    return [
      reason.code,
      reason.path,
      reason.message,
      example ? "Editor example: " + example : "",
    ]
      .join(" ")
      .trim();
  }
  return reason instanceof Error
    ? reason.message.slice(0, 500)
    : "Invalid tool arguments";
}
