import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from './helpers/harness.js';
import { assertInvariants } from './helpers/invariants.js';
import { runLoad } from './helpers/load.js';

describe('Escenario 2: 500 llamadas concurrentes', () => {
  let h: Harness;
  beforeAll(async () => { h = await createHarness({ poolMax: 30, cfg: { queueMaxWaitMs: 120_000, ringTimeoutMs: 60_000 } }); });
  afterAll(async () => { await h.close(); });

  it('500 llamadas simultáneas con 100 agentes: ninguna se asigna dos veces ni se pierde', async () => {
    const r = await runLoad(h, { calls: 500, agents: 100 });
    console.log('[escenario 2]', JSON.stringify(r));
    const total = Object.values(r.byStatus).reduce((a: number, b: any) => a + b, 0);
    expect(total).toBe(500);
    expect(r.accepted).toBe(500);
    expect(r.byStatus.COMPLETED).toBe(500);
    expect(r.wins).toBe(500);
    await assertInvariants(h.pool);
    const dup = await h.pool.query(`SELECT call_id FROM dispatch_attempts WHERE state='WON' GROUP BY call_id HAVING count(*)>1`);
    expect(dup.rowCount).toBe(0);
  }, 150_000);
});
