# ADR-006 — Comunicación en tiempo real

**Estado**: aceptada · **Fecha**: 2026-11-29. Comparativa: `docs/research/02-tiempo-real.md`.

## Decisión
- **WebSocket (`ws`)** servidor→cliente para eventos; **HTTP** para comandos con resultado explícito (claim, reject, end).
- Dos tipos de cliente: `agent` (`/ws?agentId=`) recibe solo lo suyo, y `monitor` (`/ws?role=monitor`) recibe todo.
- Mensaje: `{ seq, type, ts, data }`. `seq` = id de `call_events` (monotónico).
- **Heartbeat**: ping del servidor cada `WS_PING_INTERVAL_MS` (10 s); sin pong en 2 intervalos → conexión caída.
- **Recuperación**: el cliente envía `{type:'resume', lastSeq}`; el servidor responde con los eventos posteriores desde la base y un `snapshot`.
- **Ack**: el cliente confirma recepción de `call.ringing` con `{type:'ack', callId}` (marca `acked_at`, insumo de latencias).
- **Contrapresión**: el monitor recibe métricas agregadas con `throttle` (≤ 4/s) para no inundarse con 500 llamadas.

## Alternativas
Socket.IO (reconexión automática, pero at-most-once sin trabajo adicional y requiere adaptador + sticky al escalar), SSE (suficiente para solo-lectura pero el agente necesita canal de vuelta). Ver `02`.

## Qué se decidió NO hacer
QoS por mensaje, broker externo, cifrado propio (se usa `wss://` en producción tras un proxy TLS).
