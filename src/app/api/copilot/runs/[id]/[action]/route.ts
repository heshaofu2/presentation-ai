import { decide, identify } from "@/server/copilot-runs";
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string; action: string }> },
) {
  const owner = await identify(req);
  if (typeof owner !== "string") return owner;
  const { id, action } = await params;
  return decide(req, owner, id, action);
}
