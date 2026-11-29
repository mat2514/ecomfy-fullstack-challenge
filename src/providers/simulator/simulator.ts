import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { AgentEndpoint, CallRef, NormalizedProviderEvent, TelephonyProvider } from '../../domain/ports.js';

/** Cuerpo del webhook simulado (lo que "enviaría" el proveedor). */
export const simWebhookSchema = z.object({
  eventId: z.string().min(1).max(120),
  type: z.enum(['incoming', 'bridged', 'hangup']),
  callId: z.string().min(1).max(120),
  occurredAt: z.string().datetime().optional(),
  from: z.string().min(3).max(40).optional(),
  campaign: z.string().min(1).max(60).optional(),
  product: z.string().min(1).max(40).optional(),
});
export type SimWebhook = z.infer<typeof simWebhookSchema>;

export function normalizeSimWebhook(b: SimWebhook): NormalizedProviderEvent {
  return {
    provider: 'simulator',
    providerEventId: b.eventId,
    providerCallId: b.callId,
    type: b.type,
    occurredAt: b.occurredAt ?? new Date().toISOString(),
    fromNumber: b.from,
    campaignId: b.campaign,
    product: b.product,
  };
}

/**
 * Proveedor simulado: no hay telefonía real. Hace sonar "en lógica" (la notificación a los agentes la envía
 * el gateway WebSocket) y emula el puente: tras SIM_BRIDGE_DELAY_MS envía el webhook `bridged` como lo haría
 * un proveedor real. Las llamadas entrantes y los colgados se simulan vía POST /webhooks/simulator.
 */
export class SimulatorProvider implements TelephonyProvider {
  readonly name = 'simulator';
  private sink: ((e: NormalizedProviderEvent) => Promise<unknown>) | null = null;
  private timers = new Set<NodeJS.Timeout>();
  readonly log: Array<{ op: string; callId: string; agents?: string[] }> = [];

  constructor(private bridgeDelayMs: number, private keepLog = false) {}

  setEventSink(fn: (e: NormalizedProviderEvent) => Promise<unknown>) { this.sink = fn; }

  private rec(op: string, callId: string, agents?: string[]) {
    if (this.keepLog) this.log.push({ op, callId, agents });
  }

  async ringAgents(call: CallRef, agents: AgentEndpoint[]) { this.rec('ring', call.callId, agents.map((a) => a.agentId)); }
  async cancelRing(call: CallRef, agentIds: string[]) { this.rec('cancel', call.callId, agentIds); }
  async hangup(call: CallRef) { this.rec('hangup', call.callId); }

  async bridge(call: CallRef) {
    this.rec('bridge', call.callId);
    const t = setTimeout(() => {
      this.timers.delete(t);
      this.sink?.({
        provider: 'simulator', providerEventId: `evt_${randomUUID()}`, providerCallId: call.providerCallId,
        type: 'bridged', occurredAt: new Date().toISOString(),
      }).catch((e) => console.error('[simulator] bridged falló:', e));
    }, this.bridgeDelayMs);
    this.timers.add(t);
  }

  close() { for (const t of this.timers) clearTimeout(t); this.timers.clear(); }
}
