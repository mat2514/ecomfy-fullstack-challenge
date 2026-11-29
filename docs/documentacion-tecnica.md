# Documentación técnica — Reto 2

Complementa el [README](../README.md) (cómo ejecutar) y los [ADR](decisiones) (por qué). Aquí se concentran las respuestas técnicas que pide el enunciado: concurrencia, desconexión, latencia, idempotencia y "sin agentes".

## 1. Arquitectura en una página
Un solo proceso Node: **API HTTP (Fastify)** + **gateway WebSocket (`ws`)** + **motor de distribución** + **sweeper**, sobre **PostgreSQL** como única fuente de verdad. El proveedor de telefonía queda detrás del puerto `TelephonyProvider` (hoy `SimulatorProvider`). Diagrama: [`arquitectura.svg`](arquitectura.svg); detalle y contratos: [`arquitectura.md`](arquitectura.md).

Capas del motor (`src/engine/`): `base` (transacciones con efectos posteriores al commit) → `agents` (CRUD y estados) → `dispatch` (ingreso, elegibles, reserva, ring-all) → `claims` (reclamo, rechazo, fin, fallo) → `engine` (sweeper, recuperación, lecturas). Regla: **ningún efecto externo (WebSocket, proveedor) se ejecuta antes del commit**; se acumulan en una `Unit` y se vacían después.

