import { ClaimsLayer } from './claims.js';
import { d, DomainError, type Row } from './base.js';
import { computeMetrics } from './metrics.js';

export type { EngineConfig, IngestResult } from './base.js';

export class Engine extends ClaimsLayer {
  /** Idempotente y seguro con varias instancias: todo son UPDATE condicionales atómicos. */
  async sweep() {
    const now = this.now();
    const out = { expired: 0, disconnected: 0, failed: 0, wrapUpDone: 0, redispatched: 0 };

    // 1) Llamadas vencidas -> NO_ANSWER
    out.expired = await this.tx(async (c, u) => {
      const exp = await c.query(
        `SELECT id FROM calls
         WHERE status IN ('RECEIVED','QUEUED','RINGING')
           AND ((first_ring_at IS NULL AND queue_expires_at <= $1) OR (first_ring_at IS NOT NULL AND ring_expires_at <= $1))
         ORDER BY id LIMIT 200 FOR UPDATE SKIP LOCKED`,
        [d(now)],
      );
      if (!exp.rowCount) return 0;
      const ids = exp.rows.map((r) => r.id as string);
      const up = await c.query(
        `UPDATE calls SET status='NO_ANSWER', ended_at=$2, ended_by='system', needs_callback=true,
                end_reason = CASE WHEN first_ring_at IS NULL THEN 'no_agents_available' ELSE 'ring_timeout' END
         WHERE id = ANY($1::uuid[]) RETURNING id, provider_call_id, campaign_id, product, from_number, end_reason`,
        [ids, d(now)],
      );
      await this.cancelAllAttempts(c, u, up.rows, 'expired', now);
      for (const r of up.rows) await this.logEvent(c, r.id, null, 'call.no_answer', { reason: r.end_reason });
      this.dirty(u, ids);
      return up.rowCount ?? 0;
    });

    // 2) Agentes sin socket pasada la gracia
    const lost = await this.deps.pool.query(
      `SELECT id, status, current_call_id, socket_lost_at FROM agents WHERE socket_lost_at IS NOT NULL AND status <> 'DISCONNECTED'`,
    );
    for (const a of lost.rows) {
      const lostFor = now - new Date(a.socket_lost_at).getTime();
      if (a.status === 'BUSY' && a.current_call_id) {
        if (lostFor < this.cfg.postAcceptGraceMs) continue;
        const done = await this.tx(async (c, u) => {
          const row = await this.lockAgentAndCall(c, a.id);
          if (!row || row.status !== 'BUSY' || !row.current_call_id || !row.socket_lost_at) return false;
          const cr = await c.query('SELECT * FROM calls WHERE id=$1', [row.current_call_id]);
          await this.failAssigned(c, u, cr.rows[0], 'agent_lost_after_accept');
          return true;
        });
        if (done) out.failed++;
      } else if (lostFor >= this.cfg.disconnectGraceMs) {
        const done = await this.tx(async (c, u) => {
          const row = await this.lockAgentAndCall(c, a.id);
          if (!row || row.status === 'DISCONNECTED' || !row.socket_lost_at) return false;
          if (row.status === 'BUSY' && row.current_call_id) return false;
          if (row.status === 'RINGING' && row.current_call_id) {
            await this.cancelAgentAttempt(c, u, row.current_call_id, a.id, 'disconnect');
          }
          await c.query(
            `UPDATE agents SET status='DISCONNECTED', current_call_id=NULL, available_at=NULL, socket_lost_at=NULL, status_changed_at=$2 WHERE id=$1`,
            [a.id, d(now)],
          );
          await this.logEvent(c, null, a.id, 'agent.disconnected', { reason: 'socket_lost', lostForMs: lostFor });
          this.dirty(u, [], [a.id]);
          return true;
        });
        if (done) out.disconnected++;
      }
    }

    // 3) Fin de wrap-up -> disponible
    const wr = await this.deps.pool.query(
      `UPDATE agents SET status='AVAILABLE', available_at=NULL, status_changed_at=$1
       WHERE status='WRAP_UP' AND available_at <= $1 RETURNING id`,
      [d(now)],
    );
    out.wrapUpDone = wr.rowCount ?? 0;
    if (out.wrapUpDone) this.deps.bus.publish({ t: 'dirty', agentIds: wr.rows.map((r) => r.id) });

    // 4) Llamadas RECEIVED atascadas (caída entre ingesta y despacho)
    const stale = await this.deps.pool.query(
      `SELECT id FROM calls WHERE status='RECEIVED' AND received_at <= $1 ORDER BY received_at LIMIT 100`,
      [d(now - 1000)],
    );
    for (const r of stale.rows) { await this.dispatchCall(r.id); out.redispatched++; }
    if (out.wrapUpDone || out.expired || out.disconnected) this.kickQueue();
    return out;
  }

