import React, { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

const PRODUCTS = ['AUTO', 'HEALTH', 'LIFE', 'MEDICARE', 'HOME'];
const toggle = (arr, v) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

export default function AgentsAdmin() {
  const [agents, setAgents] = useState([]);
  const [campaigns, setCampaigns] = useState([]);
  const [edit, setEdit] = useState({ id: null, name: '', campaigns: [], products: [] });
  const [camp, setCamp] = useState({ id: '', name: '' });
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setAgents((await api('/api/agents')).data); setCampaigns((await api('/api/campaigns')).data);
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 3000); return () => clearInterval(t); }, [load]);

  const run = async (fn) => { setErr(''); try { await fn(); await load(); } catch (e) { setErr(e.message); } };
  const save = () => run(async () => {
    const body = { name: edit.name, campaigns: edit.campaigns, products: edit.products };
    if (edit.id) await api(`/api/agents/${edit.id}`, 'PATCH', body); else await api('/api/agents', 'POST', body);
    setEdit({ id: null, name: '', campaigns: [], products: [] });
  });
  const setStatus = (id, status) => run(async () => { const r = await api(`/api/agents/${id}/status`, 'PUT', { status }); if (r.status >= 400) throw new Error(r.data?.message); });

  return (
    <>
      {err && <div className="card" style={{ borderColor: 'var(--bad)' }}>{err}</div>}
      <h2>{edit.id ? 'Editar agente' : 'Nuevo agente'}</h2>
      <div className="card">
        <div className="row"><input placeholder="Nombre" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
          <button onClick={save} disabled={!edit.name.trim()}>{edit.id ? 'Guardar cambios' : 'Crear agente'}</button>
          {edit.id && <button className="sec" onClick={() => setEdit({ id: null, name: '', campaigns: [], products: [] })}>Cancelar</button>}</div>
        <p className="mut">Campañas</p><div className="row">{campaigns.map((c) => <label key={c.id}><input type="checkbox" checked={edit.campaigns.includes(c.id)} onChange={() => setEdit({ ...edit, campaigns: toggle(edit.campaigns, c.id) })} /> {c.name}</label>)}</div>
        <p className="mut">Productos / verticales</p><div className="row">{PRODUCTS.map((p) => <label key={p}><input type="checkbox" checked={edit.products.includes(p)} onChange={() => setEdit({ ...edit, products: toggle(edit.products, p) })} /> {p}</label>)}</div>
      </div>
      <h2>Agentes</h2>
      <div className="card"><table><thead><tr><th>Nombre</th><th>Estado</th><th>Campañas</th><th>Productos</th><th /></tr></thead><tbody>
        {agents.map((a) => <tr key={a.id}><td>{a.name}</td><td><span className={`pill ${a.status}`}>{a.status}</span></td><td>{a.campaigns.join(', ')}</td><td>{a.products.join(', ')}</td>
          <td className="row">
            <button className="sec" onClick={() => setStatus(a.id, 'disponible')}>Disponible</button><button className="sec" onClick={() => setStatus(a.id, 'ocupado')}>Ocupado</button>
            <button className="sec" onClick={() => setStatus(a.id, 'desconectado')}>Desconectar</button>
            <button className="sec" onClick={() => setEdit({ id: a.id, name: a.name, campaigns: a.campaigns, products: a.products })}>Editar</button>
            <button className="bad" onClick={() => run(() => api(`/api/agents/${a.id}`, 'DELETE'))}>Borrar</button></td></tr>)}
      </tbody></table></div>
      <h2>Campañas</h2>
      <div className="card"><div className="row"><input placeholder="id (ej. auto-us)" value={camp.id} onChange={(e) => setCamp({ ...camp, id: e.target.value })} />
        <input placeholder="Nombre" value={camp.name} onChange={(e) => setCamp({ ...camp, name: e.target.value })} />
        <button disabled={!camp.id || !camp.name} onClick={() => run(async () => { await api('/api/campaigns', 'POST', camp); setCamp({ id: '', name: '' }); })}>Crear campaña</button></div>
        <p className="mut">{campaigns.map((c) => `${c.id} (${c.name})`).join(' · ')}</p></div>
    </>
  );
}
