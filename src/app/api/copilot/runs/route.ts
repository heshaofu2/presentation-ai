import { accessible, enqueue, fail, identify } from "@/server/copilot-runs";
import { db } from "@/server/db";
export async function POST(req: Request) {
  const owner = await identify(req);
  return typeof owner === "string" ? enqueue(req, owner) : owner;
}
export async function GET(req: Request) {
  const owner = await identify(req);
  if (typeof owner !== "string") return owner;
  const documentId = new URL(req.url).searchParams.get("documentId");
  if (!documentId) return fail(400);
  const runs = await db.copilotRun.findMany({
    where: {
      ...accessible(owner),
      documentId,
      status: { in: ["queued", "running", "review", "answered", "failed"] },
    },
    orderBy: { createdAt: "desc" },
    take: 30,
    select: { id: true, slideId: true, mode: true, status: true },
  });
  return Response.json(runs, { headers: { "Cache-Control": "no-store" } });
}
