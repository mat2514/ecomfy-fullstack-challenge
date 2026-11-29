# ADR-004 — Asignación única y cancelación de intentos

**Estado**: aceptada · **Fecha**: 2026-11-29. Detalle comparativo en `docs/research/01-asignacion-unica.md`.

## Decisión
1. **Reserva de agentes (despacho)** en una transacción: calcular elegibles y reservar con un único UPDATE condicional:
   ```sql
   UPDATE agents SET status='RINGING', current_call_id=$call, status_changed_at=$now
   WHERE id = ANY($eligible) AND status='AVAILABLE'
   RETURNING id;
   ```
   Solo los agentes devueltos reciben notificación. Evita que un agente suene para dos llamadas.
2. **Reclamo (claim)** en una transacción, con el UPDATE condicional sobre la fila de la llamada:
   ```sql
   UPDATE calls SET status='ASSIGNED', winner_agent_id=$agent, assigned_at=$now   -- $now = Clock inyectado
   WHERE id=$call AND status='RINGING'
   RETURNING *;
   ```
   - 1 fila → ganó: `dispatch_attempts` del ganador → `WON`; los demás → `LOST` (en el mismo UPDATE múltiple); agentes perdedores → `AVAILABLE`; ganador → `BUSY`; eventos registrados; **commit**; después se difunde.
   - 0 filas → se consulta el estado: `ALREADY_TAKEN` (ya ASSIGNED+), `EXPIRED` (NO_ANSWER/ABANDONED) o `NOT_OFFERED`.
3. **Validación adicional en el mismo UPDATE**: que exista un intento `RINGING` del agente para esa llamada (`AND EXISTS (SELECT 1 FROM dispatch_attempts ...)`), así un agente no ofrecido no puede ganar.
4. **Red de seguridad en el esquema**: `CREATE UNIQUE INDEX one_winner ON dispatch_attempts(call_id) WHERE state='WON'` y `UNIQUE(call_id, agent_id)`.
5. **Orden de bloqueo**: `calls` → `dispatch_attempts` → `agents` (evita interbloqueos).
6. Difusión **después del commit** (outbox ligero: los eventos están en `call_events`; si la difusión falla, el cliente recupera el estado con el snapshot al reconectar).

## Por qué es correcto bajo concurrencia
En READ COMMITTED, si dos UPDATE compiten por la misma fila, el segundo espera al primero y **re-evalúa el WHERE** contra la versión confirmada; al ya no ser `RINGING`, no actualiza nada [F: documentación de PostgreSQL citada en `01`]. Como el cambio de estado y el ganador están en una sola sentencia, no hay ventana "comprobar-luego-actuar".

## Alternativas descartadas
Redis NX/Lua, SELECT FOR UPDATE SKIP LOCKED, versionado optimista, actores en memoria → ver `01`.

## Riesgos
- Si el UPDATE de agentes falla tras ganar la llamada: toda la transacción hace rollback (no queda un ganador a medias).
- La mayor carga de contención es en `agents` durante el despacho masivo; se mide en `T2`.
