import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Dashboard from './Dashboard.jsx';
import AgentsAdmin from './AgentsAdmin.jsx';
import AgentView from './AgentView.jsx';
import './styles.css';

function App() {
  const [route, setRoute] = useState(location.hash || '#/');
  useEffect(() => { const f = () => setRoute(location.hash || '#/'); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const tabs = [['#/', 'Panel en vivo'], ['#/agents', 'Agentes y campañas'], ['#/agent', 'Vista de agente']];
  return (
    <>
      <header><h1>Ecomfy · Router de llamadas</h1>
        <nav>{tabs.map(([h, t]) => <a key={h} href={h} className={route === h ? 'on' : ''}>{t}</a>)}</nav></header>
      <main>{route === '#/agents' ? <AgentsAdmin /> : route === '#/agent' ? <AgentView /> : <Dashboard />}</main>
    </>
  );
}
createRoot(document.getElementById('root')).render(<App />);