## 2. Asignación única y concurrencia (T1, T2)
- **Mecanismo:** `UPDATE calls SET status='ASSIGNED', winner_agent_id=… WHERE id=… AND status='RINGING' AND EXISTS(intento RINGING del agente)`. En READ COMMITTED, si dos transacciones compiten, la segunda espera al bloqueo de fila y **reevalúa el WHERE**: ya no es `RINGING`, devuelve 0 filas y recibe `ALREADY_TAKEN`. Los demás intentos pasan a `LOST` y sus agentes se liberan en la **misma transacción**, así que no hay estado intermedio visible.
- **Red de seguridad:** índice único parcial `one_winner_per_call` (`UNIQUE(call_id) WHERE state='WON'`) y `UNIQUE(call_id, agent_id)`. La prueba lo comprueba intentando saltarse el motor.
- **Un agente, una llamada:** el despacho reserva agentes con `UPDATE agents … WHERE status='AVAILABLE'` (con `FOR UPDATE SKIP LOCKED` en la selección). Orden de bloqueo fijo `calls → dispatch_attempts → agents`; los 40P01/40001 se reintentan.
- **Qué se demuestra:** escenario 1 (15 agentes a la vez × 100 iteraciones, siempre 1 ganador), índice único, reclamo vs rechazo vs colgado, invariantes tras cada prueba. Ver [README](../README.md#pruebas-un-solo-comando).
- **500 llamadas concurrentes (T2):** comando `npm run loadtest` (y `test/load.test.ts`). Resultado real, máquina y percentiles en [`resultados/carga-500.md`](resultados/carga-500.md): 500/500 `COMPLETED`, 500 ganadores, 0 duplicados, ≈ 2 s en total. **Lectura honesta:** la asignación p50 ≈ 1 s porque con *ring-all* cada llamada reserva a todos los agentes libres y el despacho se serializa; no es latencia de red (todo corre en una máquina).
- **Cómo escalaría:** (1) varias instancias de la API comparten PostgreSQL: la garantía de asignación ya no depende del proceso; (2) el bus pasa de en-proceso a Redis pub/sub o LISTEN/NOTIFY (la interfaz `EventBus` existe); (3) el sweeper es idempotente y usa `SKIP LOCKED`, así que puede correr en todas las instancias; (4) el WebSocket se reparte con afinidad por agente; (5) si el despacho serializado limita, ofrecer a un subconjunto (por ejemplo los N agentes más libres) o por oleadas, cambiando el "suena a todos" por "suena a un lote" (decisión de producto). **No implementado.**

## 3. Desconexión de agentes (T3)
- **Antes de aceptar:** al cerrarse su WebSocket el agente queda con `socket_lost_at`. Pasados `DISCONNECT_GRACE_MS` (5 s) sin reconectar, el sweeper lo marca `DISCONNECTED` y cancela su intento (`attempt.cancelled`, razón `disconnect`); la llamada sigue sonando a los demás, y si era el único vuelve a `QUEUED` (no se pierde). Si reconecta dentro de la gracia, el `snapshot` le devuelve la oferta vigente. Heartbeat ping/pong detecta sockets muertos que el sistema operativo no notifica.
- **Justo después de aceptar:** el agente ya es el ganador (`ASSIGNED`/`IN_PROGRESS`). Si pierde el socket más de `POST_ACCEPT_GRACE_MS` (15 s), la llamada pasa a `FAILED` con `needs_callback=true` y el agente a `DISCONNECTED`. **No hay reasignación automática** (el prospecto ya habló o está en el puente; reasignar sin su consentimiento es una decisión de producto). Queda como mejora documentada.
- Pruebas: `test/lifecycle.test.ts`, bloque "Escenario 3".

## 4. Latencia: dónde y cómo medir (T4)
Cada llamada deja eventos en `call_events` y marcas en `calls` y `dispatch_attempts`. Puntos de medición (definición en [ADR-008](decisiones/ADR-008-metricas-y-marcas-de-tiempo.md), con sus desviaciones reales):

| Marca | Campo | Métrica derivada |
|---|---|---|
| t0 el proveedor la origina | `calls.provider_occurred_at` | latencia del webhook = t1 − t0 (depende de relojes distintos: orientativa) |
| t1 recibida | `calls.received_at` | — |
| t3/t4 elegibles calculados / notificación decidida | evento `call.dispatched`, `dispatch_attempts.notified_at` | `dispatch_latency_ms = notified_at − received_at` |
| t5 el cliente del agente confirma | `dispatch_attempts.acked_at` | `notify_to_ack_ms` |
| t6 intento de reclamo | `dispatch_attempts.claim_attempted_at` | tiempo de reacción del agente |
| t7 asignada | `calls.assigned_at` | **`assignment_ms = assigned_at − received_at`** |
| t8 difusión de la asignación | evento `call.assigned_broadcast` | — |
| t9 puente | `calls.bridged_at` | `provider_connect_ms = bridged_at − assigned_at` |
| t10 fin | `calls.ended_at` | duración |

**Cómo optimizar con esto:** mirar los percentiles (p95/p99) por tramo y atacar el mayor. En el motor actual los candidatos son: reducir el número de agentes que suenan por llamada (el costo crece con ellos), agrupar escrituras de eventos, y mover la difusión fuera del camino crítico (ya se hace tras el commit). Prueba: `test/latency.test.ts`.

## 5. Webhooks duplicados (T5)
Primera barrera: `webhook_events(provider, provider_event_id)` con `INSERT … ON CONFLICT DO NOTHING` **en la misma transacción** que el efecto; si ya existía, se responde **200** `{duplicate:true}` y se registra `webhook.duplicate` (los reintentos del proveedor reciben éxito para que dejen de reintentar). Segunda barrera: `UNIQUE(provider, provider_call_id)` en `calls`, para cuando el proveedor reenvía la misma llamada con otro ID de evento. Un `bridged` tardío o un `hangup` sobre un estado que ya no lo admite se ignoran sin error. Pruebas: `test/webhooks.test.ts` (20 entregas simultáneas → 1 llamada).

## 6. Ningún agente disponible (T6)
La llamada pasa a `QUEUED` con motivo (`no_eligible_agents` o `agents_busy`). Cada vez que un agente queda disponible (pasa a disponible, termina wrap-up, rechaza, se cancela un intento) se reintenta despachar la cola en orden FIFO. Si pasan `QUEUE_MAX_WAIT_MS` (20 s) sin que nadie la reciba, termina `NO_ANSWER` con `end_reason=no_agents_available` y `needs_callback=true`. Si sonó y nadie contestó en `RING_TIMEOUT_MS` (30 s): `NO_ANSWER`/`ring_timeout`. Si todos rechazan, vuelve a cola (no se reofrece a quien rechazó) hasta vencer. Pruebas: `test/lifecycle.test.ts`.

## 7. Variables de entorno
Todas en [`.env.example`](../.env.example), con valor por defecto en `src/config.ts` (validadas con zod al arrancar; un valor inválido detiene el arranque con un mensaje claro). No hay secretos en el repositorio: las credenciales de la base de datos de ejemplo (`postgres/postgres`) son solo para desarrollo local.

## 8. Integraciones externas (E11)
**El MVP no usa ningún servicio externo ni de pago.** Para integrar un proveedor real habría que escribir un adaptador del puerto `TelephonyProvider` y una ruta de webhook con verificación de firma; el mapeo propuesto para Twilio/Telnyx está en [ADR-005](decisiones/ADR-005-proveedor-telefonia.md). Configuración típica (propuesta, no probada aquí): credenciales del proveedor en variables de entorno, URL pública para los webhooks (túnel en desarrollo) y número entrante apuntando a esa URL. En el simulador, la entrada de llamadas **es** el webhook (`POST /webhooks/simulator`).

## 9. Mejoras para producción
Autenticación/autorización (agentes y panel) y límite de tasa; verificación de firma de webhooks; varias instancias con bus compartido; reasignación tras caída post-aceptación; retención/archivado de `call_events` y `webhook_events`; métricas Prometheus y trazas distribuidas; contar reintentos de transacción; pruebas de caos (caída de PostgreSQL a mitad de despacho); migraciones con herramienta dedicada; observabilidad del bus; límites por agente/campaña y enrutamiento por habilidades o prioridad.

## 10. Limitaciones conocidas
Ver [README](../README.md#limitaciones-conocidas). Resumen: una sola instancia, sin autenticación, Compose no ejecutado en el entorno de desarrollo, carga medida en una sola máquina, despacho serializado por *ring-all*.
