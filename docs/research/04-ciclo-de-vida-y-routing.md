# 04 — Ciclo de vida de llamadas/agentes y modelos reales de routing

Fecha de consulta: 2026-11-29.

## Cómo lo modelan plataformas reales
- **Ringba**: documenta explícitamente el patrón "marcar simultáneamente a varios compradores y vender al primero que contesta" [F: https://ringba.com/blog/pay-per-call/improving-conversions-with-automated-routing]; enruta con horarios de operación, **concurrencia** (llamadas simultáneas que un comprador puede recibir) y **caps** [F: https://www.ringba.com/blog/how-to-optimize-your-pay-per-call-routing-part-2]; los *ring trees* hacen ping simultáneo a los destinos para elegir el mejor postor, con "Dial Timeout" recomendado de 10 s y "Ping Timeout" de 2000 ms por defecto en su consola [F: https://support.ringba.com/hc/en-us/articles/17992366870167].
- **Twilio** `<Dial>`: permite marcación simultánea con varios `<Number>`/`<Client>`; el `timeout` por defecto es 30 s (mín. 5, máx. 600) y devuelve `DialCallStatus` (`completed`, `busy`, `no-answer`, `failed`, `canceled`) a la URL `action` [F: https://www.twilio.com/docs/voice/twiml/dial]. (Que el primero que contesta gane y se cancelen los demás es el comportamiento conocido del producto pero esa página no lo detalla: [CG].)
- **Telnyx Call Control**: modelo de eventos `call.initiated` → comandos (answer, transfer, bridge) → `call.hangup`; los eventos pueden llegar duplicados y desordenados [F: https://developers.telnyx.com/docs/voice/programmable-voice/receiving-webhooks]. (Detalle de `call.answered`/`call.hangup`: no verificado en esta consulta → [CG].)

## Máquina de estados de la llamada (propuesta)
`RECEIVED → QUEUED | RINGING → ASSIGNED → IN_PROGRESS → COMPLETED`
y salidas: `RINGING|QUEUED → NO_ANSWER` (timeout o todos rechazaron), `RINGING|QUEUED → ABANDONED` (el prospecto cuelga antes de ser asignada), `ASSIGNED|IN_PROGRESS → FAILED` (agente cae tras aceptar y no recupera).
Transiciones inválidas se rechazan en el backend (tabla de transiciones permitidas + condición en el UPDATE).

## Estados del agente
`DISCONNECTED`, `AVAILABLE`, `RINGING` (reservado por una llamada), `BUSY` (en llamada), y `WRAP_UP` opcional (tiempo de cierre). El enunciado pide tres estados visibles (disponible/ocupado/desconectado): `RINGING` y `WRAP_UP` se muestran como "ocupado" en la API pública; se distinguen internamente para evitar que un agente suene en dos llamadas.

## Conclusión
Se adopta el patrón *ring-all, first-to-claim-wins* con reservas de agente (equivalente a la "concurrencia 1" por agente de Ringba) y timeouts explícitos. Los valores concretos (timbre, grace, cola) se fijan en los ADR y se hacen configurables.
