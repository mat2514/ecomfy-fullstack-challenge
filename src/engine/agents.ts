import { EngineBase, d, DomainError, PRODUCTS, publicAgentStatus, type PoolClient, type Row, type SettableAgentStatus, type Unit } from './base.js';

export class AgentsLayer extends EngineBase {
  async createCampaign(input: { id: string; name: string }) {
    await this.deps.pool.query(
      'INSERT INTO campaigns(id, name) VALUES ($1,$2) ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name',
      [input.id, input.name],
    );
    return input;
  }

  async listCampaigns() {
    return (await this.deps.pool.query('SELECT id, name FROM campaigns ORDER BY id')).rows;
  }

  async createAgent(input: { name: string; campaigns: string[]; products: string[] }) {
    this.assertProducts(input.products);
    const id = await this.tx(async (c, u) => {
      const r = await c.query('INSERT INTO agents(name, status_changed_at) VALUES ($1,$2) RETURNING id', [input.name, d(this.now())]);
      const agentId = r.rows[0].id as string;
      await this.replaceAgentSets(c, agentId, input.campaigns, input.products);
      this.dirty(u, [], [agentId]);
      return agentId;
    });
    return this.getAgent(id);
  }

  async updateAgent(id: string, patch: { name?: string; campaigns?: string[]; products?: string[] }) {
    if (patch.products) this.assertProducts(patch.products);
    await this.tx(async (c, u) => {
      const ex = await c.query('SELECT status FROM agents WHERE id=$1 FOR UPDATE', [id]);
      if (!ex.rowCount) throw new DomainError('AGENT_NOT_FOUND', 'Agente no encontrado', 404);
      if (patch.name !== undefined) await c.query('UPDATE agents SET name=$2 WHERE id=$1', [id, patch.name]);
      await this.replaceAgentSets(c, id, patch.campaigns, patch.products);
      this.dirty(u, [], [id]);
      if (ex.rows[0].status === 'AVAILABLE') u.freedAgents = true;
    });
    return this.getAgent(id);
  }

  async deleteAgent(id: string) {
    await this.tx(async (c, u) => {
      const a = await this.lockAgentAndCall(c, id);
      if (!a) throw new DomainError('AGENT_NOT_FOUND', 'Agente no encontrado', 404);
      if (['BUSY', 'RINGING'].includes(a.status)) throw new DomainError('AGENT_IN_USE', 'El agente está en una llamada', 409);
      // El historial de llamadas conserva al agente: se desconecta y se marca borrado lógico no es necesario en el MVP;
      // si tiene historial, el FK lo impide y devolvemos 409 explícito.
      try {
        await c.query('SAVEPOINT del');
        await c.query('DELETE FROM agents WHERE id=$1', [id]);
      } catch (e: any) {
        if (e.code === '23503') { await c.query('ROLLBACK TO SAVEPOINT del'); throw new DomainError('AGENT_HAS_HISTORY', 'El agente tiene llamadas en el historial; desconéctelo en su lugar', 409); }
        throw e;
      }
      this.dirty(u, [], [id]);
    });
  }

  protected assertProducts(products: string[]) {
    for (const p of products) {
      if (!(PRODUCTS as readonly string[]).includes(p)) throw new DomainError('UNKNOWN_PRODUCT', `Producto no válido: ${p}`, 422);
    }
  }

  protected async replaceAgentSets(c: PoolClient, agentId: string, campaigns?: string[], products?: string[]) {
    if (campaigns) {
      if (campaigns.length) {
        const ok = await c.query('SELECT id FROM campaigns WHERE id = ANY($1::text[])', [campaigns]);
        if (ok.rowCount !== new Set(campaigns).size) throw new DomainError('UNKNOWN_CAMPAIGN', 'Alguna campaña no existe', 422);
      }
      await c.query('DELETE FROM agent_campaigns WHERE agent_id=$1', [agentId]);
      await c.query('INSERT INTO agent_campaigns(agent_id, campaign_id) SELECT $1, x FROM unnest($2::text[]) x ON CONFLICT DO NOTHING', [agentId, campaigns]);
    }
    if (products) {
      await c.query('DELETE FROM agent_products WHERE agent_id=$1', [agentId]);
      await c.query('INSERT INTO agent_products(agent_id, product) SELECT $1, x FROM unnest($2::text[]) x ON CONFLICT DO NOTHING', [agentId, products]);
    }
  }

  private agentSelect = `
    SELECT a.id, a.name, a.status, a.current_call_id, a.status_changed_at, a.socket_lost_at,
           a.calls_received, a.calls_accepted, a.created_at,
           COALESCE((SELECT array_agg(campaign_id ORDER BY campaign_id) FROM agent_campaigns WHERE agent_id=a.id), '{}') AS campaigns,
           COALESCE((SELECT array_agg(product ORDER BY product) FROM agent_products WHERE agent_id=a.id), '{}') AS products
    FROM agents a`;

  private agentView(r: Row) {
    return {
      id: r.id as string,
      name: r.name as string,
      status: publicAgentStatus(r.status),
      internalStatus: r.status as string,
      campaigns: r.campaigns as string[],
      products: r.products as string[],
      callsReceived: r.calls_received as number,
      callsAccepted: r.calls_accepted as number,
      currentCallId: (r.current_call_id as string | null) ?? null,
      socketLostAt: r.socket_lost_at ? new Date(r.socket_lost_at).toISOString() : null,
    };
  }

