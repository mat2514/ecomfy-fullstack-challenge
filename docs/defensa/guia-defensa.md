# Guía para defender la entrega

Objetivo: poder explicar y defender **todo** lo entregado (el enunciado lo evalúa explícitamente). Orden sugerido de la sesión: Reto 1 (5 min) → arquitectura (5) → demo en vivo (7) → concurrencia, desconexión y escala (5) → decisiones y producción (3) → preguntas.

## 1. Resumen de 15 líneas (para el chat o para abrir la sesión)
1. Entregué dos cosas: una estrategia de contactabilidad (Reto 1) y un MVP funcional de distribución de llamadas con simulador (Reto 2).
2. Reto 1: sin datos de Ecomfy no hay línea base, así que la primera entrega propuesta es **medir** (CDR, embudo por operador/número/hora/estado/agente), no comprar identidad de llamadas.
3. Las causas más probables: reputación e identidad del número, y cómo/cuándo se marca; lo marco como hipótesis porque no puedo ponerles peso sin datos.
4. Separé qué controla Ecomfy (lead, consentimiento, telemetría, herramientas), qué depende del agente (número, dialer, horarios) y qué de terceros (operadoras, atestación, teléfono del prospecto).
5. La propuesta es una capa de contacto agnóstica del dialer: validación, planificador (hora local y ventanas legales), telemetría, reputación, callback entrante y A/B. Costos con fuente y fecha; lo que no pude verificar lo marqué.
6. Descarté spoofing, rotación de números para evadir spam y contacto sin consentimiento. Dejé dos puntos regulatorios marcados como pendientes de confirmar.
7. Pregunta final: la métrica base es M3 (contacto con humano ≥30 s por lead), medida 4 semanas antes de tocar nada; el +30 % lo leo como relativo y no prometo resultado.
8. Reto 2: Node/TypeScript, Fastify, `ws`, React y PostgreSQL como única fuente de verdad; sin Redis porque la exclusión mutua la da la base.
9. La asignación única es un `UPDATE … WHERE status='RINGING'` atómico, más un índice único parcial como red de seguridad; vive en el backend.
10. Un agente suena para una sola llamada a la vez (reserva atómica); los efectos externos ocurren solo después del commit.
11. Webhooks idempotentes con dos barreras (evento y llamada); el duplicado responde 200.
12. 22 pruebas con PostgreSQL real: escenario 1 con 15 agentes × 100 iteraciones; suite repetida 10/10; 500 llamadas concurrentes en ≈2 s con 0 duplicados (medido, en una sola máquina).
13. Límite que reconozco: con ring-all el despacho simultáneo se serializa (asignación p50 ≈ 1 s con 500 a la vez).
14. No implementé: varias instancias, autenticación, reasignación tras caída post-aceptación, proveedores reales; está todo escrito como propuesta.
15. Usé Claude como agente de trabajo orquestado por mi prompt de fases; puedo explicar cada decisión y el código.

## 2. Guion de la demo (≈7 min)
Preparación (antes de la sesión): `npm install && npm run start:local`; abrir http://localhost:3000 (panel) y dos pestañas en `#/agent`.

1. **Panel y agentes (1 min).** Mostrar `#/agents`: 5 agentes con campañas y productos. Crear uno nuevo y editar sus productos (CRUD, req. A).
2. **Flujo normal (2 min).** En dos pestañas de agente elegir *Ana* y *Diego*, pulsar *Disponible*. En el panel, *Simular llamada(s)* (auto-us / AUTO). Mostrar que **ambas suenan a la vez**; aceptar en una → la otra muestra "tomada por otro". En el panel: estado, ganador, tiempo de asignación, timbre y conexión.
3. **Carrera (1 min).** En una terminal: `npm run demo:race`. Muestra N agentes reclamando la misma llamada en milisegundos: siempre `ganadores=1` y el resto "ya tomada".
4. **Sin agentes (1 min).** Poner a todos *Ocupado* y simular una llamada → `QUEUED`; poner uno *Disponible* → la recibe. Dejar otra sin agentes 20 s → `NO_ANSWER` con "requiere devolución".
5. **Desconexión (1 min).** Agente con una oferta sonando: cerrar su pestaña → pasados 5 s queda `DISCONNECTED` y la llamada sigue con los demás (o vuelve a cola).
6. **Pruebas (1 min).** `npm test` (22 verdes) y mostrar `docs/resultados/` (carga y 10 repeticiones).

Si algo falla en vivo: tener `docs/resultados/*.md` y el PDF del Reto 1 a mano; el problema suele ser el puerto 3000 ocupado (`PORT=3001`) o `.pgdata` corrupto (borrarlo).

