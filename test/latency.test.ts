import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from './helpers/harness.js';

describe('Escenario 4: timestamps y latencias medibles', () => {
  let h: Harness;
  beforeAll(async () => { h = await createHarness(); });
  afterAll(async () => { await h.close(); });

  it('cada llamada deja eventos con marcas ordenadas y las latencias derivadas salen de ellas', async () => {
    const a = await h.agent('A'); const b = await h.agent('B');
    const { callId } = await h.call();
    await h.engine.markAcked(callId, a);
    await new Promise((r) => setTimeout(r, 20));
    const claim = await h.engine.claim(callId, a);
    expect(claim.result).toBe('WON');
    await new Promise((r) => setTimeout(r, 60)); // bridged del simulador
    await h.engine.idle();
    await h.engine.endCall(callId, 'agent', a);

    const { call, events, attempts } = await h.engine.getCallDetail(callId);
    const types = events.map((e: any) => e.type);
    for (const t of ['call.received', 'call.dispatched', 'claim.won', 'claim.lost', 'call.bridged', 'call.completed']) {
      expect(types, `falta evento ${t}`).toContain(t);
    }
    const ts = (t: string) => new Date(events.find((e: any) => e.type === t).occurred_at).getTime();
    expect(ts('call.received')).toBeLessThanOrEqual(ts('call.dispatched'));
    expect(ts('call.dispatched')).toBeLessThanOrEqual(ts('claim.won'));
    expect(ts('claim.won')).toBeLessThanOrEqual(ts('call.bridged'));
    expect(ts('call.bridged')).toBeLessThanOrEqual(ts('call.completed'));

    expect(call.assignmentMs).toBeGreaterThanOrEqual(20);
    expect(call.providerConnectMs).toBeGreaterThanOrEqual(0);
    expect(call.ringMs).toBeGreaterThanOrEqual(20);
    const att = attempts.find((x: any) => x.agent_id === a);
    expect(att.acked_at).toBeTruthy(); expect(att.claim_attempted_at).toBeTruthy(); expect(att.notified_at).toBeTruthy();
    const lost = attempts.find((x: any) => x.agent_id === b);
    expect(lost.state).toBe('LOST');

    const m = await h.engine.getMetrics();
    expect(m.assignmentMs.n).toBeGreaterThanOrEqual(1);
    expect(m.assignmentMs.p95).toBeGreaterThanOrEqual(20);
    expect(m.dispatchLatencyMs.n).toBeGreaterThanOrEqual(2);
    expect(m.notifyToAckMs.n).toBeGreaterThanOrEqual(1);
    expect(m.claims.won).toBe(1); expect(m.claims.lost).toBe(1);
  });
});
