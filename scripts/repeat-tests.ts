/** Ejecuta la suite completa N veces seguidas (por defecto 10) y registra el resultado. Uso: npm run test:repeat */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const n = Number(process.argv[2] ?? 10);
const rows: string[] = [];
let failed = 0;
for (let i = 1; i <= n; i++) {
  const t = Date.now();
  const r = spawnSync('npx', ['vitest', 'run'], { encoding: 'utf8', env: { ...process.env, RACE_ITERATIONS: '100' } });
  const out = (r.stdout ?? '') + (r.stderr ?? '');
  const m = out.match(/Tests\s+(.*)/);
  const ok = r.status === 0;
  if (!ok) { failed++; console.error(out.slice(-2000)); }
  const line = `corrida ${i}/${n}: ${ok ? 'OK' : 'FALLÓ'} · ${m?.[1]?.trim() ?? '?'} · ${((Date.now() - t) / 1000).toFixed(1)} s`;
  console.log(line); rows.push(line);
}
mkdirSync('docs/resultados', { recursive: true });
writeFileSync('docs/resultados/repeticion-suite.md', [
  `# Repetición de la suite completa (${n} veces seguidas)`, '',
  `Generado por \`npm run test:repeat\` el ${new Date().toISOString()}. El escenario 1 ejecuta 100 iteraciones por corrida.`, '',
  ...rows.map((r) => `- ${r}`), '', failed ? `**${failed} corrida(s) fallaron.**` : `**Las ${n} corridas pasaron.**`, '',
].join('\n'));
process.exit(failed ? 1 : 0);
