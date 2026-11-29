# ADR-005 — Aislamiento del proveedor de telefonía (puerto/adaptador)

**Estado**: aceptada · **Fecha**: 2026-11-29. Mapeo a Twilio/Telnyx en `docs/research/07-puertos-y-adaptadores-proveedores.md`.

## Opciones
1. Llamar al SDK del proveedor desde el motor → acopla negocio y proveedor.
2. **Puerto `TelephonyProvider` + adaptadores** (elegida).
3. Un microservicio de telefonía aparte → sobredimensionado para el MVP.

## Decisión
```ts
// src/domain/ports.ts
export interface TelephonyProvider {
  readonly name: string;
  ringAgents(call: CallRef, agents: AgentEndpoint[], opts: { timeoutMs: number }): Promise<void>;
  cancelRing(call: CallRef, agentIds: string[], reason: string): Promise<void>;
  bridge(call: CallRef, agent: AgentEndpoint): Promise<void>;
  hangup(call: CallRef): Promise<void>;
}
export interface NormalizedProviderEvent {
  provider: string; providerEventId: string; providerCallId: string;
  type: 'incoming' | 'bridged' | 'hangup';
  occurredAt: string; fromNumber?: string; campaignId?: string; product?: string; raw?: unknown;
}
```
- El **dominio** solo depende de estos tipos. `src/providers/simulator/` es el único adaptador implementado.
- Los webhooks entran por `POST /api/webhooks/:provider`, un parser por proveedor produce `NormalizedProviderEvent`, y el caso de uso `ingestProviderEvent` es el mismo para todos.
- Una prueba de contrato (`test/provider-contract`) ejecuta el mismo conjunto de aserciones contra cualquier adaptador; Twilio/Telnyx tendrían que pasarlo.

## Cómo se conectaría Twilio o Telnyx sin tocar el motor
Nuevo directorio `src/providers/twilio/` con: (1) un parser de webhook + verificación de firma → `NormalizedProviderEvent`; (2) la clase que implementa `TelephonyProvider` con las llamadas REST/TwiML. Registro del adaptador por variable `TELEPHONY_PROVIDER`. **No se implementa ni se contrata nada** (propuesta).

## Qué se decidió NO hacer
Sin SDKs externos, sin credenciales, sin migración de proveedores en caliente.
