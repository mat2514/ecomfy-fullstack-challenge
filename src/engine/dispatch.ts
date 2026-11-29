import { AgentsLayer } from './agents.js';
import {
  d, DomainError, PRODUCTS,
  type AgentEndpoint, type IngestResult, type NormalizedProviderEvent, type PoolClient, type Row, type Unit,
} from './base.js';

export class DispatchLayer extends AgentsLayer {
  // ------------------------------------------------ ingreso (webhook del proveedor)
  async ingestProviderEvent(evt: NormalizedProviderEvent): Promise<IngestResult> {
    const t1 = this.now(); // t1: recibido
    let dispatchId: string | undefined;
    const res = await this.tx<IngestResult>(async (c, u) => {
      const ins = await c.query(
        `INSERT INTO webhook_events(provider, provider_event_id, received_at) VALUES ($1,$2,$3)
         ON CONFLICT DO NOTHING RETURNING provider_event_id`,
        [evt.provider, evt.providerEventId, d(t1)],
      );
      if (!ins.rowCount) {
        await this.logEvent(c, null, null, 'webhook.duplicate', { provider: evt.provider, eventId: evt.providerEventId, type: evt.type });
        return { duplicate: true };
      }
      if (evt.type === 'incoming') {
        const r = await this.handleIncoming(c, u, evt, t1);
        if (r.callId && !r.duplicate) dispatchId = r.callId;
        return r;
      }
      return this.handleLifecycleEvent(c, u, evt);
    });
    if (dispatchId) await this.dispatchCall(dispatchId);
    return res;
  }

  private async handleIncoming(c: PoolClient, u: Unit, evt: NormalizedProviderEvent, t1: number): Promise<IngestResult> {
    if (!evt.campaignId || !evt.product || !evt.fromNumber) {
      throw new DomainError('INVALID_EVENT', 'incoming requiere campaignId, product y fromNumber', 422);
    }
    if (!(PRODUCTS as readonly string[]).includes(evt.product)) {
      throw new DomainError('UNKNOWN_PRODUCT', `Producto no válido: ${evt.product}`, 422);
    }
    const camp = await c.query('SELECT 1 FROM campaigns WHERE id=$1', [evt.campaignId]);
    if (!camp.rowCount) throw new DomainError('UNKNOWN_CAMPAIGN', `Campaña no existe: ${evt.campaignId}`, 422);

    const ins = await c.query(
      `INSERT INTO calls(provider, provider_call_id, from_number, campaign_id, product, status,
                         provider_occurred_at, received_at, queue_expires_at)
       VALUES ($1,$2,$3,$4,$5,'RECEIVED',$6,$7,$8)
       ON CONFLICT ON CONSTRAINT calls_provider_unique DO NOTHING RETURNING id`,
      [evt.provider, evt.providerCallId, evt.fromNumber, evt.campaignId, evt.product,
       evt.occurredAt ? new Date(evt.occurredAt) : null, d(t1), d(t1 + this.cfg.queueMaxWaitMs)],
    );
    if (!ins.rowCount) {
      const ex = await c.query('SELECT id FROM calls WHERE provider=$1 AND provider_call_id=$2', [evt.provider, evt.providerCallId]);
      await this.logEvent(c, ex.rows[0].id, null, 'webhook.duplicate', { provider: evt.provider, eventId: evt.providerEventId, by: 'provider_call_id' });
      return { duplicate: true, callId: ex.rows[0].id };
    }
    const callId = ins.rows[0].id as string;
    await this.logEvent(c, callId, null, 'call.received', {
      campaignId: evt.campaignId, product: evt.product, fromNumber: evt.fromNumber,
      providerOccurredAt: evt.occurredAt, receivedAt: new Date(t1).toISOString(),
    }, t1);
    this.dirty(u, [callId]);
    return { duplicate: false, callId };
  }

