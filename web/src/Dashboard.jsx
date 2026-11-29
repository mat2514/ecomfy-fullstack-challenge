import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api, useSocket } from './api.js';

const ms = (v) => (v == null ? '–' : `${Math.round(v)} ms`);
const short = (id) => id?.slice(0, 8);
const Kpi = ({ n, label }) => <div className="card kpi"><b>{n ?? '–'}</b><span>{label}</span></div>;
const LatRow = ({ name, s, hint }) => (
  <tr><td>{name}<div className="mut" style={{ fontSize: 11 }}>{hint}</div></td><td className="num">{s?.n ?? 0}</td><td className="num">{ms(s?.avg)}</td>
    <td className="num">{ms(s?.p50)}</td><td className="num">{ms(s?.p95)}</td><td className="num">{ms(s?.p99)}</td></tr>
);

export default function Dashboard() {
  const [calls, setCalls] = useState(new Map());
  const [agents, setAgents] = useState(new Map());
  const [m, setM] = useState(null);
  const [campaigns, setCampaigns] = useState([]);
  const [form, setForm] = useState({ campaign: '', product: 'AUTO', count: 1 });

  const onMsg = useCallback((msg) => {
    if (msg.type === 'snapshot') { setCalls(new Map(msg.calls.map((c) => [c.id, c]))); setAgents(new Map(msg.agents.map((a) => [a.id, a]))); setM(msg.metrics); }
    if (msg.type === 'update') {
      setCalls((p) => { const n = new Map(p); msg.calls.forEach((c) => n.set(c.id, c)); return n; });
      setAgents((p) => { const n = new Map(p); msg.agents.forEach((a) => n.set(a.id, a)); return n; });
      setM(msg.metrics);
    }
  }, []);
  const connected = useSocket('/ws/monitor', onMsg);
  useEffect(() => { api('/api/campaigns').then((r) => { setCampaigns(r.data); setForm((f) => ({ ...f, campaign: f.campaign || r.data[0]?.id || '' })); }); }, []);

  const callList = useMemo(() => [...calls.values()].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt)).slice(0, 60), [calls]);
  const agentList = useMemo(() => [...agents.values()], [agents]);
  const simulate = async () => { for (let i = 0; i < form.count; i++) api('/api/simulate/call', 'POST', { campaign: form.campaign, product: form.product }); };

  return (
    <>
      <div className="row"><span className={`dot ${connected ? 'on' : ''}`} /> {connected ? 'Tiempo real conectado' : 'Reconectando…'}
        <span className="mut">· actualizado {m ? new Date(m.generatedAt).toLocaleTimeString() : '–'}</span></div>
      <h2>Llamadas</h2>
      <div className="grid kpis">
        <Kpi n={m?.calls.incoming} label="Entrantes (total)" /><Kpi n={m?.calls.inDistribution} label="En distribución" />
        <Kpi n={m?.calls.queued} label="En cola" /><Kpi n={m?.calls.ringing} label="Sonando" /><Kpi n={m?.calls.active} label="En curso" />
        <Kpi n={m?.calls.assigned} label="Asignadas" /><Kpi n={m?.calls.completed} label="Completadas" />
        <Kpi n={m?.calls.noAnswer} label="Sin respuesta" /><Kpi n={m?.calls.abandoned} label="Abandonadas" /><Kpi n={m?.calls.failed} label="Fallidas" />
        <Kpi n={m?.calls.needsCallback} label="Requieren devolver llamada" />
      </div>
      <h2>Agentes</h2>
      <div className="grid kpis">
        <Kpi n={m?.agents.available} label="Disponibles" /><Kpi n={m?.agents.busy} label="Ocupados" /><Kpi n={m?.agents.disconnected} label="Desconectados" />
        <Kpi n={m ? `${(m.claims.lostRate * 100).toFixed(0)} %` : null} label="Reclamos perdidos" />
        <Kpi n={m ? ms(m.queue.oldestAgeMs) : null} label="Espera más antigua en cola" /><Kpi n={m?.health.duplicateWebhooksDiscarded} label="Webhooks duplicados descartados" />
      </div>
      <h2>Latencias (medidas con marcas de tiempo por llamada)</h2>
      <div className="card"><table><thead><tr><th>Métrica</th><th className="num">n</th><th className="num">prom.</th><th className="num">p50</th><th className="num">p95</th><th className="num">p99</th></tr></thead><tbody>
        <LatRow name="Tiempo de asignación" s={m?.assignmentMs} hint="recibida → un agente gana" />
        <LatRow name="Latencia de despacho" s={m?.dispatchLatencyMs} hint="recibida → notificación a cada agente" />
        <LatRow name="Notificación → confirmación" s={m?.notifyToAckMs} hint="enviada → el cliente del agente confirma" />
        <LatRow name="Conexión con proveedor" s={m?.providerConnectMs} hint="asignada → puente establecido" />
      </tbody></table></div>
      <h2>Simulador de llamada entrante</h2>
      <div className="card row">
        <select value={form.campaign} onChange={(e) => setForm({ ...form, campaign: e.target.value })}>{campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <select value={form.product} onChange={(e) => setForm({ ...form, product: e.target.value })}>{['AUTO', 'HEALTH', 'LIFE', 'MEDICARE', 'HOME'].map((p) => <option key={p}>{p}</option>)}</select>
        <input type="number" min="1" max="200" value={form.count} onChange={(e) => setForm({ ...form, count: +e.target.value })} style={{ width: 70 }} />
        <button onClick={simulate}>Simular llamada(s)</button>
      </div>
      <h2>Por agente</h2>
      <div className="card"><table><thead><tr><th>Agente</th><th>Estado</th><th className="num">Recibidas</th><th className="num">Aceptadas</th><th>Llamada actual</th><th>Campañas</th><th>Productos</th></tr></thead><tbody>
        {agentList.map((a) => <tr key={a.id}><td>{a.name}</td><td><span className={`pill ${a.internalStatus}`}>{a.internalStatus}</span></td>
          <td className="num">{a.callsReceived}</td><td className="num">{a.callsAccepted}</td><td>{short(a.currentCallId) ?? '–'}</td><td>{a.campaigns.join(', ')}</td><td>{a.products.join(', ')}</td></tr>)}
      </tbody></table></div>
      <h2>Por llamada (últimas 60)</h2>
      <div className="card"><table><thead><tr><th>Call ID</th><th>Estado</th><th>Campaña / producto</th><th>Ganador</th><th className="num">Asignación</th><th className="num">Timbre</th><th>Fin</th></tr></thead><tbody>
        {callList.map((c) => <tr key={c.id}><td title={c.id}>{short(c.id)}</td><td><span className={`pill ${c.status}`}>{c.status}</span></td><td>{c.campaignId} / {c.product}</td>
          <td>{c.winnerName ?? '–'}</td><td className="num">{ms(c.assignmentMs)}</td><td className="num">{ms(c.ringMs)}</td><td>{c.endReason ?? ''}{c.needsCallback ? ' ⟲' : ''}</td></tr>)}
      </tbody></table></div>
    </>
  );
}
