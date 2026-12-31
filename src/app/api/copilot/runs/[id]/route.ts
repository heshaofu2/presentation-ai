import { fail, identify, readRun } from "@/server/copilot-runs";
import { setTimeout as delay } from "node:timers/promises";
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const owner = await identify(req);
  if (typeof owner !== "string") return owner;
  const { id } = await params;
  const run = await readRun(owner, id);
  if (!run) return fail(404);
  if (!req.headers.get("accept")?.includes("text/event-stream"))
    return Response.json(run, { headers: { "Cache-Control": "no-store" } });
  // This stream only observes. Reconnects always begin with the current state.
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        let latest: typeof run | undefined = run;
        for (let i = 0; latest && !req.signal.aborted && i < 50; i++) {
          const active = ["queued", "running"].includes(latest.status);
          controller.enqueue(
            encoder.encode(
              "data: " +
                JSON.stringify(
                  active
                    ? { status: latest.status, progress: latest.progress }
                    : { status: "finished" },
                ) +
                "\n\n",
            ),
          );
          if (!active) break;
          await delay(600, null, { signal: req.signal });
          latest = await readRun(owner, id);
        }
        if (!req.signal.aborted) controller.close();
      } catch (err) {
        if (!req.signal.aborted) controller.error(err);
      }
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-store,no-transform",
      "x-accel-buffering": "no",
    },
  });
}
