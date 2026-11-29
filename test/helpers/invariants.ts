import type { Pool } from 'pg';

/** Invariantes que deben cumplirse SIEMPRE en la base, pase lo que pase. */
export async function checkInvariants(pool: Pool): Promise<Array<{ regla: string; filas: unknown[] }>> {
  const bad: Array<{ regla: string; filas: unknown[] }> = [];
  const expect = (rows: unknown[], regla: string) => { if (rows.length) bad.push({ regla, filas: rows }); };
  const dupWinners = await pool.query(`SELECT call_id, count(*) FROM dispatch_attempts WHERE state='WON' GROUP BY call_id HAVING count(*) > 1`);
  expect(dupWinners.rows, 'llamadas con más de un ganador');

  const mismatch = await pool.query(`
    SELECT c.id FROM calls c
    WHERE (c.winner_agent_id IS NOT NULL) <> EXISTS (SELECT 1 FROM dispatch_attempts a WHERE a.call_id=c.id AND a.state='WON')
       OR (c.winner_agent_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dispatch_attempts a WHERE a.call_id=c.id AND a.state='WON' AND a.agent_id=c.winner_agent_id))`);
  expect(mismatch.rows, 'winner_agent_id inconsistente con el intento WON');

  const ringingOnTerminal = await pool.query(`
    SELECT a.call_id FROM dispatch_attempts a JOIN calls c ON c.id=a.call_id
    WHERE a.state='RINGING' AND c.status NOT IN ('RINGING')`);
  expect(ringingOnTerminal.rows, 'intentos sonando en llamadas que ya no suenan');

  const twoActive = await pool.query(`
    SELECT winner_agent_id FROM calls WHERE status IN ('ASSIGNED','IN_PROGRESS') GROUP BY winner_agent_id HAVING count(*) > 1`);
  expect(twoActive.rows, 'agente con más de una llamada activa');

  const ringingTwo = await pool.query(`
    SELECT a.agent_id FROM dispatch_attempts a JOIN calls c ON c.id=a.call_id
    WHERE a.state='RINGING' AND c.status='RINGING' GROUP BY a.agent_id HAVING count(*) > 1`);
  expect(ringingTwo.rows, 'agente sonando en más de una llamada');

  const badAgent = await pool.query(`
    SELECT id FROM agents WHERE (status IN ('RINGING','BUSY')) <> (current_call_id IS NOT NULL)`);
  expect(badAgent.rows, 'agente con estado/current_call_id inconsistentes');
  return bad;
}

export async function assertInvariants(pool: Pool) {
  const bad = await checkInvariants(pool);
  if (bad.length) throw new Error('Invariantes violados: ' + JSON.stringify(bad));
}
