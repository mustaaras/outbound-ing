import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthedUser } from "@/lib/auth-helper";
import { startOutboundWorker, getWorkerStatus } from "@/lib/outbound/worker";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const user = await getAuthedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  startOutboundWorker();

  const url = new URL(request.url);
  const sinceParam = url.searchParams.get("since");
  let lastSeenAt = sinceParam
    ? new Date(sinceParam)
    : new Date(Date.now() - 60_000);
  if (Number.isNaN(lastSeenAt.getTime())) {
    lastSeenAt = new Date(Date.now() - 60_000);
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      let cancelled = false;
      const seenIds = new Set<string>();

      const sendEvent = (data: unknown) => {
        if (cancelled) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
        } catch {
          cancelled = true;
        }
      };

      const abortHandler = () => {
        cancelled = true;
      };
      request.signal.addEventListener("abort", abortHandler);

      try {
        while (!cancelled) {
          try {
            const newEvents = await db.outboundEvent.findMany({
              where: {
                createdAt: { gte: lastSeenAt },
                campaign: { userId: user.id },
              },
              orderBy: { createdAt: "asc" },
              take: 50,
              select: {
                id: true,
                campaignId: true,
                level: true,
                scope: true,
                message: true,
                createdAt: true,
              },
            });

            const fresh = newEvents.filter((ev) => !seenIds.has(ev.id));
            if (fresh.length > 0) {
              for (const ev of fresh) seenIds.add(ev.id);
              if (seenIds.size > 500) {
                const arr = Array.from(seenIds).slice(-250);
                seenIds.clear();
                for (const id of arr) seenIds.add(id);
              }
              lastSeenAt = fresh[fresh.length - 1].createdAt;
              sendEvent({
                type: "events",
                events: fresh,
                worker: getWorkerStatus(),
              });
            } else {
              sendEvent({
                type: "heartbeat",
                worker: getWorkerStatus(),
              });
            }
          } catch (err: unknown) {
            sendEvent({
              type: "error",
              message: err instanceof Error ? err.message : String(err),
            });
          }

          await new Promise((resolve) => setTimeout(resolve, 2500));
        }
      } finally {
        request.signal.removeEventListener("abort", abortHandler);
      }
    },
    cancel() {},
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
