/** Mensajes internos del bus de eventos. En multi-instancia esto iría sobre Redis/NOTIFY (propuesta). */
export type BusMessage =
  | { t: 'to_agents'; agentIds: string[]; seq: number; type: string; ts: number; data: Record<string, unknown> }
  | { t: 'dirty'; callIds?: string[]; agentIds?: string[] };

export interface EventBus {
  publish(msg: BusMessage): void;
  subscribe(fn: (msg: BusMessage) => void): () => void;
}

export class InProcessBus implements EventBus {
  private subs = new Set<(m: BusMessage) => void>();
  publish(msg: BusMessage) {
    for (const s of this.subs) {
      try { s(msg); } catch { /* un suscriptor roto no debe afectar al motor */ }
    }
  }
  subscribe(fn: (m: BusMessage) => void) {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }
}
