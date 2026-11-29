# ADR-008 — Marcas de tiempo y métricas operativas

**Estado**: aceptada · **Fecha**: 2026-11-29 (cubre T4 y R50-R54).

## Marcas de tiempo (puntos exactos)
| Marca | Dónde se toma | Campo |
|---|---|---|
| `t0 provider_occurred_at` | Reloj del proveedor (viene en el webhook) | `calls.provider_occurred_at` |
| `t1 received_at` | Primera línea del handler HTTP/ adaptador | `calls.received_at` |
| `t2 persisted_at` | Después del commit de la transacción de ingesta | evento `call.received` |
| `t3 eligible_computed_at` | Tras calcular elegibles y reservar agentes | evento `call.dispatched` (payload: nº de agentes) |
| `t4 notify_sent_at` (por agente) | Inmediatamente después de `ws.send` | `dispatch_attempts.notified_at` |
| `t5 acked_at` (por agente) | Al recibir el `ack` del cliente | `dispatch_attempts.acked_at` |
| `t6 claim_attempted_at` (por agente) | Entrada del handler de `claim` | `dispatch_attempts.claim_attempted_at` |
| `t7 claim_resolved_at` | Tras el commit del claim | `calls.assigned_at` / `dispatch_attempts.resolved_at` |
| `t8 broadcast_at` | Tras difundir la asignación | evento `call.assigned_broadcast` |
| `t9 bridged_at` | Evento `bridged` del proveedor | `calls.bridged_at` |
| `t10 ended_at` | Fin de la llamada | `calls.ended_at` |

Para duraciones se usan relojes monotónicos del proceso (`process.hrtime`) en el mismo proceso, y `clock_timestamp()` de PostgreSQL para eventos persistidos; nunca se mezclan relojes de máquinas distintas sin declararlo.

## Métricas derivadas
- `assignment_ms = assigned_at − received_at` (tiempo hasta asignación).
- `ring_ms = (assigned_at | ended_at | expiry) − first notify_sent_at` (tiempo que timbró).
- `provider_connect_ms = bridged_at − assigned_at` (conexión del proveedor simulado).
- `dispatch_latency_ms = notify_sent_at − received_at` (por agente; p50/p95/p99).
- `notify_to_ack_ms = acked_at − notify_sent_at` (red + cliente).

## Métricas propias adicionales (justificación)
| Métrica | Por qué |
|---|---|
| p50/p95/p99 de `assignment_ms` | El promedio oculta colas largas; los percentiles detectan degradación |
| Tasa de reclamos perdidos (`ALREADY_TAKEN`/reclamos) | Mide carga de contención; si sube, hay demasiados agentes por llamada |
| Llamadas en cola y edad de la más antigua | Alerta de capacidad insuficiente |
| Tasa `NO_ANSWER` y `ABANDONED` | Dinero perdido (leads no atendidos); base del "callback" |
| Webhooks duplicados descartados | Salud de la integración con el proveedor |
| Desconexiones de agentes y reconexiones | Salud del canal en tiempo real |
| Latencia de notificación p95 (`dispatch_latency_ms`) | Ataca directamente el objetivo "reducir tiempos de entrega" |
| Agentes por estado (incl. RINGING/WRAP_UP) | Capacidad real vs. aparente |
| Errores de transacción/reintentos | Detecta bloqueos o fallos de base |

## Optimización (cómo se mejoraría la distribución)
Medir primero con estas marcas; actuar sobre el mayor tramo: (1) elegibles en una sola consulta con índices por campaña/producto, (2) enviar notificaciones en paralelo (no secuencial), (3) persistir eventos en lote tras el despacho, (4) reducir viajes a la base fusionando reserva y lectura, (5) conexiones WS cercanas al servidor. Cada cambio se valida contra p95 antes/después.

## Implementación real: desviaciones respecto al diseño (honestidad)
- **Reloj:** las marcas las toma el `Clock` inyectado del motor (reloj del proceso), no `clock_timestamp()` de PostgreSQL; así las pruebas con reloj manual son deterministas. En una sola instancia es coherente; con varias habría que unificar la fuente.
- **t2** se guarda con el valor de t1 en el evento `call.received` (ambas ocurren dentro de la misma transacción de ingesta; la latencia entre ellas es de microsegundos y no se mide por separado).
- **t4 `notified_at`** es el instante en que el motor decide notificar (dentro de la transacción de despacho, antes del commit), **no** el instante posterior a `ws.send`. La difusión real ocurre justo después del commit; la diferencia es el tiempo de commit más el envío. Para medir el envío real se usa t5 (`acked_at`, `notify_to_ack_ms`).
- **t6** se registra por autocommit antes de la transacción del claim, para que no dependa de que el claim gane.
- **No implementado:** la métrica "errores de transacción/reintentos" (los reintentos por 40P01/40001 existen en `tx()` pero no se cuentan). Queda como mejora.
