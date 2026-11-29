# ADR-003 — Ciclo de vida de la llamada y del agente

**Estado**: aceptada · **Fecha**: 2026-11-29 · Valores configurables por variables de entorno (`.env.example`).

## Estados de la llamada
| Estado | Significado | Terminal |
|---|---|---|
| `RECEIVED` | Registrada (webhook procesado), aún sin decidir | no |
| `QUEUED` | Elegible pero **sin agente libre ahora**; espera hasta su deadline | no |
| `RINGING` | Sonando simultáneamente a ≥1 agente | no |
| `ASSIGNED` | Un agente ganó el reclamo; esperando conexión de audio del proveedor | no |
| `IN_PROGRESS` | Conectada (evento `bridged` del proveedor) | no |
| `COMPLETED` | Terminó normalmente (cuelga prospecto o agente) | sí |
| `NO_ANSWER` | Ningún agente la tomó antes del deadline (o todos rechazaron/cayeron y venció) | sí |
| `ABANDONED` | El prospecto colgó antes de ser asignada | sí |
| `FAILED` | Error tras asignar (p. ej., agente perdido tras aceptar) | sí |

### Transiciones válidas
```
RECEIVED → RINGING | QUEUED
QUEUED   → RINGING | NO_ANSWER | ABANDONED
RINGING  → ASSIGNED | QUEUED | NO_ANSWER | ABANDONED
ASSIGNED → IN_PROGRESS | COMPLETED | FAILED
IN_PROGRESS → COMPLETED | FAILED
```
Cualquier otra se rechaza. `RINGING → QUEUED` ocurre cuando todos los intentos activos terminan (rechazo, desconexión) y aún queda tiempo.

## Estados del agente
`DISCONNECTED`, `AVAILABLE`, `RINGING` (reservado), `BUSY` (en llamada o pausado manualmente), `WRAP_UP` (cierre tras llamada).
En la API pública y el panel, `RINGING` y `WRAP_UP` se agrupan como "ocupado".
Transiciones: `AVAILABLE→RINGING` (al ser reservado por una llamada), `RINGING→BUSY` (gana), `RINGING→AVAILABLE` (otro ganó / rechazó / expiró / el prospecto colgó), `BUSY→WRAP_UP→AVAILABLE` (fin de llamada), `*→DISCONNECTED` (desconexión confirmada o acción manual). Un agente **solo suena para una llamada a la vez** (reserva atómica; supuesto A5).

## Tiempos (por defecto)
- `QUEUE_MAX_WAIT_MS = 20000`: máximo en cola sin que ningún agente esté disponible → `NO_ANSWER`.
- `RING_TIMEOUT_MS = 30000`: timbre máximo desde el **primer** timbre (alineado con el valor por defecto de `<Dial>` de Twilio, 30 s [F: ver `docs/research/04`]) → `NO_ANSWER`.
- `DISCONNECT_GRACE_MS = 5000`: ventana de gracia para reconexión del WS del agente.
- `POST_ACCEPT_GRACE_MS = 15000`: gracia tras aceptar.
- `WRAP_UP_MS = 3000`: tiempo de cierre; el agente vuelve a `AVAILABLE` al vencer.
- `DEDUP_RETENTION_DAYS = 7`.

## Reglas
1. **Quién gana**: el primer `claim` que consigue el UPDATE condicional (ADR-004). Los demás reciben `ALREADY_TAKEN` y su intento pasa a `LOST`; su agente vuelve a `AVAILABLE`.
2. **Rechazo**: el intento pasa a `REJECTED`; el agente vuelve a `AVAILABLE` y **no se le re-ofrece esa llamada**. La llamada sigue sonando a los demás; si no queda ninguno activo → `QUEUED`.
3. **El prospecto cuelga mientras suena** (evento `hangup` del proveedor): `RINGING|QUEUED → ABANDONED`; todos los intentos → `CANCELLED`; agentes → `AVAILABLE`; los agentes reciben `call.cancelled` con motivo `caller_hangup`. Si cuelga tras la asignación: `ASSIGNED|IN_PROGRESS → COMPLETED`.
4. **Agente se desconecta antes de aceptar** (cierre del WS): tras `DISCONNECT_GRACE_MS` sin reconexión → agente `DISCONNECTED`, su intento `CANCELLED(reason=disconnect)`; la llamada sigue con los demás o vuelve a `QUEUED`. Si reconecta dentro de la gracia, conserva el intento y, al reconectar, el `snapshot` incluye la oferta vigente (no hay replay de eventos).
5. **Agente se desconecta justo después de aceptar**: el `claim` ya quedó confirmado en la base (la verdad); si el agente reconecta dentro de `POST_ACCEPT_GRACE_MS`, recupera la llamada (snapshot). Si no, la llamada pasa a `FAILED(agent_lost_after_accept)` con `needs_callback=true` y el agente a `DISCONNECTED`. **No se reasigna automáticamente** (decisión consciente: reasignar tras confirmar un ganador complica la regla "un solo ganador"; se propone como mejora y se marca para callback).
6. **Sin agentes elegibles/disponibles** (T6): la llamada va a `QUEUED`; el motor reintenta despachar cada vez que un agente queda disponible o cambia su configuración; al vencer `QUEUE_MAX_WAIT_MS` → `NO_ANSWER` con `needs_callback=true`. La **propuesta de callback** (devolver la llamada al prospecto) es futura; el MVP solo la marca.
7. **Agente vuelve a estar disponible** al terminar `WRAP_UP`; también si un reclamo perdido/rechazo/cancelación lo libera.
8. **Cómo termina una llamada**: evento `hangup` del proveedor (prospecto), o `POST /calls/:id/end` (agente), o simulador. Registra `ended_at`, `ended_by`.
9. **Eventos tardíos o repetidos** (reclamo de una llamada ya cerrada): `EXPIRED`/`ALREADY_TAKEN`, nunca error 500.

## Opciones consideradas
- (a) Timbre fijo de 30 s sin cola → descartada: pierde llamadas que llegan cuando todos están ocupados un instante.
- (b) Cola ilimitada → descartada: el prospecto no espera indefinidamente.
- (c) Reasignación automática tras aceptar+caída → pospuesta (ver regla 5).

## Qué se decidió NO hacer
Callback real, IVR, música de espera, prioridades entre campañas, reasignación tras caída.