  async listAgents() {
    const r = await this.deps.pool.query(`${this.agentSelect} ORDER BY a.created_at, a.name`);
    return r.rows.map((x) => this.agentView(x));
  }

  async getAgents(ids: string[]) {
    if (!ids.length) return [];
    const r = await this.deps.pool.query(`${this.agentSelect} WHERE a.id = ANY($1::uuid[])`, [ids]);
    return r.rows.map((x) => this.agentView(x));
  }

  async getAgent(id: string) {
    const r = await this.getAgents([id]);
    if (!r.length) throw new DomainError('AGENT_NOT_FOUND', 'Agente no encontrado', 404);
    return r[0];
  }

  /** Bloquea la llamada del agente (si tiene) y luego al agente: orden fijo calls -> agents (ADR-004). */
  protected async lockAgentAndCall(c: PoolClient, agentId: string): Promise<Row | null> {
    for (let i = 0; i < 4; i++) {
      const a0 = await c.query('SELECT current_call_id FROM agents WHERE id=$1', [agentId]);
      if (!a0.rowCount) return null;
      const cc = a0.rows[0].current_call_id as string | null;
      if (cc) await c.query('SELECT id FROM calls WHERE id=$1 FOR UPDATE', [cc]);
      const a = await c.query('SELECT * FROM agents WHERE id=$1 FOR UPDATE', [agentId]);
      if (a.rows[0].current_call_id === cc) return a.rows[0];
    }
    throw new DomainError('CONTENTION', 'No se pudo bloquear al agente; reintente', 503);
  }

  /** Estado manual del agente: disponible / ocupado (pausa) / desconectado. */
  async setAgentStatus(agentId: string, status: SettableAgentStatus) {
    await this.tx(async (c, u) => {
      const a = await this.lockAgentAndCall(c, agentId);
      if (!a) throw new DomainError('AGENT_NOT_FOUND', 'Agente no encontrado', 404);
      const now = this.now();
      if (a.status === 'BUSY' && a.current_call_id) {
        throw new DomainError('IN_CALL', 'El agente está en una llamada; finalícela primero', 409);
      }
      if (status === 'AVAILABLE') {
        if (a.status === 'RINGING') return;
        await c.query(
          `UPDATE agents SET status='AVAILABLE', available_at=NULL, socket_lost_at=NULL, status_changed_at=$2 WHERE id=$1`,
          [agentId, d(now)],
        );
        await this.logEvent(c, null, agentId, 'agent.available', {});
        u.freedAgents = true;
      } else {
        if (a.status === 'RINGING' && a.current_call_id) {
          await this.cancelAgentAttempt(c, u, a.current_call_id, agentId, status === 'BUSY' ? 'agent_busy' : 'disconnect');
        }
        await c.query(
          `UPDATE agents SET status=$2, current_call_id=NULL, available_at=NULL, socket_lost_at=NULL, status_changed_at=$3 WHERE id=$1`,
          [agentId, status, d(now)],
        );
        await this.logEvent(c, null, agentId, status === 'BUSY' ? 'agent.paused' : 'agent.disconnected', { reason: 'manual' });
      }
      this.dirty(u, [], [agentId]);
    });
    return this.getAgent(agentId);
  }

  /** El WebSocket del agente se cayó. La desconexión efectiva ocurre tras la gracia (sweeper). */
  async agentSocketLost(agentId: string) {
    await this.deps.pool.query(
      'UPDATE agents SET socket_lost_at = COALESCE(socket_lost_at, $2) WHERE id=$1 AND status <> $3',
      [agentId, d(this.now()), 'DISCONNECTED'],
    );
  }

  async agentSocketRestored(agentId: string) {
    await this.deps.pool.query('UPDATE agents SET socket_lost_at = NULL WHERE id=$1', [agentId]);
  }

  /** Cancela el intento de UN agente y, si ya no queda nadie sonando, la llamada vuelve a cola. */
  protected async cancelAgentAttempt(c: PoolClient, u: Unit, callId: string, agentId: string, reason: string) {
    const r = await c.query(
      `UPDATE dispatch_attempts SET state='CANCELLED', resolved_at=$3, resolution_reason=$4
       WHERE call_id=$1 AND agent_id=$2 AND state='RINGING' RETURNING agent_id`,
      [callId, agentId, d(this.now()), reason],
    );
    if (r.rowCount) {
      await this.logEvent(c, callId, agentId, 'attempt.cancelled', { reason });
      await this.requeueIfIdle(c, u, callId);
      this.dirty(u, [callId], [agentId]);
    }
  }

  protected async requeueIfIdle(c: PoolClient, u: Unit, callId: string) {
    const r = await c.query(
      `UPDATE calls SET status='QUEUED'
       WHERE id=$1 AND status='RINGING'
         AND NOT EXISTS (SELECT 1 FROM dispatch_attempts WHERE call_id=$1 AND state='RINGING')
       RETURNING id`,
      [callId],
    );
    if (r.rowCount) {
      await this.logEvent(c, callId, null, 'call.requeued', {});
      u.freedAgents = true;
    }
  }
}
