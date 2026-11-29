import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type { Engine } from '../engine/engine.js';
import type { BusMessage, EventBus } from './bus.js';

type AgentSock = WebSocket & { alive?: boolean; agentId?: string };

/**
 * Gateway WebSocket (ADR-006): servidor -> cliente por WS; acciones del cliente por HTTP (claim/reject/end).
 * - /ws/agent?agentId=...  : ofertas de llamada en tiempo real, snapshot al conectar, ack de notificación.
 * - /ws/monitor            : panel; recibe deltas agrupados cada `flushMs`.
 */
export class Gateway {
  private wss = new WebSocketServer({ noServer: true });
  private agents = new Map<string, Set<AgentSock>>();
  private monitors = new Set<AgentSock>();
  private dirtyCalls = new Set<string>();
  private dirtyAgents = new Set<string>();
  private flushTimer: NodeJS.Timeout | null = null;
  private pingTimer: NodeJS.Timeout | null = null;
  private unsub: (() => void) | null = null;

  constructor(
    private engine: Engine,
    private bus: EventBus,
    private opts: { pingIntervalMs: number; flushMs: number; now: () => number },
  ) {}

  attach(server: HttpServer) {
    server.on('upgrade', (req, socket, head) => {
      const url = new URL(req.url ?? '/', 'http://localhost');
      if (url.pathname !== '/ws/agent' && url.pathname !== '/ws/monitor') { socket.destroy(); return; }
      this.wss.handleUpgrade(req, socket, head, (ws) => {
        const s = ws as AgentSock;
        s.alive = true;
        s.on('pong', () => { s.alive = true; });
        if (url.pathname === '/ws/agent') void this.onAgent(s, url.searchParams.get('agentId') ?? '');
        else this.onMonitor(s);
      });
    });
    this.unsub = this.bus.subscribe((m) => this.onBus(m));
    this.pingTimer = setInterval(() => this.heartbeat(), this.opts.pingIntervalMs);
    this.pingTimer.unref();
  }

  private send(ws: WebSocket, msg: unknown) {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  }

  private heartbeat() {
    const all = [...this.monitors, ...[...this.agents.values()].flatMap((s) => [...s])];
    for (const s of all) {
      if (!s.alive) { s.terminate(); continue; }
      s.alive = false;
      try { s.ping(); } catch { /* socket ya cerrado */ }
    }
  }

  private async onAgent(ws: AgentSock, agentId: string) {
    const uuid = /^[0-9a-f-]{36}$/i.test(agentId);
    const agent = uuid ? await this.engine.getAgents([agentId]).then((r) => r[0]).catch(() => undefined) : undefined;
    if (!agent) { this.send(ws, { type: 'error', code: 'AGENT_NOT_FOUND' }); ws.close(4404, 'agent not found'); return; }
    ws.agentId = agentId;
    const set = this.agents.get(agentId) ?? new Set();
    set.add(ws);
    this.agents.set(agentId, set);
    await this.engine.agentSocketRestored(agentId);

    ws.on('message', (raw) => {
      try {
        const m = JSON.parse(String(raw));
        if (m?.type === 'ack' && typeof m.callId === 'string') void this.engine.markAcked(m.callId, agentId, this.opts.now());
      } catch { /* mensaje inválido: se ignora */ }
    });
    ws.on('close', () => {
      set.delete(ws);
      if (set.size === 0) {
        this.agents.delete(agentId);
        void this.engine.agentSocketLost(agentId).catch((e) => console.error('[ws] socketLost:', e));
      }
    });
    // Snapshot: estado actual + ofertas vigentes (reconexión: no hay replay, se parte del estado real)
    const [fresh] = await this.engine.getAgents([agentId]);
    this.send(ws, { type: 'snapshot', ts: this.opts.now(), data: { agent: fresh, offers: await this.engine.getAgentOffers(agentId) } });
  }

  private onMonitor(ws: AgentSock) {
    this.monitors.add(ws);
    ws.on('close', () => this.monitors.delete(ws));
    void this.snapshotTo(ws);
  }

  private async snapshotTo(ws: WebSocket) {
    const [calls, agents, metrics] = await Promise.all([this.engine.listCalls(100), this.engine.listAgents(), this.engine.getMetrics()]);
    this.send(ws, { type: 'snapshot', ts: this.opts.now(), calls, agents, metrics });
  }

  private onBus(m: BusMessage) {
    if (m.t === 'to_agents') {
      for (const id of m.agentIds) {
        for (const ws of this.agents.get(id) ?? []) this.send(ws, { type: m.type, seq: m.seq, ts: m.ts, data: m.data });
      }
      return;
    }
    for (const id of m.callIds ?? []) this.dirtyCalls.add(id);
    for (const id of m.agentIds ?? []) this.dirtyAgents.add(id);
    if (!this.flushTimer && this.monitors.size) {
      this.flushTimer = setTimeout(() => { this.flushTimer = null; void this.flushMonitors(); }, this.opts.flushMs);
    }
  }

  private async flushMonitors() {
    const callIds = [...this.dirtyCalls]; const agentIds = [...this.dirtyAgents];
    this.dirtyCalls.clear(); this.dirtyAgents.clear();
    if (!this.monitors.size) return;
    try {
      const [calls, agents, metrics] = await Promise.all([this.engine.getCalls(callIds), this.engine.getAgents(agentIds), this.engine.getMetrics()]);
      for (const ws of this.monitors) this.send(ws, { type: 'update', ts: this.opts.now(), calls, agents, metrics });
    } catch (e) { console.error('[ws] flush falló:', e); }
  }

  connectedAgentIds(): string[] { return [...this.agents.keys()]; }

  async close() {
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.unsub?.();
    for (const ws of this.wss.clients) ws.terminate();
    await new Promise<void>((r) => this.wss.close(() => r()));
  }
}