## 3. Recorrido del código (en este orden)
| Archivo | Qué decir |
|---|---|
| `src/db/migrations/001_init.sql` | El modelo: `calls`, `dispatch_attempts`, `agents`, `call_events`, `webhook_events`. Mostrar `one_winner_per_call` (índice único parcial) y `calls_provider_unique`. |
| `src/domain/types.ts` | Estados y transiciones permitidas de llamada (tabla `CALL_TRANSITIONS`). |
| `src/engine/base.ts` | `tx()`: transacción + efectos posteriores al commit (`Unit`) + reintento de 40P01/40001. Es lo que evita notificar algo que luego se revierte. |
| `src/engine/dispatch.ts` | `ingestProviderEvent` (idempotencia) → `dispatchCall` (elegibles + reserva con `SKIP LOCKED` + ring-all). |
| `src/engine/claims.ts` | **`claim()`**: el `UPDATE … WHERE status='RINGING'`; qué pasa con los perdedores; por qué `ClaimAbort` revierte todo si el ganador ya no estaba sonando. |
| `src/engine/engine.ts` | `sweep()`: vencimientos, desconexión con gracia, wrap-up, llamadas atascadas; `recoverOnBoot()`. |
| `src/realtime/gateway.ts` | WebSocket: snapshot al conectar, heartbeat, ack, agrupación de actualizaciones del panel. |
| `src/providers/simulator/simulator.ts` | El puerto `TelephonyProvider` y cómo se sustituiría por Twilio/Telnyx (ADR-005). |
| `test/concurrency.test.ts`, `test/helpers/invariants.ts` | Cómo se demuestra la asignación única y qué invariantes se vigilan. |

## 4. Treinta preguntas difíciles, con respuesta
**Asignación única y concurrencia**

1. **¿Por qué eso garantiza un solo ganador?** Porque el cambio `RINGING → ASSIGNED` es un único `UPDATE … WHERE status='RINGING'` y PostgreSQL serializa las escrituras sobre la misma fila: la segunda transacción espera al bloqueo, reevalúa el `WHERE`, ya no se cumple y devuelve 0 filas. No hay "leer y luego escribir" separado.
2. **Entonces, ¿para qué el índice único parcial?** Defensa en profundidad: si un bug futuro o un script manual intentara dejar dos intentos `WON` en la misma llamada, la base lo rechaza. La prueba lo demuestra saltándose el motor y viendo el error `one_winner_per_call`.
3. **¿Qué aislamiento usan y por qué basta?** READ COMMITTED (el de PostgreSQL por defecto). Basta porque la exclusión no depende de leer un estado, sino de la condición del `UPDATE` sobre la fila. SERIALIZABLE obligaría a reintentos innecesarios.
4. **¿Y los interbloqueos?** Orden de bloqueo fijo `calls → dispatch_attempts → agents`; la selección de agentes para reservar usa `FOR UPDATE SKIP LOCKED`; y `tx()` reintenta hasta 4 veces ante 40P01/40001. No cuento esos reintentos todavía (limitación documentada).
5. **¿Qué pasa si el ganador dejó de estar "sonando" justo en el reclamo (por ejemplo se desconectó)?** Las actualizaciones de intentos y de agente comprueban que siga `RINGING`; si no, se lanza `ClaimAbort` y **toda la transacción se revierte**: nadie queda como ganador a medias, y el agente recibe `NOT_OFFERED`.
6. **¿Por qué no Redis ni un lock distribuido?** Porque la fuente de verdad ya es PostgreSQL y un lock aparte añadiría un segundo sistema que puede quedar inconsistente con la base. Redis entraría para el bus entre instancias, no para la exclusión (ADR-002).
7. **¿Qué cambia con varias instancias?** La garantía no cambia (está en la base). Cambia el bus (hoy en proceso → Redis/LISTEN-NOTIFY, ya detrás de `EventBus`), el reparto de WebSockets y el sweeper (idempotente, con `SKIP LOCKED`). Está sin implementar.
8. **¿Por qué el despacho parece lento con 500 llamadas?** Por *ring-all*: cada llamada reserva a todos los agentes libres elegibles mientras suena, y un agente solo atiende una a la vez, así que las llamadas simultáneas se van liberando en tandas. Es una consecuencia de la regla de negocio, no de la base. Mitigación (decisión de producto): sonar a un lote de N agentes o por oleadas.
9. **¿Qué no demuestran sus pruebas?** Varias instancias, red real, fallos de PostgreSQL a mitad de transacción ni telefonía real. Demuestran corrección bajo concurrencia en una máquina con PostgreSQL real.
10. **¿Son deterministas?** Los plazos usan un `Clock` inyectado (reloj manual en pruebas de tiempo). La concurrencia es real pero el resultado verificado es invariante (siempre 1 ganador). La suite se ejecutó 10 veces seguidas sin fallo; en esa repetición apareció un fallo intermitente real (error 57P01 del pool al borrar la base de prueba) y lo corregí antes de la corrida final.

**Idempotencia y tiempo real**

