import { loadConfig } from './config.js';
import { createPool } from './db/pool.js';
import { migrate } from './db/migrate.js';
import { systemClock } from './domain/clock.js';
import { Engine } from './engine/engine.js';
import { buildServer } from './http/server.js';
import { SimulatorProvider } from './providers/simulator/simulator.js';
import { InProcessBus } from './realtime/bus.js';
import { Gateway } from './realtime/gateway.js';

export async function start(overrides: Partial<NodeJS.ProcessEnv> = {}) {
  const cfg = loadConfig({ ...process.env, ...overrides });
  const pool = createPool(cfg.DATABASE_URL, cfg.DB_POOL_MAX);
  await migrate(pool);

  const provider = new SimulatorProvider(cfg.SIM_BRIDGE_DELAY_MS);
  const bus = new InProcessBus();
  const engine = new Engine({
    pool, provider, bus, clock: systemClock,
    cfg: {
      queueMaxWaitMs: cfg.QUEUE_MAX_WAIT_MS, ringTimeoutMs: cfg.RING_TIMEOUT_MS, disconnectGraceMs: cfg.DISCONNECT_GRACE_MS,
      postAcceptGraceMs: cfg.POST_ACCEPT_GRACE_MS, wrapUpMs: cfg.WRAP_UP_MS,
    },
  });
  provider.setEventSink((e) => engine.ingestProviderEvent(e));
  await engine.recoverOnBoot();

  const app = await buildServer(engine, cfg);
  const gateway = new Gateway(engine, bus, { pingIntervalMs: cfg.WS_PING_INTERVAL_MS, flushMs: cfg.MONITOR_FLUSH_MS, now: () => systemClock.now() });
  gateway.attach(app.server);

  const sweeper = setInterval(() => { engine.sweep().catch((e) => console.error('[sweeper]', e)); }, cfg.SWEEP_INTERVAL_MS);
  sweeper.unref();

  await app.listen({ port: cfg.PORT, host: cfg.HOST });
  console.log(`Ecomfy router escuchando en http://localhost:${cfg.PORT}`);

  const stop = async () => {
    clearInterval(sweeper);
    provider.close();
    await gateway.close();
    await app.close();
    await engine.idle();
    await pool.end();
  };
  return { app, engine, gateway, pool, stop, cfg };
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop()!);
if (isMain) {
  start().then((s) => {
    for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => { s.stop().finally(() => process.exit(0)); });
  }).catch((e) => { console.error(e); process.exit(1); });
}
