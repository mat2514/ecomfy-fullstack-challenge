import { startEmbeddedPostgres, type EmbeddedHandle } from '../scripts/embedded-pg.js';

let handle: EmbeddedHandle | undefined;

/** Un único PostgreSQL embebido para toda la suite; cada archivo de prueba crea su propia base. */
export async function setup() {
  if (process.env.TEST_DATABASE_ADMIN_URL) return; // CI con Postgres propio
  const port = 54000 + Math.floor(Math.random() * 900);
  handle = await startEmbeddedPostgres({ port });
  process.env.TEST_PG_PORT = String(port);
}

export async function teardown() { await handle?.stop(); }