  private async handleLifecycleEvent(c: PoolClient, u: Unit, evt: NormalizedProviderEvent): Promise<IngestResult> {
    const cr = await c.query('SELECT * FROM calls WHERE provider=$1 AND provider_call_id=$2 FOR UPDATE', [evt.provider, evt.providerCallId]);
    if (!cr.rowCount) {
      await this.logEvent(c, null, null, 'webhook.orphan', { provider: evt.provider, eventId: evt.providerEventId, type: evt.type });
      return { duplicate: false, ignored: 'UNKNOWN_CALL' };
    }
    const call = cr.rows[0];
    const now = this.now();

    if (evt.type === 'bridged') {
      const r = await c.query(
        `UPDATE calls SET status='IN_PROGRESS', bridged_at=$2 WHERE id=$1 AND status='ASSIGNED' RETURNING id, assigned_at`,
        [call.id, d(now)],
      );
      if (!r.rowCount) return { duplicate: false, callId: call.id, ignored: `BRIDGED_IGNORED_IN_${call.status}` };
      const ms = now - new Date(r.rows[0].assigned_at).getTime();
      await this.logEvent(c, call.id, call.winner_agent_id, 'call.bridged', { providerConnectMs: ms });
      this.dirty(u, [call.id]);
      return { duplicate: false, callId: call.id };
    }

    if (['RECEIVED', 'QUEUED', 'RINGING'].includes(call.status)) {
      await this.abandonCall(c, u, call.id);
    } else if (['ASSIGNED', 'IN_PROGRESS'].includes(call.status)) {
      await this.completeCall(c, u, call.id, 'prospect', 'prospect_hangup');
    } else {
      return { duplicate: false, callId: call.id, ignored: `HANGUP_IGNORED_IN_${call.status}` };
    }
    return { duplicate: false, callId: call.id };
  }

  private async abandonCall(c: PoolClient, u: Unit, callId: string) {
    const now = this.now();
    const up = await c.query(
      `UPDATE calls SET status='ABANDONED', ended_at=$2, ended_by='prospect', end_reason='caller_hangup', needs_callback=true
       WHERE id=$1 AND status IN ('RECEIVED','QUEUED','RINGING')
       RETURNING id, provider_call_id, campaign_id, product, from_number`,
      [callId, d(now)],
    );
    if (!up.rowCount) return;
    await this.cancelAllAttempts(c, u, up.rows, 'caller_hangup', now);
    await this.logEvent(c, callId, null, 'call.abandoned', { reason: 'caller_hangup' });
    this.dirty(u, [callId]);
  }

  /** Cancela intentos sonando de varias llamadas, libera sus agentes y avisa a cada agente. */
  protected async cancelAllAttempts(c: PoolClient, u: Unit, calls: Row[], reason: string, now: number) {
    const ids = calls.map((x) => x.id as string);
    const at = await c.query(
      `UPDATE dispatch_attempts SET state='CANCELLED', resolved_at=$2, resolution_reason=$3
       WHERE call_id = ANY($1::uuid[]) AND state='RINGING' RETURNING call_id, agent_id`,
      [ids, d(now), reason],
    );
    if (!at.rowCount) return;
    const freed = await c.query(
      `UPDATE agents SET status='AVAILABLE', current_call_id=NULL, status_changed_at=$2
       WHERE current_call_id = ANY($1::uuid[]) AND status='RINGING' RETURNING id`,
      [ids, d(now)],
    );
    const byCall = new Map<string, string[]>();
    for (const r of at.rows) byCall.set(r.call_id, [...(byCall.get(r.call_id) ?? []), r.agent_id]);
    for (const [callId, agentIds] of byCall) {
      const seq = await this.logEvent(c, callId, null, 'attempts.cancelled', { reason, agentIds });
      u.events.push({ t: 'to_agents', agentIds, seq, type: 'call.cancelled', ts: now, data: { callId, reason } });
      const ref = calls.find((x) => x.id === callId)!;
      u.after.push(() => this.deps.provider.cancelRing(this.callRef(ref), agentIds, reason));
      this.dirty(u, [callId], agentIds);
    }
    if (freed.rowCount) u.freedAgents = true;
  }

  protected async completeCall(c: PoolClient, u: Unit, callId: string, by: string, reason: string): Promise<boolean> {
    const now = this.now();
    const up = await c.query(
      `UPDATE calls SET status='COMPLETED', ended_at=$2, ended_by=$3, end_reason=$4
       WHERE id=$1 AND status IN ('ASSIGNED','IN_PROGRESS')
       RETURNING id, provider_call_id, campaign_id, product, from_number, winner_agent_id`,
      [callId, d(now), by, reason],
    );
    if (!up.rowCount) return false;
    const call = up.rows[0];
    const wrap = this.cfg.wrapUpMs;
    await c.query(
      `UPDATE agents SET status = CASE WHEN $4 = 0 THEN 'AVAILABLE' ELSE 'WRAP_UP' END,
                         available_at = CASE WHEN $4 = 0 THEN NULL ELSE $5::timestamptz END,
                         current_call_id=NULL, status_changed_at=$3
       WHERE id=$1 AND current_call_id=$2 AND status='BUSY'`,
      [call.winner_agent_id, callId, d(now), wrap, d(now + wrap)],
    );
    if (wrap === 0) u.freedAgents = true;
    await this.logEvent(c, callId, call.winner_agent_id, 'call.completed', { by, reason });
    if (by !== 'prospect') {
      const ref = this.callRef(call);
      u.after.push(() => this.deps.provider.hangup(ref));
    }
    this.dirty(u, [callId], [call.winner_agent_id]);
    return true;
  }

