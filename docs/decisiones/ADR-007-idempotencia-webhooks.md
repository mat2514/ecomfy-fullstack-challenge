# ADR-007 — Idempotencia de webhooks

**Estado**: aceptada · **Fecha**: 2026-11-29. Investigación: `docs/research/03-idempotencia-webhooks.md`.

## Decisión
`INSERT INTO webhook_events(provider, provider_event_id) ... ON CONFLICT DO NOTHING RETURNING` **en la misma transacción** que crea la llamada. Sin fila devuelta → duplicado → HTTP 200 con `{duplicate:true}`, sin efectos secundarios ni eventos nuevos. Segunda barrera: `UNIQUE(provider, provider_call_id)` en `calls`. Conservación 7 días (supuesto) con purga como mejora.

## Alternativas
Redis con TTL, memoria, solo `call_id` del proveedor. Ver `03`.

## Consecuencias
- Reintentos del proveedor simultáneos con el mismo ID: uno inserta, el otro espera el commit y obtiene 0 filas.
- Eventos desordenados: `hangup` antes de `incoming` se guarda como evento tardío y se descarta con registro (se prueba).

## Qué se decidió NO hacer
Verificar firma en el simulador (se documenta dónde iría en el adaptador real).
