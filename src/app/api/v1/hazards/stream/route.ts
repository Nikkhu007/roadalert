import { hazardBus, type StreamEvent } from "@/lib/events";
import { sweepExpiredHazards } from "@/lib/hazards";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const encoder = new TextEncoder();

  let unsubscribe: (() => void) | null = null;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let sweepTimer: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream({
    start(controller) {
      const send = (event: StreamEvent) => {
        try {
          const chunk = `id: ${event.id}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
          controller.enqueue(encoder.encode(chunk));
        } catch {
          // stream likely closed
        }
      };

      send({
        id: 0,
        type: "connected",
        data: { status: "live" },
        ts: new Date().toISOString(),
      });

      unsubscribe = hazardBus.subscribe(send);

      heartbeatTimer = setInterval(() => {
        send({
          id: 0,
          type: "heartbeat",
          data: { ok: true },
          ts: new Date().toISOString(),
        });
      }, 20_000);

      sweepTimer = setInterval(() => {
        try {
          sweepExpiredHazards();
        } catch {
          // keep stream alive on transient sweep issue
        }
      }, 30_000);

      request.signal.addEventListener("abort", () => {
        if (heartbeatTimer) clearInterval(heartbeatTimer);
        if (sweepTimer) clearInterval(sweepTimer);
        if (unsubscribe) unsubscribe();
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
    cancel() {
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      if (sweepTimer) clearInterval(sweepTimer);
      if (unsubscribe) unsubscribe();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
