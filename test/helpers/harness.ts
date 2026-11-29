import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { migrate } from '../../src/db/migrate.js';
import { createPool } from '../../src/db/pool.js';
import { ManualClock, systemClock, type Clock } from '../../src/domain/clock.js';
import { Engine, type EngineConfig } from '../../src/engine/engine.js';
import { SimulatorProvider } from '../../src/providers/simulator/simulator.js';
import { InProcessBus, type BusMessage } from '../../src/realtime/bus.js';

export const DEFAULT_CFG: EngineConfig = {
  queueMaxWaitMs: 20_000, ringTimeoutMs: 30_000, disconnectGraceMs: 5_000, postAcceptGraceMs: 15_000, wrapUpMs: 0,
};

export interface Harness {
  engine: Engine; pool: pg.Pool; provider: SimulatorProvider; bus: InProcessBus; clock: Clock;
  messages: BusMessage[]; dbName: string;
  agent: (name: string, o?: { campaigns?: string[]; products?: string[]; available?: boolean }) => Promise<string>;
  call: (o?: { campaign?: string; product?: string }) => Promise<{ callId: string; providerCallId: string }>;
  close: () => Promise<void>;
}

export async function createHarness(o: { clock?: 'manual' | 'system'; cfg?: Partial<EngineConfig>; poolMax?: number } = {}): Promise<Harness> {
  const port = Number(process.env.TEST_PG_PORT);
  const admin = new pg.Client({ connectionString: `postgres://postgres:postgres@localhost:${port}/postgres` });
  await admin.connect();
  const dbName = `t_${randomUUID().replace(/-/g, '')}`;
  await admin.query(`CREATE DATABASE ${dbName}`);
  await admin.end();

  const pool = createPool(`postgres://postgres:postgres@localhost:${port}/${dbName}`, o.poolMax ?? 30);
  await migrate(pool);
  const clock: Clock = o.clock === 'manual' ? new ManualClock() : systemClock;
  const provider = new SimulatorProvider(10, true);
  const bus = new InProcessBus();
  const messages: BusMessage[] = [];
  bus.subscribe((m) => messages.push(m));
  const engine = new Engine({ pool, provider, bus, clock, cfg: { ...DEFAULT_CFG, ...o.cfg } });
  provider.setEventSink((e) => engine.ingestProviderEvent(e));

  await engine.createCampaign({ id: 'c1', name: 'Campaña 1' });
  await engine.createCampaign({ id: 'c2', name: 'Campaña 2' });

  const agent: Harness['agent'] = async (name, a = {}) => {
    const created = await engine.createAgent({ name, campaigns: a.campaigns ?? ['c1'], products: a.products ?? ['AUTO'] });
    if (a.available !== false) await engine.setAgentStatus(created.id, 'AVAILABLE');
    return created.id;
  };
  const call: Harness['call'] = async (c = {}) => {
    const providerCallId = `call_${randomUUID()}`;
    const r = await engine.ingestProviderEvent({
      provider: 'simulator', providerEventId: `evt_${randomUUID()}`, providerCallId, type: 'incoming',
      occurredAt: new Date().toISOString(), fromNumber: '+15555550100', campaignId: c.campaign ?? 'c1', product: c.product ?? 'AUTO',
    });
    return { callId: r.callId!, providerCallId };
  };
  const close = async () => {
    provider.close(); await engine.idle(); await pool.end();
    const a2 = new pg.Client({ connectionString: `postgres://postgres:postgres@localhost:${port}/postgres` });
    await a2.connect(); await a2.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`).catch(() => {}); await a2.end();
  };
  return { engine, pool, provider, bus, clock, messages, dbName, agent, call, close };
}
