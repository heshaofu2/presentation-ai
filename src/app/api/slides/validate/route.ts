import { slideImport } from "@/server/slide-import";
export function POST(request: Request) {
  return slideImport(request, false);
}
