export async function api(path, method = 'GET', body) {
  const r = await fetch(path, { method, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  const data = text ? JSON.parse(text) : null;
  if (!r.ok && r.status !== 409 && r.status !== 410) throw Object.assign(new Error(data?.message || data?.error || r.statusText), { data });
  return { status: r.status, data };
}

export function wsUrl(path) {
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${path}`;
}

import { useEffect, useRef, useState } from 'react';

/** WebSocket con reconexión automática y backoff. Devuelve estado de conexión. */
export function useSocket(path, onMessage) {
  const [connected, setConnected] = useState(false);
  const handler = useRef(onMessage);
  handler.current = onMessage;
  useEffect(() => {
    if (!path) return undefined;
    let ws, closed = false, retry = 0, timer;
    const open = () => {
      ws = new WebSocket(wsUrl(path));
      ws.onopen = () => { retry = 0; setConnected(true); };
      ws.onmessage = (e) => { try { handler.current(JSON.parse(e.data), ws); } catch { /* ignorar */ } };
      ws.onclose = () => { setConnected(false); if (!closed) { timer = setTimeout(open, Math.min(5000, 300 * 2 ** retry++)); } };
    };
    open();
    return () => { closed = true; clearTimeout(timer); ws && ws.close(); };
  }, [path]);
  return connected;
}
