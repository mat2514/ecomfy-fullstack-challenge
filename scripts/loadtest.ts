/**
 * Prueba de carga (escenario 2). Levanta un PostgreSQL 17 embebido, dispara N llamadas simultáneas contra el
 * motor (con agentes simulados autónomos), verifica invariantes y guarda los números REALES en docs/resultados/.
 * Uso: npm run loadtest [-- --calls 500 --agents 100 --runs 3]
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import { startEmbeddedPostgres } from './embedded-pg.js';

const arg = (n: string, d: number) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const calls = arg('calls', 500), agents = arg('agents', 100), runs = arg('runs', 3);

const port = 55000 + Math.floor(Math.random() * 900);
const pg = await startEmbeddedPostgres({ port });
process.env.TEST_PG_PORT = String(port);
const { createHarness } = await import('../test/helpers/harness.js');
const { runLoad } = await import('../test/helpers/load.js');
const { assertInvariants } = await import('../test/helpers/invariants.js');

const results: any[] = [];
for (let i = 1; i <= runs; i++) {
  const h = await createHarness({ poolMax: 30, cfg: { queueMaxWaitMs: 120_000, ringTimeoutMs: 60_000 } });
  const r = await runLoad(h, { calls, agents });
  await assertInvariants(h.pool);
  const ver = (await h.pool.query('SHOW server_version')).rows[0].server_version;
  results.push({ run: i, postgres: ver, ...r });
  console.log(`corrida ${i}: ${r.calls} llamadas en ${r.msToResolveAll} ms (${r.callsPerSecond}/s) · COMPLETED=${r.byStatus.COMPLETED ?? 0} · ganadores=${r.wins} · asignación p50/p95/p99=${Math.round(r.assignmentMs.p50)}/${Math.round(r.assignmentMs.p95)}/${Math.round(r.assignmentMs.p99)} ms`);
  await h.close();
}
await pg.stop();

const env = {
  fecha: new Date().toISOString(), node: process.version, so: `${os.type()} ${os.release()} ${os.arch()}`,
  cpu: `${os.cpus().length}x ${os.cpus()[0]?.model}`, ramGB: +(os.totalmem() / 1e9).toFixed(1),
  nota: 'PostgreSQL embebido en la MISMA máquina que el generador de carga y el motor; pool de 30 conexiones; sin red real.',
};
mkdirSync('docs/resultados', { recursive: true });
writeFileSync(`docs/resultados/carga-${calls}.json`, JSON.stringify({ comando: `npm run loadtest -- --calls ${calls} --agents ${agents} --runs ${runs}`, env, results }, null, 2));
const f = (x: number) => Math.round(x);
const md = [
  `# Prueba de carga: ${calls} llamadas concurrentes, ${agents} agentes`, '',
  `Generado por \`npm run loadtest\` el ${env.fecha}. Máquina: ${env.cpu}, ${env.ramGB} GB RAM, ${env.so}, Node ${env.node}.`, '',
  `> ${env.nota}`, '',
  '| Corrida | Tiempo total (ms) | Llamadas/s | COMPLETED | Ganadores | Reclamos enviados | Perdidos (ALREADY_TAKEN) | Asignación p50/p95/p99 (ms) | Ingesta p95 (ms) |',
  '|---|---|---|---|---|---|---|---|---|',
  ...results.map((r) => `| ${r.run} | ${r.msToResolveAll} | ${r.callsPerSecond} | ${r.byStatus.COMPLETED ?? 0} | ${r.wins} | ${r.agentClaimsSent} | ${r.alreadyTaken} | ${f(r.assignmentMs.p50)}/${f(r.assignmentMs.p95)}/${f(r.assignmentMs.p99)} | ${r.ingestLatencyMs.p95} |`),
  '', 'Invariantes verificados al terminar cada corrida: 0 llamadas con más de un ganador, 0 agentes con más de una llamada activa, ningún intento "sonando" en llamadas terminadas.', '',
].join('\n');
writeFileSync(`docs/resultados/carga-${calls}.md`, md);
console.log('\nGuardado en docs/resultados/carga-' + calls + '.{md,json}');
