import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ManualClock } from '../src/domain/clock.js';
import { createHarness, type Harness } from './helpers/harness.js';
import { assertInvariants } from './helpers/invariants.js';

describe('Escenario 6: sin agentes disponibles', () => {
  let h: Harness; let clock: ManualClock;
  beforeEach(async () => { h = await createHarness({ clock: 'manual' }); clock = h.clock as ManualClock; });
  afterEach(async () => { await h.close(); });

  it('sin agentes elegibles la llamada queda en cola y vence como NO_ANSWER con needs_callback', async () => {
    await h.agent('Otra campaña', { campaigns: ['c2'] });
    await h.agent('Otro producto', { products: ['HOME'] });
    const { callId } = await h.call(); // c1 + AUTO: nadie elegible
    expect((await h.engine.getCallDetail(callId)).call.status).toBe('QUEUED');
    expect((await h.engine.getCallDetail(callId)).attempts).toHaveLength(0);
    clock.advance(h.engine.cfg.queueMaxWaitMs - 1); await h.engine.sweep();
    expect((await h.engine.getCallDetail(callId)).call.status).toBe('QUEUED');
    clock.advance(2); await h.engine.sweep();
    const { call } = await h.engine.getCallDetail(callId);
    expect(call.status).toBe('NO_ANSWER');
    expect(call.endReason).toBe('no_agents_available');
    expect(call.needsCallback).toBe(true);
    await assertInvariants(h.pool);
  });

  it('un agente que pasa a disponible mientras la llamada espera la recibe', async () => {
    const a = await h.agent('A', { available: false });
    const { callId } = await h.call();
    expect((await h.engine.getCallDetail(callId)).call.status).toBe('QUEUED');
    await h.engine.setAgentStatus(a, 'AVAILABLE'); await h.engine.idle();
    expect((await h.engine.getCallDetail(callId)).call.status).toBe('RINGING');
    expect((await h.engine.claim(callId, a)).result).toBe('WON');
  });

  it('si todos rechazan la llamada vuelve a cola y no se reofrece al que rechazó', async () => {
    const a = await h.agent('A'); const b = await h.agent('B');
    const { callId } = await h.call();
    await h.engine.reject(callId, a); await h.engine.reject(callId, b); await h.engine.idle();
    const { call, attempts } = await h.engine.getCallDetail(callId);
    expect(call.status).toBe('QUEUED');
    expect(attempts.every((x: any) => x.state === 'REJECTED')).toBe(true);
    await assertInvariants(h.pool);
  });

  it('timeout de timbre: NO_ANSWER, intentos cancelados y agentes liberados', async () => {
    const a = await h.agent('A'); const b = await h.agent('B');
    const { callId } = await h.call();
    clock.advance(h.engine.cfg.ringTimeoutMs + 1); await h.engine.sweep(); await h.engine.idle();
    const { call, attempts } = await h.engine.getCallDetail(callId);
    expect(call.status).toBe('NO_ANSWER'); expect(call.endReason).toBe('ring_timeout');
    expect(attempts.every((x: any) => x.state === 'CANCELLED')).toBe(true);
    expect((await h.engine.getAgent(a)).internalStatus).toBe('AVAILABLE');
    expect((await h.engine.getAgent(b)).internalStatus).toBe('AVAILABLE');
    expect((await h.engine.claim(callId, a)).result).toBe('EXPIRED');
  });

  it('el prospecto cuelga mientras suena: ABANDONED, intentos cancelados y avisos enviados', async () => {
    const a = await h.agent('A');
    const { callId, providerCallId } = await h.call();
    await h.engine.ingestProviderEvent({ provider: 'simulator', providerEventId: 'hang1', providerCallId, type: 'hangup', occurredAt: new Date().toISOString() });
    const { call } = await h.engine.getCallDetail(callId);
    expect(call.status).toBe('ABANDONED');
    expect((await h.engine.getAgent(a)).internalStatus).toBe('AVAILABLE');
    expect(h.messages.some((m) => m.t === 'to_agents' && m.type === 'call.cancelled')).toBe(true);
    expect(h.provider.log.some((l) => l.op === 'cancel' && l.callId === callId)).toBe(true);
  });

  it('wrap-up: tras terminar queda en WRAP_UP y vuelve a disponible con el sweeper', async () => {
    await h.close();
    h = await createHarness({ clock: 'manual', cfg: { wrapUpMs: 3000 } }); clock = h.clock as ManualClock;
    const a = await h.agent('A');
    const { callId } = await h.call();
    await h.engine.claim(callId, a); await h.engine.endCall(callId, 'agent', a);
    expect((await h.engine.getAgent(a)).internalStatus).toBe('WRAP_UP');
    clock.advance(3001); await h.engine.sweep();
    expect((await h.engine.getAgent(a)).internalStatus).toBe('AVAILABLE');
  });
});

