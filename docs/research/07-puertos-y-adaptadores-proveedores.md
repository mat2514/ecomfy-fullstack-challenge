# 07 — Puertos y adaptadores y mapeo a Twilio/Telnyx

Fecha de consulta: 2026-11-29.

## Patrón
Arquitectura hexagonal: el **dominio** (motor de distribución, estados, métricas) solo conoce el puerto `TelephonyProvider`. Cada proveedor es un **adaptador** que (a) traduce webhooks entrantes a eventos de dominio y (b) implementa los comandos salientes.

## Contrato (resumen; detalle en ADR-005)
```ts
interface TelephonyProvider {
  readonly name: string;
  ringAgents(call: CallRef, agents: AgentEndpoint[], opts: { timeoutMs: number }): Promise<void>;
  cancelRing(call: CallRef, agentIds: string[]): Promise<void>;   // "ya tomada"
  bridge(call: CallRef, agent: AgentEndpoint): Promise<void>;
  hangup(call: CallRef): Promise<void>;
}
// Entrada (adaptador -> dominio): NormalizedProviderEvent
//   { providerEventId, providerCallId, type: 'incoming'|'answered'|'hangup'|'failed', occurredAt, raw }
```

## Mapeo propuesto
| Concepto de dominio | Twilio | Telnyx |
|---|---|---|
| Entrada de llamada (webhook) | Webhook de Voice a la URL del número (`CallSid`, `CallStatus`) | `call.initiated` con `id` de webhook, `call_control_id`, `call_session_id` [F: https://developers.telnyx.com/docs/voice/programmable-voice/receiving-webhooks] |
| ID de idempotencia | `CallSid` + token/ID de evento del callback (Twilio recomienda deduplicar guardando IDs [F: https://www.twilio.com/docs/usage/api-security-reference-guide/webhook]); el uso de `I-Twilio-Idempotency-Token` como clave de evento se discute y no está garantizado que se repita en reintentos [F: https://hookdeck.com/webhooks/twilio/guide-duplicates-ordering-retries-timeouts] → clave compuesta | `id` del webhook (único) y `call_control_id` |
| Sonar a varios agentes | TwiML `<Dial>` con varios `<Number>`/`<Client>` (marcación simultánea) y `timeout` (30 s por defecto) [F: https://www.twilio.com/docs/voice/twiml/dial] | Comandos Call Control (transfer/dial) por agente; usar `command_id` para evitar comandos duplicados [F: misma fuente Telnyx] |
| Cancelar intentos restantes | Terminar las demás patas (REST: actualizar llamada a `canceled`/`completed`) | `hangup` de las patas restantes |
| Resultado del timbrado | `DialCallStatus` (`completed`, `no-answer`, `busy`, `failed`, `canceled`) | `call.hangup` con causa [CG] |
| Verificación de firma | `X-Twilio-Signature` (HMAC-SHA1 con Auth Token) | Verificación de firma de webhook propia de Telnyx (no cubierta en esta consulta → revisar docs al integrar) |

## Qué hace esto posible
El motor nunca importa un SDK de proveedor. `SimulatorProvider` implementa el mismo puerto con temporizadores y un endpoint que "envía webhooks" (incluidos duplicados). Cambiar a Twilio = nuevo adaptador + una ruta de webhook que lo normaliza; el dominio y las pruebas de contrato no cambian.

## No se hace en el MVP
Ninguna integración real, cuenta ni credencial (regla: sin pagos). El adaptador de Twilio/Telnyx es **propuesta**, no código.
