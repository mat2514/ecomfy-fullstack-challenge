/** Datos de demo por API (idempotente). Uso: npm run seed [-- http://localhost:3000] */
export async function seed(base = 'http://localhost:3000') {
  const post = (p: string, body: unknown) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  for (const c of [['auto-us', 'Auto Insurance US'], ['health-us', 'Health Insurance US'], ['medicare-us', 'Medicare US']]) {
    await post('/api/campaigns', { id: c[0], name: c[1] });
  }
  const existing = await (await fetch(base + '/api/agents')).json() as unknown[];
  if (existing.length) return;
  const people: Array<[string, string[], string[]]> = [
    ['Ana', ['auto-us', 'health-us'], ['AUTO', 'HEALTH']],
    ['Bruno', ['auto-us'], ['AUTO']],
    ['Carla', ['health-us', 'medicare-us'], ['HEALTH', 'MEDICARE']],
    ['Diego', ['auto-us', 'health-us', 'medicare-us'], ['AUTO', 'HEALTH', 'MEDICARE']],
    ['Elena', ['medicare-us'], ['MEDICARE']],
  ];
  for (const [name, campaigns, products] of people) await post('/api/agents', { name, campaigns, products });
}
if (import.meta.url.endsWith(process.argv[1]?.split('/').pop() ?? '#')) {
  seed(process.argv[2]).then(() => console.log('seed listo')).catch((e) => { console.error(e); process.exit(1); });
}
