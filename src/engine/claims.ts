import { DispatchLayer } from './dispatch.js';
import { ClaimAbort, d, DomainError, type ClaimResult, type PoolClient, type Row, type Unit } from './base.js';

export class ClaimsLayer extends DispatchLayer {
  /**
   * ASIGNACIÓN ÚNICA. La garantía es el UPDATE condicional sobre la fila de la llamada (ADR-004):
   * solo una transacción lo ve cumplirse; las demás obtienen 0 filas y reciben ALREADY_TAKEN.
   */
  async claim(callId: string, agentId: string): Promise<ClaimResult> {
    const t6 = this.now();
    await this.deps.pool.query(
      `UPDATE dispatch_attempts SET claim_attempted_at = COALESCE(claim_attempted_at, $3) WHERE call_id=$1 AND agent_id=$2`,
      [callId, agentId, d(t6)],
    );
    try {
      return await this.tx<ClaimResult>(async (c, u) => {
        const now = this.now();
        const up = await c.query(
          `UPDATE calls SET status='ASSIGNED', winner_agent_id=$2, assigned_at=$3
           WHERE id=$1 AND status='RINGING'
             AND EXISTS (SELECT 1 FROM dispatch_attempts a WHERE a.call_id=$1 AND a.agent_id=$2 AND a.state='RINGING')
           RETURNING id, provider_call_id, campaign_id, product, from_number, received_at`,
          [callId, agentId, d(now)],
        );
        if (!up.rowCount) return this.classifyClaimFailure(c, callId);

        const call = up.rows[0];
        const at = await c.query(
          `UPDATE dispatch_attempts
           SET state = CASE WHEN agent_id=$2 THEN 'WON' ELSE 'LOST' END,
               resolved_at=$3,
               resolution_reason = CASE WHEN agent_id=$2 THEN 'claimed' ELSE 'taken_by_other' END
           WHERE call_id=$1 AND state='RINGING' RETURNING agent_id, state`,
          [callId, agentId, d(now)],
        );
        if (!at.rows.some((r) => r.agent_id === agentId && r.state === 'WON')) throw new ClaimAbort();

        const ag = await c.query(
          `UPDATE agents
           SET status = CASE WHEN id=$2 THEN 'BUSY' ELSE 'AVAILABLE' END,
               current_call_id = CASE WHEN id=$2 THEN $1::uuid ELSE NULL END,
               calls_accepted = calls_accepted + CASE WHEN id=$2 THEN 1 ELSE 0 END,
               status_changed_at=$3
           WHERE current_call_id=$1 AND status='RINGING' RETURNING id, name`,
          [callId, agentId, d(now)],
        );
        const winner = ag.rows.find((r) => r.id === agentId);
        if (!winner) throw new ClaimAbort();

        const losers = at.rows.filter((r) => r.state === 'LOST').map((r) => r.agent_id as string);
        const assignmentMs = now - new Date(call.received_at).getTime();
        const seq = await this.logEvent(c, callId, agentId, 'claim.won', { assignmentMs });
        for (const l of losers) await this.logEvent(c, callId, l, 'claim.lost', { winnerAgentId: agentId });
        u.events.push({ t: 'to_agents', agentIds: [agentId], seq, type: 'call.assigned', ts: now, data: { callId, agentId, assignmentMs } });
        if (losers.length) {
          u.events.push({ t: 'to_agents', agentIds: losers, seq, type: 'call.taken', ts: now, data: { callId, winnerAgentId: agentId } });
        }
        this.dirty(u, [callId], [agentId, ...losers]);
        const ref = this.callRef(call);
        u.after.push(async () => {
          if (losers.length) await this.deps.provider.cancelRing(ref, losers, 'taken');
          try {
            await this.deps.provider.bridge(ref, { agentId, name: winner.name });
          } catch (e) {
            console.error('[engine] bridge falló:', e);
            this.track(this.failCall(callId, 'provider_bridge_error'));
          }
          this.track(this.deps.pool.query(
            `INSERT INTO call_events(call_id, agent_id, type, payload, occurred_at) VALUES ($1,$2,'call.assigned_broadcast','{}',$3)`,
            [callId, agentId, d(this.now())],
          ));
        });
        if (losers.length) u.freedAgents = true;
        return { result: 'WON', callId, agentId, assignmentMs };
      });
    } catch (e) {
      if (e instanceof ClaimAbort) return { result: 'NOT_OFFERED' };
      throw e;
    }
  }

