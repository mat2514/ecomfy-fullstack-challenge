import { randomUUID } from 'node:crypto';
import type { Harness } from './harness.js';

export interface LoadOptions { calls: number; agents: number; talkMs?: number; reactMaxMs?: number; timeoutMs?: number }

/** Agentes simulados autónomos: al sonar reclaman tras un retardo aleatorio; si ganan "hablan" y cuelgan. */
export async function runLoad(h: Harness, o: LoadOptions) {
  const talk = o.talkMs ?? 40, react = o.reactMaxMs ?? 15;
  const agentIds: string[] = [];
  for (let i = 0; i < o.agents; i++) agentIds.push(await h.agent(`L${i}`));
  const set = new Set(agentIds);
  let claimsSent = 0, wins = 0, taken = 0, other = 0;
  const pending = new Set<Promise<unknown>>();
  const track = (p: Promise<unknown>) => { pending.add(p); p.finally(() => pending.delete(p)); };

  const unsub = h.bus.subscribe((m) => {
    if (m.t !== 'to_agents' || m.type !== 'call.ringing') return;
    const callId = (m.data as any).callId as string;
    for (const id of m.agentIds) {
      if (!set.has(id)) continue;
      track(new Promise<void>((res) => setTimeout(async () => {
        try {
          claimsSent++;
          const r = await h.engine.claim(callId, id);
          if (r.result === 'WON') {
            wins++;
            await new Promise((x) => setTimeout(x, talk));
            await h.engine.endCall(callId, 'agent', id);
          } else if (r.result === 'ALREADY_TAKEN') taken++; else other++;
        } catch (e) { console.error('[load] error de agente:', e); } finally { res(); }
      }, Math.random() * react)));
    }
  });

  const sweeper = setInterval(() => { h.engine.sweep().catch(() => {}); }, 250);
  const t0 = Date.now();
  const ingestLat: number[] = [];
  const results = await Promise.all(Array.from({ length: o.calls }, async () => {
    const s = Date.now();
    const r = await h.engine.ingestProviderEvent({
      provider: 'simulator', providerEventId: `evt_${randomUUID()}`, providerCallId: `call_${randomUUID()}`, type: 'incoming',
      occurredAt: new Date().toISOString(), fromNumber: '+15555550100', campaignId: 'c1', product: 'AUTO',
    });
    ingestLat.push(Date.now() - s);
    return r;
  }));
  const tIngested = Date.now() - t0;

  const deadline = Date.now() + (o.timeoutMs ?? 120_000);
  for (;;) {
    const n = await h.pool.query(`SELECT count(*)::int n FROM calls WHERE status NOT IN ('COMPLETED','NO_ANSWER','ABANDONED','FAILED')`);
    if (n.rows[0].n === 0) break;
    if (Date.now() > deadline) throw new Error(`timeout: quedan ${n.rows[0].n} llamadas sin terminar`);
    await new Promise((r) => setTimeout(r, 100));
  }
  const tDone = Date.now() - t0;
  while (pending.size) await Promise.allSettled([...pending]);
  clearInterval(sweeper); unsub(); await h.engine.idle();

  const by = await h.pool.query(`SELECT status, count(*)::int n FROM calls GROUP BY status ORDER BY status`);
  const metrics = await h.engine.getMetrics();
  ingestLat.sort((a, b) => a - b);
  const q = (p: number) => ingestLat[Math.min(ingestLat.length - 1, Math.floor(p * ingestLat.length))];
  return {
    calls: o.calls, agents: o.agents, accepted: results.filter((r) => !r.duplicate).length,
    msToIngestAll: tIngested, msToResolveAll: tDone, callsPerSecond: +(o.calls / (tDone / 1000)).toFixed(1),
    byStatus: Object.fromEntries(by.rows.map((r) => [r.status, r.n])),
    agentClaimsSent: claimsSent, wins, alreadyTaken: taken, otherClaimResults: other,
    ingestLatencyMs: { p50: q(0.5), p95: q(0.95), p99: q(0.99), max: ingestLat[ingestLat.length - 1] },
    assignmentMs: metrics.assignmentMs, dispatchLatencyMs: metrics.dispatchLatencyMs, queue: metrics.queue,
  };
}
