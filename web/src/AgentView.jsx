import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, useSocket } from './api.js';

export default function AgentView() {
  const [agents, setAgents] = useState([]);
  const [agentId, setAgentId] = useState(localStorage.getItem('agentId') || '');
  const [agent, setAgent] = useState(null);
  const [offers, setOffers] = useState([]);
  const [active, setActive] = useState(null);
  const [note, setNote] = useState('');
  const [now, setNow] = useState(Date.now());
  const wsRef = useRef(null);

  useEffect(() => { api('/api/agents').then((r) => setAgents(r.data)); const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, []);
  const refresh = useCallback(async () => { if (agentId) setAgent((await api(`/api/agents/${agentId}`)).data); }, [agentId]);
  useEffect(() => { localStorage.setItem('agentId', agentId); setOffers([]); setActive(null); setNote(''); refresh(); }, [agentId, refresh]);

  const onMsg = useCallback((m, ws) => {
    wsRef.current = ws;
    if (m.type === 'snapshot') { setAgent(m.data.agent); setOffers(m.data.offers); m.data.offers.forEach((o) => ws.send(JSON.stringify({ type: 'ack', callId: o.callId }))); return; }
    const d = m.data || {};
    if (m.type === 'call.ringing') { setOffers((o) => [...o.filter((x) => x.callId !== d.callId), d]); ws.send(JSON.stringify({ type: 'ack', callId: d.callId })); setNote(''); }
    if (m.type === 'call.taken') { setOffers((o) => o.filter((x) => x.callId !== d.callId)); setNote('La llamada fue tomada por otro agente.'); }
    if (m.type === 'call.cancelled') { setOffers((o) => o.filter((x) => x.callId !== d.callId)); setNote(`Llamada cancelada (${d.reason}).`); }
    if (m.type === 'call.assigned') { setOffers((o) => { const c = o.find((x) => x.callId === d.callId); setActive(c || { callId: d.callId }); return o.filter((x) => x.callId !== d.callId); }); }
    refresh();
  }, [refresh]);
  const connected = useSocket(agentId ? `/ws/agent?agentId=${agentId}` : null, onMsg);

  const claim = async (callId) => {
    const r = await api(`/api/agents/${agentId}/calls/${callId}/claim`, 'POST');
    if (r.status !== 200) { setOffers((o) => o.filter((x) => x.callId !== callId)); setNote(r.data.result === 'ALREADY_TAKEN' ? 'Llegaste tarde: otro agente la tomó.' : 'La llamada ya no está disponible.'); }
    refresh();
  };
  const reject = async (callId) => { await api(`/api/agents/${agentId}/calls/${callId}/reject`, 'POST'); setOffers((o) => o.filter((x) => x.callId !== callId)); refresh(); };
  const end = async () => { await api(`/api/agents/${agentId}/calls/${active.callId}/end`, 'POST'); setActive(null); refresh(); };
  const setStatus = async (status) => { const r = await api(`/api/agents/${agentId}/status`, 'PUT', { status }); if (r.status >= 400) setNote(r.data?.message || 'No se pudo cambiar'); refresh(); };

  return (
    <>
      <div className="row"><select value={agentId} onChange={(e) => setAgentId(e.target.value)}><option value="">Elegir agente…</option>{agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        {agentId && <><span className={`dot ${connected ? 'on' : ''}`} /> {connected ? 'conectado' : 'sin conexión'}</>}</div>
      {agent && <>
        <h2>Estado: <span className={`pill ${agent.internalStatus}`}>{agent.internalStatus}</span></h2>
        <div className="row"><button className="ok" onClick={() => setStatus('disponible')}>Disponible</button><button className="sec" onClick={() => setStatus('ocupado')}>Pausa (ocupado)</button><button className="sec" onClick={() => setStatus('desconectado')}>Desconectarme</button></div>
        {note && <p className="mut">{note}</p>}
        {offers.map((o) => <div key={o.callId} className="offer"><div className="big">📞 Llamada entrante · {o.product}</div>
          <div className="mut">Campaña {o.campaignId} · desde {o.fromNumber} · {o.expiresAt ? `expira en ${Math.max(0, Math.round((new Date(o.expiresAt) - now) / 1000))} s` : ''}</div>
          <div className="row" style={{ marginTop: 10 }}><button className="ok" onClick={() => claim(o.callId)}>Aceptar</button><button className="sec" onClick={() => reject(o.callId)}>Rechazar</button></div></div>)}
        {active && <div className="offer" style={{ borderColor: 'var(--ok)' }}><div className="big">En llamada</div><div className="mut">{active.fromNumber} · {active.campaignId} / {active.product}</div>
          <div style={{ marginTop: 10 }}><button className="bad" onClick={end}>Finalizar llamada</button></div></div>}
      </>}
    </>
  );
}
