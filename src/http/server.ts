import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { ZodError, z } from 'zod';
import type { AppConfig } from '../config.js';
import { DomainError, PRODUCTS } from '../domain/types.js';
import type { Engine } from '../engine/engine.js';
import { normalizeSimWebhook, simWebhookSchema } from '../providers/simulator/simulator.js';

const agentBody = z.object({
  name: z.string().trim().min(1).max(80),
  campaigns: z.array(z.string().min(1).max(60)).max(50).default([]),
  products: z.array(z.string()).max(20).default([]),
});
const agentPatch = agentBody.partial();
const statusBody = z.object({ status: z.enum(['disponible', 'ocupado', 'desconectado']) });
const campaignBody = z.object({ id: z.string().regex(/^[a-z0-9_-]{1,60}$/i), name: z.string().trim().min(1).max(100) });
const simCallBody = z.object({
  campaign: z.string().min(1).max(60),
  product: z.enum(PRODUCTS),
  from: z.string().min(3).max(40).default('+15555550100'),
});
const ids = z.object({ id: z.string().uuid(), callId: z.string().uuid().optional() });

const statusMap = { disponible: 'AVAILABLE', ocupado: 'BUSY', desconectado: 'DISCONNECTED' } as const;

export async function buildServer(engine: Engine, cfg: AppConfig): Promise<FastifyInstance> {
  const app = Fastify({ logger: false, bodyLimit: 100_000 });

  // Acepta POST sin cuerpo aunque el cliente envíe content-type JSON (claim/reject/end no llevan cuerpo)
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => {
    if (!body) return done(null, {});
    try { done(null, JSON.parse(body as string)); } catch (e: any) { e.statusCode = 400; done(e, undefined); }
  });

  app.setErrorHandler((err: any, _req, reply) => {
    if (err instanceof DomainError) return reply.status(err.httpStatus).send({ error: err.code, message: err.message });
    if (err instanceof ZodError) return reply.status(400).send({ error: 'VALIDATION', issues: err.issues });
    if (err?.validation || err?.statusCode === 400) return reply.status(400).send({ error: 'BAD_REQUEST', message: err.message });
    console.error('[http]', err);
    return reply.status(500).send({ error: 'INTERNAL', message: 'Error interno' });
  });

  app.get('/health', async () => ({ ok: true }));

  // ---- campañas y agentes (req. A)
  app.get('/api/campaigns', async () => engine.listCampaigns());
  app.post('/api/campaigns', async (req, reply) => reply.status(201).send(await engine.createCampaign(campaignBody.parse(req.body))));
  app.get('/api/products', async () => PRODUCTS);

  app.get('/api/agents', async () => engine.listAgents());
  app.post('/api/agents', async (req, reply) => reply.status(201).send(await engine.createAgent(agentBody.parse(req.body))));
  app.get('/api/agents/:id', async (req) => engine.getAgent(ids.parse(req.params).id));
  app.patch('/api/agents/:id', async (req) => engine.updateAgent(ids.parse(req.params).id, agentPatch.parse(req.body)));
  app.delete('/api/agents/:id', async (req, reply) => { await engine.deleteAgent(ids.parse(req.params).id); return reply.status(204).send(); });
  app.put('/api/agents/:id/status', async (req) =>
    engine.setAgentStatus(ids.parse(req.params).id, statusMap[statusBody.parse(req.body).status]));

  // ---- acciones del agente sobre una llamada (req. C, D)
  app.post('/api/agents/:id/calls/:callId/claim', async (req, reply) => {
    const { id, callId } = ids.parse(req.params);
    const r = await engine.claim(callId!, id);
    if (r.result === 'WON') return r;
    const code = r.result === 'ALREADY_TAKEN' ? 409 : r.result === 'EXPIRED' ? 410 : r.result === 'NOT_FOUND' ? 404 : 409;
    return reply.status(code).send(r);
  });
  app.post('/api/agents/:id/calls/:callId/reject', async (req) => {
    const { id, callId } = ids.parse(req.params);
    return engine.reject(callId!, id);
  });
  app.post('/api/agents/:id/calls/:callId/end', async (req) => {
    const { id, callId } = ids.parse(req.params);
    return engine.endCall(callId!, 'agent', id);
  });

  // ---- llamadas, métricas, panel (req. B, E)
  app.get('/api/calls', async (req) => engine.listCalls(Number((req.query as any)?.limit) || 100));
  app.get('/api/calls/:id', async (req) => engine.getCallDetail(ids.parse(req.params).id));
  app.get('/api/metrics', async () => engine.getMetrics());

  // ---- webhook del proveedor (simulado). Duplicados -> 200 {duplicate:true} (ADR-007)
  app.post('/webhooks/simulator', async (req) => {
    const body = simWebhookSchema.parse(req.body);
    return engine.ingestProviderEvent(normalizeSimWebhook(body));
  });

  // ---- utilidad de demo: simula una llamada entrante
  app.post('/api/simulate/call', async (req, reply) => {
    const b = simCallBody.parse(req.body);
    const callId = `sim_${randomUUID()}`;
    const r = await engine.ingestProviderEvent(normalizeSimWebhook({
      eventId: `evt_${randomUUID()}`, type: 'incoming', callId, from: b.from, campaign: b.campaign, product: b.product,
    }));
    return reply.status(202).send({ ...r, providerCallId: callId });
  });
  app.post('/api/simulate/hangup/:callId', async (req) => {
    const { callId } = z.object({ callId: z.string().min(1).max(120) }).parse(req.params);
    return engine.ingestProviderEvent(normalizeSimWebhook({ eventId: `evt_${randomUUID()}`, type: 'hangup', callId }));
  });

  // ---- frontend compilado (si existe)
  const dist = resolve(cfg.WEB_DIST);
  if (existsSync(dist)) await app.register(fastifyStatic, { root: dist });
  else app.get('/', async (_r, reply) => reply.type('text/plain').send('API activa. Compile el panel con: npm run build:web'));

  return app;
}