describe('Escenario 3: desconexión de agente', () => {
  let h: Harness; let clock: ManualClock;
  beforeEach(async () => { h = await createHarness({ clock: 'manual' }); clock = h.clock as ManualClock; });
  afterEach(async () => { await h.close(); });

  it('agente sonando que pierde el socket: tras la gracia se desconecta y los demás siguen pudiendo tomarla', async () => {
    const a = await h.agent('A'); const b = await h.agent('B');
    const { callId } = await h.call();
    await h.engine.agentSocketLost(a);
    clock.advance(h.engine.cfg.disconnectGraceMs - 1); await h.engine.sweep();
    expect((await h.engine.getAgent(a)).internalStatus).toBe('RINGING'); // aún dentro de la gracia
    clock.advance(2); await h.engine.sweep(); await h.engine.idle();
    expect((await h.engine.getAgent(a)).internalStatus).toBe('DISCONNECTED');
    expect((await h.engine.claim(callId, a)).result).toBe('NOT_OFFERED');
    expect((await h.engine.claim(callId, b)).result).toBe('WON');
    await assertInvariants(h.pool);
  });

  it('si era el único agente la llamada vuelve a cola (no se pierde)', async () => {
    const a = await h.agent('A');
    const { callId } = await h.call();
    await h.engine.agentSocketLost(a);
    clock.advance(h.engine.cfg.disconnectGraceMs + 1); await h.engine.sweep(); await h.engine.idle();
    expect((await h.engine.getCallDetail(callId)).call.status).toBe('QUEUED');
  });

  it('reconexión dentro de la gracia no pierde la llamada', async () => {
    const a = await h.agent('A');
    const { callId } = await h.call();
    await h.engine.agentSocketLost(a);
    clock.advance(2000); await h.engine.agentSocketRestored(a);
    clock.advance(10_000); await h.engine.sweep();
    expect((await h.engine.getAgent(a)).internalStatus).toBe('RINGING');
    expect((await h.engine.claim(callId, a)).result).toBe('WON');
  });

  it('agente que pierde el socket DESPUÉS de aceptar: llamada FAILED con needs_callback tras la gracia larga', async () => {
    const a = await h.agent('A');
    const { callId } = await h.call();
    await h.engine.claim(callId, a);
    await h.engine.agentSocketLost(a);
    clock.advance(h.engine.cfg.postAcceptGraceMs - 1); await h.engine.sweep();
    expect((await h.engine.getCallDetail(callId)).call.status).toBe('ASSIGNED');
    clock.advance(2); await h.engine.sweep(); await h.engine.idle();
    const { call } = await h.engine.getCallDetail(callId);
    expect(call.status).toBe('FAILED'); expect(call.needsCallback).toBe(true);
    expect((await h.engine.getAgent(a)).internalStatus).toBe('DISCONNECTED');
    await assertInvariants(h.pool);
  });

  it('pasar a "ocupado" mientras suena cancela su intento', async () => {
    const a = await h.agent('A'); const b = await h.agent('B');
    const { callId } = await h.call();
    await h.engine.setAgentStatus(a, 'BUSY');
    expect((await h.engine.claim(callId, a)).result).toBe('NOT_OFFERED');
    expect((await h.engine.claim(callId, b)).result).toBe('WON');
  });
});