  /** Al arrancar no hay sockets: nadie puede estar disponible ni sonando. */
  async recoverOnBoot(): Promise<void> {
    const now = this.now();
    await this.tx(async (c, u) => {
      const stuck = await c.query(`SELECT id, current_call_id FROM agents WHERE status IN ('AVAILABLE','RINGING','WRAP_UP') FOR UPDATE`);
      const calls = [...new Set(stuck.rows.map((r) => r.current_call_id).filter(Boolean))] as string[];
      if (calls.length) {
        await c.query('SELECT id FROM calls WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE', [calls]);
        await c.query(
          `UPDATE dispatch_attempts SET state='CANCELLED', resolved_at=$2, resolution_reason='server_restart'
           WHERE call_id = ANY($1::uuid[]) AND state='RINGING'`, [calls, d(now)]);
        await c.query(`UPDATE calls SET status='QUEUED' WHERE id = ANY($1::uuid[]) AND status='RINGING'`, [calls]);
      }
      await c.query(
        `UPDATE agents SET status='DISCONNECTED', current_call_id=NULL, available_at=NULL, socket_lost_at=NULL, status_changed_at=$1
         WHERE status IN ('AVAILABLE','RINGING','WRAP_UP')`, [d(now)]);
      this.dirty(u, calls, stuck.rows.map((r) => r.id));
    });
  }

  // ------------------------------------------------ lecturas
  private callSelect = `
    SELECT c.id, c.provider, c.provider_call_id, c.from_number, c.campaign_id, c.product, c.status,
           c.received_at, c.first_ring_at, c.ring_expires_at, c.assigned_at, c.bridged_at, c.ended_at,
           c.end_reason, c.ended_by, c.needs_callback, c.winner_agent_id, w.name AS winner_name,
           (EXTRACT(EPOCH FROM (c.assigned_at - c.received_at)) * 1000)::float8 AS assignment_ms,
           (EXTRACT(EPOCH FROM (COALESCE(c.assigned_at, c.ended_at) - c.first_ring_at)) * 1000)::float8 AS ring_ms,
           (EXTRACT(EPOCH FROM (c.bridged_at - c.assigned_at)) * 1000)::float8 AS provider_connect_ms
    FROM calls c LEFT JOIN agents w ON w.id = c.winner_agent_id`;

  private callView(r: Row) {
    const iso = (v: any) => (v ? new Date(v).toISOString() : null);
    return {
      id: r.id as string, providerCallId: r.provider_call_id as string, fromNumber: r.from_number as string,
      campaignId: r.campaign_id as string, product: r.product as string, status: r.status as string,
      receivedAt: iso(r.received_at), firstRingAt: iso(r.first_ring_at), ringExpiresAt: iso(r.ring_expires_at),
      assignedAt: iso(r.assigned_at), bridgedAt: iso(r.bridged_at), endedAt: iso(r.ended_at),
      endReason: (r.end_reason as string | null) ?? null, endedBy: (r.ended_by as string | null) ?? null,
      needsCallback: r.needs_callback as boolean,
      winnerAgentId: (r.winner_agent_id as string | null) ?? null, winnerName: (r.winner_name as string | null) ?? null,
      assignmentMs: (r.assignment_ms as number | null) ?? null,
      ringMs: (r.ring_ms as number | null) ?? null,
      providerConnectMs: (r.provider_connect_ms as number | null) ?? null,
    };
  }

  async listCalls(limit = 100) {
    const r = await this.deps.pool.query(`${this.callSelect} ORDER BY c.received_at DESC, c.id LIMIT $1`, [Math.min(limit, 500)]);
    return r.rows.map((x) => this.callView(x));
  }

  async getCalls(ids: string[]) {
    if (!ids.length) return [];
    const r = await this.deps.pool.query(`${this.callSelect} WHERE c.id = ANY($1::uuid[])`, [ids]);
    return r.rows.map((x) => this.callView(x));
  }

  async getCallDetail(id: string) {
    const [call] = await this.getCalls([id]);
    if (!call) throw new DomainError('CALL_NOT_FOUND', 'Llamada no encontrada', 404);
    const ev = await this.deps.pool.query('SELECT id, agent_id, type, payload, occurred_at FROM call_events WHERE call_id=$1 ORDER BY id', [id]);
    const at = await this.deps.pool.query(
      `SELECT agent_id, state, notified_at, acked_at, claim_attempted_at, resolved_at, resolution_reason
       FROM dispatch_attempts WHERE call_id=$1 ORDER BY notified_at, agent_id`, [id]);
    return { call, attempts: at.rows, events: ev.rows };
  }

  async getAgentOffers(agentId: string) {
    const r = await this.deps.pool.query(
      `SELECT c.id AS call_id, c.campaign_id, c.product, c.from_number, c.ring_expires_at
       FROM dispatch_attempts a JOIN calls c ON c.id=a.call_id
       WHERE a.agent_id=$1 AND a.state='RINGING' AND c.status='RINGING'`, [agentId]);
    return r.rows.map((x) => ({
      callId: x.call_id, campaignId: x.campaign_id, product: x.product, fromNumber: x.from_number,
      expiresAt: x.ring_expires_at ? new Date(x.ring_expires_at).toISOString() : null,
    }));
  }

  async getMetrics() { return computeMetrics(this.deps.pool, this.now()); }
}
