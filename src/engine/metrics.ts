import type { Pool } from 'pg';

/** Indicadores del panel (req. E) + métricas propias (ADR-008). Todo se calcula en SQL. */
export async function computeMetrics(pool: Pool, nowMs: number) {
  const q = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows;

  const [callCounts] = await q(`
    SELECT count(*)::int AS incoming,
      count(*) FILTER (WHERE status IN ('RECEIVED','QUEUED','RINGING'))::int AS in_distribution,
      count(*) FILTER (WHERE status = 'QUEUED')::int AS queued,
      count(*) FILTER (WHERE status = 'RINGING')::int AS ringing,
      count(*) FILTER (WHERE winner_agent_id IS NOT NULL)::int AS assigned,
      count(*) FILTER (WHERE status IN ('ASSIGNED','IN_PROGRESS'))::int AS active,
      count(*) FILTER (WHERE status = 'COMPLETED')::int AS completed,
      count(*) FILTER (WHERE status = 'NO_ANSWER')::int AS no_answer,
      count(*) FILTER (WHERE status = 'ABANDONED')::int AS abandoned,
      count(*) FILTER (WHERE status = 'FAILED')::int AS failed,
      count(*) FILTER (WHERE needs_callback)::int AS needs_callback
    FROM calls`);

  const [agentCounts] = await q(`
    SELECT count(*)::int AS total,
      count(*) FILTER (WHERE status='AVAILABLE')::int AS available,
      count(*) FILTER (WHERE status IN ('RINGING','BUSY','WRAP_UP'))::int AS busy,
      count(*) FILTER (WHERE status='RINGING')::int AS ringing,
      count(*) FILTER (WHERE status='WRAP_UP')::int AS wrap_up,
      count(*) FILTER (WHERE status='DISCONNECTED')::int AS disconnected
    FROM agents`);

  const pct = (col: string) => `
    count(${col})::int AS n,
    avg(${col})::float8 AS avg,
    (percentile_cont(0.5)  WITHIN GROUP (ORDER BY ${col}))::float8 AS p50,
    (percentile_cont(0.95) WITHIN GROUP (ORDER BY ${col}))::float8 AS p95,
    (percentile_cont(0.99) WITHIN GROUP (ORDER BY ${col}))::float8 AS p99`;

  const [assign] = await q(`SELECT ${pct('ms')} FROM (SELECT EXTRACT(EPOCH FROM (assigned_at - received_at))*1000 AS ms FROM calls WHERE assigned_at IS NOT NULL) t`);
  const [connect] = await q(`SELECT ${pct('ms')} FROM (SELECT EXTRACT(EPOCH FROM (bridged_at - assigned_at))*1000 AS ms FROM calls WHERE bridged_at IS NOT NULL) t`);
  const [notify] = await q(`SELECT ${pct('ms')} FROM (SELECT EXTRACT(EPOCH FROM (a.notified_at - c.received_at))*1000 AS ms FROM dispatch_attempts a JOIN calls c ON c.id=a.call_id WHERE a.notified_at IS NOT NULL) t`);
  const [ackLat] = await q(`SELECT ${pct('ms')} FROM (SELECT EXTRACT(EPOCH FROM (acked_at - notified_at))*1000 AS ms FROM dispatch_attempts WHERE acked_at IS NOT NULL) t`);

  const [claims] = await q(`
    SELECT count(*) FILTER (WHERE state='WON')::int AS won,
           count(*) FILTER (WHERE state='LOST')::int AS lost,
           count(*) FILTER (WHERE state='REJECTED')::int AS rejected
    FROM dispatch_attempts`);
  const [queue] = await q(`
    SELECT count(*)::int AS depth,
           COALESCE(EXTRACT(EPOCH FROM ($1::timestamptz - min(received_at)))*1000, 0)::float8 AS oldest_age_ms
    FROM calls WHERE status='QUEUED'`, [new Date(nowMs)]);
  const [ev] = await q(`
    SELECT count(*) FILTER (WHERE type='webhook.duplicate')::int AS duplicates,
           count(*) FILTER (WHERE type='agent.disconnected')::int AS disconnects
    FROM call_events WHERE type IN ('webhook.duplicate','agent.disconnected')`);

  const lostRate = claims.won + claims.lost > 0 ? claims.lost / (claims.won + claims.lost) : 0;
  const noAnswerRate = callCounts.incoming ? (callCounts.no_answer + callCounts.abandoned) / callCounts.incoming : 0;

  return {
    generatedAt: new Date(nowMs).toISOString(),
    calls: {
      incoming: callCounts.incoming, inDistribution: callCounts.in_distribution, queued: callCounts.queued,
      ringing: callCounts.ringing, assigned: callCounts.assigned, active: callCounts.active,
      completed: callCounts.completed, noAnswer: callCounts.no_answer, abandoned: callCounts.abandoned,
      failed: callCounts.failed, needsCallback: callCounts.needs_callback,
    },
    agents: {
      total: agentCounts.total, available: agentCounts.available, busy: agentCounts.busy,
      ringing: agentCounts.ringing, wrapUp: agentCounts.wrap_up, disconnected: agentCounts.disconnected,
    },
    assignmentMs: assign,
    providerConnectMs: connect,
    dispatchLatencyMs: notify,
    notifyToAckMs: ackLat,
    claims: { won: claims.won, lost: claims.lost, rejected: claims.rejected, lostRate },
    queue: { depth: queue.depth, oldestAgeMs: queue.oldest_age_ms },
    health: { duplicateWebhooksDiscarded: ev.duplicates, agentDisconnects: ev.disconnects, noAnswerOrAbandonedRate: noAnswerRate },
  };
}