11. **¿Cómo evitan procesar dos veces el mismo webhook?** `webhook_events(provider, provider_event_id)` con `INSERT … ON CONFLICT DO NOTHING` en la misma transacción que el efecto. Segunda barrera: `UNIQUE(provider, provider_call_id)` en `calls`.
12. **¿Por qué un duplicado responde 200?** Para que el proveedor deje de reintentar; el cuerpo `{duplicate:true}` y el evento `webhook.duplicate` dejan rastro. Un 4xx haría reintentar.
13. **¿Por qué WebSocket y no SSE o polling?** Necesito mensajes del servidor al cliente con baja latencia y reconocimiento (ack) por agente; las acciones del cliente van por HTTP porque son idempotentes y más fáciles de probar. SSE habría servido para el panel, pero quería un solo canal para ambos.
14. **¿Qué pasa si se pierde un mensaje WebSocket tras el commit?** No hay replay: al reconectar el servidor manda un `snapshot` con el estado real y las ofertas vigentes. Un aviso perdido sin corte de conexión no se recupera hasta el próximo evento; es una simplificación conocida (el diseño original contemplaba `resume`, lo retiré).
15. **¿Cómo se detecta un cliente muerto?** Heartbeat ping/pong cada `WS_PING_INTERVAL_MS`; sin pong, se termina el socket y se aplica la gracia de desconexión.

**Ciclo de vida y fallos**

16. **¿Qué pasa si el agente se desconecta antes de aceptar?** Pasados 5 s sin reconexión queda `DISCONNECTED`, su intento se cancela y la llamada sigue con los demás o vuelve a cola.
17. **¿Y si se cae justo después de aceptar?** La llamada es suya; tras 15 s sin socket pasa a `FAILED` con `needs_callback`. No reasigno automáticamente: es una decisión de producto (el prospecto ya puede estar en el puente) y queda como mejora.
18. **¿Un agente puede recibir dos llamadas a la vez?** No: la reserva es atómica (`status='AVAILABLE'` → `RINGING` con `current_call_id`) y hay un invariante que lo vigila en las pruebas.
19. **¿Qué ocurre si edito las campañas o productos de un agente mientras suena?** Los intentos ya creados siguen; el cambio afecta a los próximos despachos. Si lo pongo `AVAILABLE` con cola pendiente se reintenta el despacho. Es una decisión consciente, no un descuido.
20. **¿Por qué `needs_callback`?** Cada lead perdido es dinero; marcar las llamadas `NO_ANSWER`, `ABANDONED` y `FAILED` permite medir y, en producción, devolverlas. El MVP solo las marca.
21. **¿Cómo medirían y optimizarían la latencia?** Con las marcas t0–t10 por llamada y percentiles por tramo; actuaría sobre el tramo mayor. Admito que `notified_at` se toma al decidir notificar (antes del commit), no tras `ws.send`; está documentado en ADR-008.

**Decisiones y producción**

22. **¿Por qué SQL directo y no un ORM?** El valor está en controlar exactamente las sentencias condicionales y los bloqueos; un ORM las oculta y complica probarlas.
23. **¿Por qué `embedded-postgres`?** El entorno de desarrollo no tenía Docker y quería probar contra PostgreSQL real, no contra un mock ni SQLite (que no tiene el mismo modelo de bloqueo). Está en `devDependencies`; en producción se usa PostgreSQL normal.
24. **¿Probaron Docker Compose?** No: no había Docker. Lo escribí pero no lo ejecuté, y lo digo en el README. El camino probado es `npm run start:local`.
25. **¿Seguridad?** Validación de entrada con zod en todas las rutas, SQL parametrizado, sin secretos en el repo. **Falta** autenticación, verificación de firma de webhooks y límite de tasa: está declarado como no implementado.
26. **¿Qué haría con más tiempo?** Por orden: autenticación y firma de webhooks; varias instancias con bus compartido y pruebas de caos; reasignación tras caída post-aceptación; contar reintentos de transacción y exportar métricas; adaptador real de un proveedor.
27. **¿Cómo priorizó con tiempo limitado?** Primero lo que el enunciado dice que se revisa: asignación única demostrada con pruebas, decisiones justificadas, números con respaldo y proyecto ejecutable. Dejé fuera lo que no aporta a eso (autenticación, multi-instancia, proveedor real) y lo documenté como propuesta.

**Reto 1 y uso de IA**

28. **¿Cómo defiende el "+30 %" sin promesas?** No lo prometo: fijo la métrica (M3, contacto con humano ≥30 s por lead), la línea base (4 semanas previas al cambio, por cortes), diseño A/B con guardarraíles de conversión y bajas, y acepto que el resultado válido puede ser "esta causa no era la dominante". Lo leo como mejora relativa y pido confirmar esa definición.
29. **¿Qué números del Reto 1 son fiables?** Los precios tienen fuente y fecha (29-nov-2026); los de comparadores de terceros están marcados como secundarios; lo que no pude verificar dice "orden de magnitud no verificado". Las cifras de efecto de los proveedores son de parte interesada y no las uso como línea base. Dos temas regulatorios quedan **pendientes de confirmar** (regla FCC de revocación; horarios de Maryland).
30. **¿Cuánto hizo usted y cuánto la IA?** Orquesté el trabajo con un prompt por fases y Claude lo ejecutó (investigación, código, pruebas, documentos) en una máquina local; los commits lo registran. Mi responsabilidad es poder explicar cada decisión: por eso esta guía, el recorrido de código y las respuestas anteriores existen. Si algo no lo puedo explicar, no debería estar entregado.
