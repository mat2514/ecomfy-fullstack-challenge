import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from './helpers/harness.js';
import { assertInvariants } from './helpers/invariants.js';

const ITERATIONS = Number(process.env.RACE_ITERATIONS ?? 100);

describe('Escenario 1: aceptaciones simultáneas (asignación única)', () => {
  let h: Harness;
  beforeAll(async () => { h = await createHarness({ poolMax: 40 }); });
  afterAll(async () => { await h.close(); });

  it(`${ITERATIONS} iteraciones: 15 agentes reclaman a la vez, exactamente 1 gana en cada una`, async () => {
    const agents: string[] = [];
    for (let i = 0; i < 15; i++) agents.push(await h.agent(`A${i}`));
    let totalWon = 0, totalTaken = 0;
    for (let it = 0; it < ITERATIONS; it++) {
      const { callId } = await h.call();
      const results = await Promise.all(agents.map((a) => h.engine.claim(callId, a)));
      const won = results.filter((r) => r.result === 'WON');
      expect(won, `iteración ${it}: ganadores`).toHaveLength(1);
      expect(results.filter((r) => r.result === 'ALREADY_TAKEN')).toHaveLength(14);
      totalWon += won.length; totalTaken += 14;
      const winnerId = (won[0] as any).agentId as string;
      const { call, attempts } = await h.engine.getCallDetail(callId);
      expect(call.winnerAgentId).toBe(winnerId);
      expect(attempts.filter((a: any) => a.state === 'WON')).toHaveLength(1);
      expect(attempts.filter((a: any) => a.state === 'LOST')).toHaveLength(14);
      await h.engine.endCall(callId, 'agent', winnerId);
    }
    await h.engine.idle();
    await assertInvariants(h.pool);
    expect(totalWon).toBe(ITERATIONS);
    console.log(`[escenario 1] ${ITERATIONS} iteraciones, ${totalWon} ganadores, ${totalTaken} reclamos perdedores, 0 duplicados`);
  });

  it('la base rechaza un segundo WON aunque se intente saltar el motor (índice único parcial)', async () => {
    const a = await h.agent('X1'); const b = await h.agent('X2');
    const { callId } = await h.call();
    await h.engine.claim(callId, a);
    await expect(h.pool.query(`UPDATE dispatch_attempts SET state='WON' WHERE call_id=$1 AND agent_id=$2`, [callId, b])).rejects.toThrow(/one_winner_per_call/);
    await h.engine.endCall(callId, 'agent', a);
  });

  it('reclamo vs rechazo vs caída de otros: nunca hay dos ganadores', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 6; i++) ids.push(await h.agent(`M${i}`, { campaigns: ['c2'], products: ['HOME'] }));
    for (let it = 0; it < 30; it++) {
      const { callId } = await h.call({ campaign: 'c2', product: 'HOME' });
      await Promise.all([
        ...ids.slice(0, 3).map((a) => h.engine.claim(callId, a)),
        ...ids.slice(3).map((a) => h.engine.reject(callId, a)),
        h.engine.ingestProviderEvent({ provider: 'simulator', providerEventId: `x${it}`, providerCallId: (await h.pool.query('SELECT provider_call_id FROM calls WHERE id=$1', [callId])).rows[0].provider_call_id, type: 'hangup', occurredAt: new Date().toISOString() }),
      ]);
      const c = (await h.engine.getCallDetail(callId)).call;
      expect(['ASSIGNED', 'COMPLETED', 'ABANDONED', 'QUEUED', 'RINGING']).toContain(c.status);
      if (c.winnerAgentId) await h.engine.endCall(callId, 'system');
    }
    await h.engine.idle();
    await assertInvariants(h.pool);
  });
});