  private async classifyClaimFailure(c: PoolClient, callId: string): Promise<ClaimResult> {
    const r = await c.query('SELECT status, winner_agent_id FROM calls WHERE id=$1', [callId]);
    if (!r.rowCount) return { result: 'NOT_FOUND' };
    const { status, winner_agent_id } = r.rows[0];
    if (winner_agent_id) return { result: 'ALREADY_TAKEN', winnerAgentId: winner_agent_id };
    if (['NO_ANSWER', 'ABANDONED', 'FAILED', 'COMPLETED'].includes(status)) return { result: 'EXPIRED', status };
    return { result: 'NOT_OFFERED' };
  }

  async reject(callId: string, agentId: string): Promise<{ result: 'REJECTED' | 'NOT_OFFERED' }> {
    return this.tx(async (c, u) => {
      await c.query('SELECT id FROM calls WHERE id=$1 FOR UPDATE', [callId]);
      const now = this.now();
      const r = await c.query(
        `UPDATE dispatch_attempts SET state='REJECTED', resolved_at=$3, resolution_reason='agent_rejected'
         WHERE call_id=$1 AND agent_id=$2 AND state='RINGING' RETURNING agent_id`,
        [callId, agentId, d(now)],
      );
      if (!r.rowCount) return { result: 'NOT_OFFERED' as const };
      await c.query(
        `UPDATE agents SET status='AVAILABLE', current_call_id=NULL, status_changed_at=$3
         WHERE id=$1 AND current_call_id=$2 AND status='RINGING'`,
        [agentId, callId, d(now)],
      );
      await this.logEvent(c, callId, agentId, 'attempt.rejected', {});
      await this.requeueIfIdle(c, u, callId);
      this.dirty(u, [callId], [agentId]);
      u.freedAgents = true;
      return { result: 'REJECTED' as const };
    });
  }

  /** El cliente del agente confirmó que recibió la notificación (t5). */
  async markAcked(callId: string, agentId: string, at = this.now()) {
    await this.deps.pool.query(
      `UPDATE dispatch_attempts SET acked_at = COALESCE(acked_at, $3) WHERE call_id=$1 AND agent_id=$2`,
      [callId, agentId, d(at)],
    );
  }

  async endCall(callId: string, by: 'agent' | 'system', agentId?: string): Promise<{ ended: boolean; status: string }> {
    return this.tx(async (c, u) => {
      const cr = await c.query('SELECT * FROM calls WHERE id=$1 FOR UPDATE', [callId]);
      if (!cr.rowCount) throw new DomainError('CALL_NOT_FOUND', 'Llamada no encontrada', 404);
      const call = cr.rows[0];
      if (by === 'agent' && call.winner_agent_id !== agentId) {
        throw new DomainError('NOT_WINNER', 'Solo el agente asignado puede finalizar la llamada', 403);
      }
      const ended = await this.completeCall(c, u, callId, by, by === 'agent' ? 'agent_hangup' : 'system');
      return { ended, status: ended ? 'COMPLETED' : call.status };
    });
  }

  protected async failCall(callId: string, reason: string): Promise<void> {
    await this.tx(async (c, u) => {
      const cr = await c.query('SELECT * FROM calls WHERE id=$1 FOR UPDATE', [callId]);
      if (cr.rowCount) await this.failAssigned(c, u, cr.rows[0], reason);
    });
  }

  protected async failAssigned(c: PoolClient, u: Unit, call: Row, reason: string) {
    const now = this.now();
    const up = await c.query(
      `UPDATE calls SET status='FAILED', ended_at=$2, ended_by='system', end_reason=$3, needs_callback=true
       WHERE id=$1 AND status IN ('ASSIGNED','IN_PROGRESS') RETURNING winner_agent_id`,
      [call.id, d(now), reason],
    );
    if (!up.rowCount) return;
    const agentId = up.rows[0].winner_agent_id as string;
    await c.query(
      `UPDATE agents SET status='DISCONNECTED', current_call_id=NULL, socket_lost_at=NULL, status_changed_at=$3
       WHERE id=$1 AND current_call_id=$2`,
      [agentId, call.id, d(now)],
    );
    await this.logEvent(c, call.id, agentId, 'call.failed', { reason });
    const ref = this.callRef(call);
    u.after.push(() => this.deps.provider.hangup(ref));
    this.dirty(u, [call.id], [agentId]);
  }
}
