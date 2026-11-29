/**
 * Demo para la defensa (D4): N agentes reclaman LA MISMA llamada a la vez contra un servidor en marcha.
 * Uso: npm run demo:race [-- --base http://localhost:3000 --agents 5 --rounds 3]
 * Requiere el servidor activo (npm run start:local) con agentes de demo (seed).
 */
import WebSocket from 'ws';

const arg = (n: string, d: string) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const base = arg('base', 'http://localhost:3000');
const rounds = Number(arg('rounds', '3'));
const wsBase = base.replace(/^http/, 'ws');

async function j(path: string, method = 'GET', body?: unknown) {
  const r = await fetch(base + path, { method, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, data: await r.json().catch(() => null) as any };
}

const campaign = 'auto-us';
const agents = ((await j('/api/agents')).data as any[]).filter((a) => a.campaigns.includes(campaign) && a.products.includes('AUTO'));
if (agents.length < 2) { console.error('Se necesitan ≥2 agentes elegibles (corra npm run seed).'); process.exit(1); }
console.log(`Agentes elegibles (campaña ${campaign}, AUTO): ${agents.map((a) => a.name).join(', ')}`);

const offers = new Map<string, string[]>(); // callId -> agentIds notificados
const sockets: WebSocket[] = [];
await Promise.all(agents.map((a) => new Promise<void>((res) => {
  const ws = new WebSocket(`${wsBase}/ws/agent?agentId=${a.id}`);
  sockets.push(ws);
  ws.on('message', (raw) => {
    const m = JSON.parse(String(raw));
    if (m.type === 'snapshot') res();
    if (m.type === 'call.ringing') {
      ws.send(JSON.stringify({ type: 'ack', callId: m.data.callId }));
      offers.set(m.data.callId, [...(offers.get(m.data.callId) ?? []), a.id]);
    }
  });
})));

for (let round = 1; round <= rounds; round++) {
  for (const a of agents) await j(`/api/agents/${a.id}/status`, 'PUT', { status: 'disponible' });
  const sim = await j('/api/simulate/call', 'POST', { campaign, product: 'AUTO' });
  const callId = sim.data.callId as string;
  for (let i = 0; i < 50 && (offers.get(callId)?.length ?? 0) < agents.length; i++) await new Promise((r) => setTimeout(r, 20));
  const ringing = offers.get(callId) ?? [];
  const t = Date.now();
  const res = await Promise.all(ringing.map((id) => j(`/api/agents/${id}/calls/${callId}/claim`, 'POST')));
  const ms = Date.now() - t;
  const wins = res.filter((r) => r.status === 200).length;
  const taken = res.filter((r) => r.status === 409).length;
  const detail = (await j(`/api/calls/${callId}`)).data;
  const winner = agents.find((a) => a.id === detail.call.winnerAgentId)?.name;
  console.log(`Ronda ${round}: ${ringing.length} agentes sonaron · reclamos simultáneos en ${ms} ms → ganadores=${wins} (${winner}), "ya tomada"=${taken} · estado=${detail.call.status} · asignación=${Math.round(detail.call.assignmentMs)} ms`);
  if (wins !== 1) { console.error('¡VIOLACIÓN DE ASIGNACIÓN ÚNICA!'); process.exit(2); }
  await new Promise((r) => setTimeout(r, 450)); // deja pasar el "bridged" del simulador
  await j(`/api/agents/${detail.call.winnerAgentId}/calls/${callId}/end`, 'POST');
  await new Promise((r) => setTimeout(r, 3200)); // wrap-up
}
for (const s of sockets) s.close();
console.log('OK: en todas las rondas hubo exactamente un ganador.');
process.exit(0);
