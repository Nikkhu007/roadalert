import { hazardBus, type StreamEvent } from "@/lib/events";
import { sweepExpiredHazards } from "@/lib/hazards";
import { adjustSseClients } from "@/lib/metrics";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const encoder = new TextEncoder();

  let unsubscribe: (() => void) | null = null;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let sweepTimer: ReturnType<typeof setInterval> | null = null;
  let cleaned = false;

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    adjustSseClients(-1);
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    if (sweepTimer) clearInterval(sweepTimer);
    if (unsubscribe) unsubscribe();
  };

  const stream = new ReadableStream({
    start(controller) {
      adjustSseClients(1);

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
        cleanup();
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
    cancel() {
      cleanup();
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
