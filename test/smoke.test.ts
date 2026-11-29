import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from './helpers/harness.js';

describe('smoke: ciclo básico', () => {
  let h: Harness;
  beforeAll(async () => { h = await createHarness(); });
  afterAll(async () => { await h.close(); });

  it('llamada entra, suena a elegibles, un agente la toma y la completa', async () => {
    const a = await h.agent('A'); const b = await h.agent('B');
    const { callId } = await h.call();
    const detail = await h.engine.getCallDetail(callId);
    expect(detail.call.status).toBe('RINGING');
    expect(detail.attempts).toHaveLength(2);
    const r = await h.engine.claim(callId, a);
    expect(r.result).toBe('WON');
    const after = await h.engine.getCallDetail(callId);
    expect(after.call.status).toBe('ASSIGNED');
    expect(after.call.winnerAgentId).toBe(a);
    expect((await h.engine.getAgent(b)).internalStatus).toBe('AVAILABLE');
    await h.engine.endCall(callId, 'agent', a);
    expect((await h.engine.getCallDetail(callId)).call.status).toBe('COMPLETED');
  });
});
