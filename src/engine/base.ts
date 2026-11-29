import type { Pool, PoolClient } from 'pg';
import type { Clock } from '../domain/clock.js';
import type { AgentEndpoint, CallRef, NormalizedProviderEvent, TelephonyProvider } from '../domain/ports.js';
import {
  DomainError, PRODUCTS, publicAgentStatus,
  type ClaimResult, type SettableAgentStatus,
} from '../domain/types.js';
import type { BusMessage, EventBus } from '../realtime/bus.js';

type Row = Record<string, any>;

export interface EngineConfig {
  queueMaxWaitMs: number;
  ringTimeoutMs: number;
  disconnectGraceMs: number;
  postAcceptGraceMs: number;
  wrapUpMs: number;
}

export interface IngestResult {
  duplicate: boolean;
  callId?: string;
  ignored?: string;
}

/** Efectos que se ejecutan SOLO después de que la transacción confirma (commit). */
export class Unit {
  events: BusMessage[] = [];
  after: Array<() => Promise<void>> = [];
  freedAgents = false;
}

/** Se lanza dentro de una transacción para revertirla cuando el reclamo ya no es válido. */
export class ClaimAbort extends Error {}

export const d = (ms: number) => new Date(ms);

export class EngineBase {
  protected background = new Set<Promise<unknown>>();
  protected kicking = false;
  protected kickAgain = false;

  constructor(
    protected deps: { pool: Pool; provider: TelephonyProvider; bus: EventBus; clock: Clock; cfg: EngineConfig },
  ) {}

  get cfg() { return this.deps.cfg; }
  protected now() { return this.deps.clock.now(); }

  /** Espera a que terminen las tareas en segundo plano. Útil en pruebas. */
  async idle(): Promise<void> {
    while (this.background.size) await Promise.allSettled([...this.background]);
  }

  protected track<T>(p: Promise<T>): void {
    const q: Promise<unknown> = p.catch((e) => console.error('[engine] tarea en segundo plano falló:', e)).finally(() => this.background.delete(q));
    this.background.add(q);
  }

  protected kickQueue(): void { throw new Error('override'); }

  protected async tx<T>(fn: (c: PoolClient, u: Unit) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const c = await this.deps.pool.connect();
      const u = new Unit();
      let result: T;
      try {
        await c.query('BEGIN');
        result = await fn(c, u);
        await c.query('COMMIT');
      } catch (e: any) {
        try { await c.query('ROLLBACK'); } catch { /* conexión rota */ }
        c.release();
        // Interbloqueo (40P01) o fallo de serialización (40001): se reintenta, no se oculta.
        if ((e?.code === '40P01' || e?.code === '40001') && attempt < 4) continue;
        throw e;
      }
      c.release();
      await this.flush(u);
      return result;
    }
  }

  protected async flush(u: Unit): Promise<void> {
    for (const m of u.events) this.deps.bus.publish(m);
    for (const fn of u.after) {
      try { await fn(); } catch (e) { console.error('[engine] efecto posterior falló:', e); }
    }
    if (u.freedAgents) this.kickQueue();
  }

  protected async logEvent(
    c: { query: PoolClient['query'] },
    callId: string | null, agentId: string | null, type: string,
    payload: Record<string, unknown> = {}, at = this.now(),
  ): Promise<number> {
    const r = await c.query(
      'INSERT INTO call_events(call_id, agent_id, type, payload, occurred_at) VALUES ($1,$2,$3,$4,$5) RETURNING id',
      [callId, agentId, type, JSON.stringify(payload), d(at)],
    );
    return r.rows[0].id as number;
  }

  protected dirty(u: Unit, callIds: string[] = [], agentIds: string[] = []) {
    u.events.push({ t: 'dirty', callIds, agentIds });
  }

  protected callRef(r: Row): CallRef {
    return { callId: r.id, providerCallId: r.provider_call_id, campaignId: r.campaign_id, product: r.product, fromNumber: r.from_number };
  }
}
export type { AgentEndpoint, NormalizedProviderEvent, ClaimResult, SettableAgentStatus, PoolClient, Row };
export { DomainError, PRODUCTS, publicAgentStatus };