  // ------------------------------------------------ despacho (ring-all con reservas)
  async dispatchCall(callId: string): Promise<{ ringing: number }> {
    return this.tx(async (c, u) => {
      const cr = await c.query('SELECT * FROM calls WHERE id=$1 FOR UPDATE', [callId]);
      const call = cr.rows[0];
      if (!call || !['RECEIVED', 'QUEUED'].includes(call.status)) return { ringing: 0 };
      const now = this.now();

      const elig = await c.query(
        `SELECT a.id FROM agents a
         WHERE a.status='AVAILABLE'
           AND EXISTS (SELECT 1 FROM agent_campaigns ac WHERE ac.agent_id=a.id AND ac.campaign_id=$2)
           AND EXISTS (SELECT 1 FROM agent_products  ap WHERE ap.agent_id=a.id AND ap.product=$3)
           AND NOT EXISTS (SELECT 1 FROM dispatch_attempts x WHERE x.call_id=$1 AND x.agent_id=a.id)
         ORDER BY a.id`,
        [callId, call.campaign_id, call.product],
      );
      const t3 = this.now();
      let reserved: Row[] = [];
      if (elig.rowCount) {
        const rs = await c.query(
          `UPDATE agents SET status='RINGING', current_call_id=$1, status_changed_at=$3, calls_received=calls_received+1
           WHERE id IN (SELECT id FROM agents WHERE id = ANY($2::uuid[]) AND status='AVAILABLE' ORDER BY id FOR UPDATE SKIP LOCKED)
           RETURNING id, name`,
          [callId, elig.rows.map((r) => r.id), d(now)],
        );
        reserved = rs.rows;
      }

      if (!reserved.length) {
        if (call.status === 'RECEIVED') {
          await c.query(`UPDATE calls SET status='QUEUED' WHERE id=$1`, [callId]);
          await this.logEvent(c, callId, null, 'call.queued', { eligibleCount: elig.rowCount, reason: elig.rowCount ? 'agents_busy' : 'no_eligible_agents' });
          this.dirty(u, [callId]);
        }
        return { ringing: 0 };
      }

      const first = call.first_ring_at ? new Date(call.first_ring_at) : d(now);
      const exp = call.ring_expires_at ? new Date(call.ring_expires_at) : d(now + this.cfg.ringTimeoutMs);
      await c.query(`UPDATE calls SET status='RINGING', first_ring_at=$2, ring_expires_at=$3 WHERE id=$1`, [callId, first, exp]);
      const agentIds = reserved.map((r) => r.id as string);
      await c.query(
        `INSERT INTO dispatch_attempts(call_id, agent_id, state, notified_at)
         SELECT $1, x, 'RINGING', $3 FROM unnest($2::uuid[]) x`,
        [callId, agentIds, d(now)],
      );
      const seq = await this.logEvent(c, callId, null, 'call.dispatched', {
        eligibleComputedAt: new Date(t3).toISOString(), eligibleCount: elig.rowCount, ringingCount: agentIds.length,
        dispatchLatencyMs: now - new Date(call.received_at).getTime(),
      });
      u.events.push({
        t: 'to_agents', agentIds, seq, type: 'call.ringing', ts: now,
        data: { callId, campaignId: call.campaign_id, product: call.product, fromNumber: call.from_number, expiresAt: exp.toISOString() },
      });
      this.dirty(u, [callId], agentIds);
      const ref = this.callRef(call);
      const endpoints: AgentEndpoint[] = reserved.map((r) => ({ agentId: r.id, name: r.name }));
      u.after.push(() => this.deps.provider.ringAgents(ref, endpoints, { timeoutMs: this.cfg.ringTimeoutMs }));
      return { ringing: agentIds.length };
    });
  }

  protected override kickQueue(): void {
    if (this.kicking) { this.kickAgain = true; return; }
    this.kicking = true;
    this.track((async () => {
      try {
        do {
          this.kickAgain = false;
          const q = await this.deps.pool.query(`SELECT id FROM calls WHERE status='QUEUED' ORDER BY received_at LIMIT 200`);
          for (const r of q.rows) await this.dispatchCall(r.id);
        } while (this.kickAgain);
      } finally {
        this.kicking = false;
      }
    })());
  }
}
