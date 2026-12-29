import { EventEmitter } from "events";

export interface StreamEvent {
  id: number;
  type:
    | "hazard:created"
    | "hazard:voted"
    | "hazard:status"
    | "hazard:expired"
    | "connected"
    | "heartbeat";
  data: unknown;
  ts: string;
}

class HazardEventBus {
  private emitter = new EventEmitter();
  private seq = 0;

  constructor() {
    this.emitter.setMaxListeners(500);
  }

  publish(type: StreamEvent["type"], data: unknown): StreamEvent {
    const event: StreamEvent = {
      id: ++this.seq,
      type,
      data,
      ts: new Date().toISOString(),
    };
    this.emitter.emit("event", event);
    return event;
  }

  subscribe(listener: (event: StreamEvent) => void): () => void {
    this.emitter.on("event", listener);
    return () => {
      this.emitter.off("event", listener);
    };
  }
}

const globalForBus = globalThis as unknown as { __roadAlertBus?: HazardEventBus };
export const hazardBus = globalForBus.__roadAlertBus ?? new HazardEventBus();
if (!globalForBus.__roadAlertBus) {
  globalForBus.__roadAlertBus = hazardBus;
}
