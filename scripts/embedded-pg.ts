import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';

export interface EmbeddedHandle {
  url: (db: string) => string;
  createDatabase: (name: string) => Promise<void>;
  stop: () => Promise<void>;
  port: number;
}

/** PostgreSQL 17 real (binarios de npm) para correr sin Docker. Con `dir` persiste datos; sin él usa un directorio temporal. */
export async function startEmbeddedPostgres(opts: { port: number; dir?: string; persistent?: boolean }): Promise<EmbeddedHandle> {
  const dir = opts.dir ?? mkdtempSync(join(tmpdir(), 'ecomfy-pg-'));
  const fresh = !existsSync(join(dir, 'PG_VERSION'));
  const pg = new EmbeddedPostgres({
    databaseDir: dir, user: 'postgres', password: 'postgres', port: opts.port,
    persistent: opts.persistent ?? false,
    onLog: () => {}, onError: (e) => { if (process.env.PG_VERBOSE) console.error(e); },
    postgresFlags: ['-c', 'max_connections=300', '-c', 'fsync=off', '-c', 'synchronous_commit=off', '-c', 'full_page_writes=off'],
  });
  if (fresh) await pg.initialise();
  await pg.start();
  return {
    port: opts.port,
    url: (db) => `postgres://postgres:postgres@localhost:${opts.port}/${db}`,
    createDatabase: async (name) => { try { await pg.createDatabase(name); } catch (e: any) { if (!/already exists/.test(String(e?.message))) throw e; } },
    stop: async () => { await pg.stop(); if (!opts.dir) { try { rmSync(dir, { recursive: true, force: true }); } catch { /* temp */ } } },
  };
}
