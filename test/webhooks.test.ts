import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from './helpers/harness.js';
import { assertInvariants } from './helpers/invariants.js';
import { buildServer } from '../src/http/server.js';
import { loadConfig } from '../src/config.js';

const evt = (id: string, callId: string, type = 'incoming') => ({
  provider: 'simulator', providerEventId: id, providerCallId: callId, type: type as any,
  occurredAt: new Date().toISOString(), fromNumber: '+15555550111', campaignId: 'c1', product: 'AUTO',
});

describe('Escenario 5: webhooks duplicados / idempotencia', () => {
  let h: Harness;
  beforeAll(async () => { h = await createHarness({ poolMax: 40 }); });
  afterAll(async () => { await h.close(); });

  it('20 entregas simultáneas del mismo evento crean UNA llamada y 19 se marcan duplicado', async () => {
    await h.agent('A');
    const rs = await Promise.all(Array.from({ length: 20 }, () => h.engine.ingestProviderEvent(evt('E1', 'P1'))));
    expect(rs.filter((r) => !r.duplicate)).toHaveLength(1);
    expect(rs.filter((r) => r.duplicate)).toHaveLength(19);
    const n = await h.pool.query(`SELECT count(*)::int n FROM calls WHERE provider_call_id='P1'`);
    expect(n.rows[0].n).toBe(1);
    const att = await h.pool.query(`SELECT count(*)::int n FROM dispatch_attempts`);
    expect(att.rows[0].n).toBe(1); // se despachó una sola vez
    const dups = await h.pool.query(`SELECT count(*)::int n FROM call_events WHERE type='webhook.duplicate'`);
    expect(dups.rows[0].n).toBe(19);
  });

  it('mismo ID de llamada con distinto ID de evento (reintento del proveedor) no crea otra llamada', async () => {
    const a = await h.engine.ingestProviderEvent(evt('E2', 'P2'));
    const b = await h.engine.ingestProviderEvent(evt('E3', 'P2'));
    expect(a.duplicate).toBe(false); expect(b.duplicate).toBe(true); expect(b.callId).toBe(a.callId);
  });

  it('hangup duplicado y bridged tardío son inofensivos', async () => {
    const r = await h.engine.ingestProviderEvent(evt('E4', 'P4'));
    await h.engine.ingestProviderEvent(evt('H1', 'P4', 'hangup'));
    const again = await h.engine.ingestProviderEvent(evt('H1', 'P4', 'hangup'));
    expect(again.duplicate).toBe(true);
    const late = await h.engine.ingestProviderEvent(evt('B1', 'P4', 'bridged'));
    expect(late.ignored).toMatch(/BRIDGED_IGNORED/);
    expect((await h.engine.getCallDetail(r.callId!)).call.status).toBe('ABANDONED');
    await assertInvariants(h.pool);
  });

  it('evento de una llamada desconocida se registra como huérfano y no rompe nada', async () => {
    const r = await h.engine.ingestProviderEvent(evt('O1', 'NOPE', 'hangup'));
    expect(r.ignored).toBe('UNKNOWN_CALL');
  });

  it('por HTTP: el duplicado responde 200 con {duplicate:true}; datos inválidos 400/422', async () => {
    const app = await buildServer(h.engine, loadConfig({ WEB_DIST: '/nonexistent' }));
    const body = { eventId: 'HTTP1', type: 'incoming', callId: 'PH1', from: '+15555550123', campaign: 'c1', product: 'AUTO' };
    const r1 = await app.inject({ method: 'POST', url: '/webhooks/simulator', payload: body });
    const r2 = await app.inject({ method: 'POST', url: '/webhooks/simulator', payload: body });
    expect(r1.statusCode).toBe(200); expect(r1.json().duplicate).toBe(false);
    expect(r2.statusCode).toBe(200); expect(r2.json().duplicate).toBe(true);
    expect((await app.inject({ method: 'POST', url: '/webhooks/simulator', payload: { type: 'incoming' } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/webhooks/simulator', payload: { ...body, eventId: 'HTTP2', callId: 'PH2', product: 'BOAT' } })).statusCode).toBe(422);
    await app.close();
  });
});
