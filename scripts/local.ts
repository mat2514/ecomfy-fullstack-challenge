/** Arranque local SIN Docker: PostgreSQL 17 embebido (persistente en .pgdata) + servidor + datos de demo. */
import { startEmbeddedPostgres } from './embedded-pg.js';

const port = Number(process.env.LOCAL_PG_PORT ?? 54329);
const pg = await startEmbeddedPostgres({ port, dir: '.pgdata', persistent: true }).catch((e) => {
  console.error('\nNo se pudo iniciar PostgreSQL embebido.', e ?? '');
  console.error('Si .pgdata viene de otra máquina o de una ejecución interrumpida, bórrelo (rm -rf .pgdata) y reintente; si el puerto está ocupado use LOCAL_PG_PORT=54330.');
  process.exit(1);
});
await pg.createDatabase('ecomfy');
const { start } = await import('../src/main.js');
const { seed } = await import('./seed.js');
const app = await start({ DATABASE_URL: pg.url('ecomfy') });
await seed(`http://localhost:${app.cfg.PORT}`);
console.log(`Panel: http://localhost:${app.cfg.PORT}  ·  Vista de agente: http://localhost:${app.cfg.PORT}/#/agent`);
for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => { app.stop().then(() => pg.stop()).finally(() => process.exit(0)); });
}
