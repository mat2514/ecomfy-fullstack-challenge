# 03 — Idempotencia de webhooks

Fecha de consulta: 2026-11-29.

## Hechos de los proveedores
- Twilio entrega cada webhook **al menos una vez**; ante errores o timeouts puede reintentar y producir duplicados, por lo que recomienda guardar y comprobar IDs antes de procesar [F: https://www.twilio.com/docs/usage/api-security-reference-guide/webhook].
- Twilio Event Streams también garantiza at-least-once y pide deduplicar [F: https://www.twilio.com/docs/events/event-delivery-and-duplication].
- Telnyx indica que **no garantiza el orden** y puede reintentar, por lo que pueden llegar webhooks fuera de orden, simultáneos o duplicados; cada webhook trae un `id` único y las llamadas un `call_session_id` / `call_control_id` [F: https://developers.telnyx.com/docs/voice/programmable-voice/receiving-webhooks].
- Para comandos, Telnyx ignora los que repiten el mismo `command_id` en 60 s [F, misma página].

## Alternativas
| Opción | Cómo | Pros | Contras |
|---|---|---|---|
| Restricción UNIQUE en la base (`provider`, `provider_event_id`) + `INSERT ... ON CONFLICT DO NOTHING RETURNING` | La inserción del evento es la barrera | Atómica entre instancias; persiste; sin ventana de expiración | La tabla crece (se purga por antigüedad) |
| Clave en Redis con TTL (`SET NX EX`) | Cache de IDs vistos | Rápido | Ventana limitada; durabilidad dudosa; segundo sistema |
| Deduplicación en memoria | Set de IDs | Trivial | Se pierde al reiniciar y no funciona con varias instancias |
| Idempotencia "natural" por `call_id` del proveedor | Única por ID de llamada | Cubre reenvíos | No distingue eventos distintos de la misma llamada |

## Decisión
- Tabla `webhook_events(provider, provider_event_id)` con **UNIQUE**; la ingesta hace `INSERT ... ON CONFLICT DO NOTHING RETURNING id` **en la misma transacción** que crea la llamada. Si no devuelve fila → duplicado → responder **200 OK** (para que el proveedor no reintente) con `{duplicate:true}` y sin efectos.
- Segunda barrera: `UNIQUE (provider, provider_call_id)` en `calls`, por si el proveedor envía eventos con IDs distintos para la misma llamada.
- Responder 2xx también para duplicados es la práctica recomendada: 2xx significa "ya lo tengo, no reintentes" [CG, coincide con las guías de reintentos revisadas].
- Ventana de deduplicación: se conservan los IDs 7 días (supuesto; los docs de Twilio/Telnyx revisados no fijan una ventana de reintentos concreta). Purga programada = mejora de producción.
- Firma del webhook (Twilio: `X-Twilio-Signature`, HMAC-SHA1 con el Auth Token [F: https://www.twilio.com/docs/usage/api-security-reference-guide/webhook]): el simulador no firma; el adaptador real lo verificaría **antes** de tocar la lógica.

## Qué NO se hizo
- No se usa Redis para deduplicar (ver tabla).
- No se verifica firma en el simulador (sería teatro); se documenta dónde iría.
