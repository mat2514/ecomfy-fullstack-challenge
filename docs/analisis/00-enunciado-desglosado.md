# Desglose del enunciado (Fase A)

Fuente: `docs/enunciado/Prueba_tecnica_Fullstack_Developer_-_Ecomfy.pdf` (13 páginas). "p." = página del PDF.
Tipo: **F** = funcional, **E** = entregable, **C** = criterio de evaluación, **I** = criterio implícito, **T** = escenario de prueba.

## 1. Requisitos numerados

### Reto 1 – Contactabilidad (p.2-4)
| ID | Requisito | Fuente |
|---|---|---|
| R1 | Documento con diagnóstico del problema | p.4 |
| R2 | Hipótesis sobre causas principales | p.4 |
| R3 | Investigación de alternativas tecnológicas | p.4 |
| R4 | Propuesta de solución | p.4 |
| R5 | Arquitectura o componentes necesarios | p.4 |
| R6 | Proveedores y servicios que se usarían | p.4 |
| R7 | Costo aproximado por proveedor/servicio (orden de magnitud) | p.4 |
| R8 | Estimación de viabilidad y complejidad | p.4 |
| R9 | Métricas de éxito: cómo se calcula cada una y de dónde sale el dato | p.4 |
| R10 | Plan de implementación y priorización | p.4 |
| R11 | Separar qué controla Ecomfy / qué depende del agente / qué de terceros (dialer, operadoras, teléfono del prospecto) | p.3 |
| R12 | Pregunta 1: principales causas | p.3 |
| R13 | Pregunta 2: cómo diagnosticar por qué no llegan o no se contestan | p.3 |
| R14 | Pregunta 3: solución tecnológica desde Ecomfy | p.3 |
| R15 | Pregunta 4: cómo ayudar a los agentes a mejorar tasas de contacto | p.3 |
| R16 | Pregunta 5: servicios, APIs o proveedores a integrar | p.3 |
| R17 | Pregunta 6: seguimiento y medición de resultados | p.3 |
| R18 | Pregunta 7: cómo convertirlo en producto comercializable/integrado | p.3 |
| R19 | Pregunta 8: datos a pedir a Ecomfy y supuestos mientras no los hay | p.3 |
| R20 | Considerar regulación EE. UU.: TCPA, consentimiento, Do Not Call | p.4 |
| R21 | Puntos de partida a evaluar (no implementar todos): Branded Calling, reputación/spam, STIR/SHAKEN, optimización de marcación, callback/programación inteligente, SMS previo con consentimiento, horarios/patrones, IA, integraciones | p.3 |
| R22 | Tono técnico, no presentación comercial | p.4 |
| R23 | Pregunta final (§10) al FINAL del documento del Reto 1, máx. 1 página, con métrica base del 30 %, sin promesas garantizadas | p.12 |

### Reto 2 – Distribución de llamadas (p.4-7)
| ID | Requisito | Fuente |
|---|---|---|
| R24 | MVP funcional con simulador, sin telefonía real | p.5 |
| R25 | Flujo entrante: prospecto llama → sistema identifica agentes elegibles y disponibles → suena a todos a la vez → el primero que contesta gana → los demás dejan de recibir el intento | p.4-5 |
| R26 | A. Crear agentes | p.5 |
| R27 | A. Visualizar agentes registrados | p.5 |
| R28 | A. Estado del agente: disponible / ocupado / desconectado | p.5 |
| R29 | A. Asociar agentes a campañas | p.5 |
| R30 | A. Definir productos/verticales que puede atender | p.5 |
| R31 | B. Simular entrada de llamada de un prospecto | p.5 |
| R32 | B. Cada llamada: Call ID único, número de origen simulado, campaña, producto/vertical, fecha-hora de entrada, estado | p.5-6 |
| R33 | C. Identificar agentes elegibles y disponibles | p.6 |
| R34 | C. Notificar en tiempo real a los agentes | p.6 |
| R35 | C. Aceptar o rechazar | p.6 |
| R36 | C. Asignar al primero que logre reclamarla | p.6 |
| R37 | C. Cancelar automáticamente los intentos restantes | p.6 |
| R38 | C. Actualizar el estado de la llamada para todos los participantes | p.6 |
| R39 | C. Registrar cada evento con marca de tiempo | p.6 |
| R40 | C. Ciclo de vida definido y documentado: cuánto suena antes de "no contestada" | p.6 |
| R41 | C. Ciclo de vida: estado del agente que gana y cuándo vuelve a estar disponible | p.6 |
| R42 | C. Ciclo de vida: cómo termina una llamada | p.6 |
| R43 | C. Ciclo de vida: qué ocurre si el prospecto cuelga mientras suena | p.6 |
| R44 | D. Un solo ganador | p.6 |
| R45 | D. Cero asignaciones duplicadas | p.6 |
| R46 | D. Los demás reciben "ya fue tomada" | p.6 |
| R47 | D. Estado de la llamada consistente | p.6 |
| R48 | D. La garantía vive en el backend, no solo en el frontend | p.7 |
| R49 | D. Explicar cómo se resuelve y demostrarlo con pruebas automatizadas, un solo comando, mismo resultado al repetirlas | p.7 |
| R50 | E. Indicadores generales: entrantes, en distribución, asignadas, sin respuesta, agentes disponibles, ocupados, tiempo promedio de asignación | p.7 |
| R51 | E. Por llamada: Call ID, campaña, producto, hora de entrada, estado, agente ganador, tiempo hasta asignación, tiempo que timbró, tiempo de conexión desde el proveedor (simulado) | p.7 |
| R52 | E. Por agente: nombre/ID, estado, campañas, llamadas recibidas, llamadas aceptadas | p.7 |
| R53 | E. Actualización en tiempo real | p.7 |
| R54 | E. Métricas adicionales propias para operar/detectar fallos, con justificación (forma parte de la evaluación) | p.7 |

### Arquitectura (p.8)
| ID | Requisito | Fuente |
|---|---|---|
| R55 | Arquitectura del backend | p.8 |
| R56 | Comunicación en tiempo real | p.8 |
| R57 | Persistencia | p.8 |
| R58 | Manejo de concurrencia | p.8 |
| R59 | Control de estados | p.8 |
| R60 | Manejo de errores y desconexiones | p.8 |
| R61 | Escalabilidad | p.8 |
| R62 | Integración futura con proveedores (Twilio, Telnyx u otro) | p.8 |
| R63 | Lógica de negocio separada del proveedor para poder cambiarlo/sumarlo sin reconstruir | p.8 |
| R64 | Justificar decisiones, ventajas y limitaciones | p.8 |

### Escenarios obligatorios (p.9)
| ID | Escenario | Fuente |
|---|---|---|
| T1 | Dos o más agentes aceptan simultáneamente → solo uno gana | p.9 |
| T2 | Alta concurrencia: explicar la respuesta de la arquitectura, analizar 500 llamadas concurrentes, incluir script/comando y números obtenidos | p.9 |
| T3 | Desconexión de un agente antes de aceptar (gestionar) + explicar qué pasa si se pierde justo después de aceptar | p.9 |
| T4 | Latencia: cómo medir y optimizar el tiempo de distribución, y en qué puntos tomar cada marca de tiempo | p.9 |
| T5 | Webhooks duplicados: el mismo evento dos veces se procesa una sola vez (la entrada de llamadas hace de webhook) | p.9 |
| T6 | Ningún agente disponible: explicar e implementar el comportamiento | p.9 |

### Entregables (p.10)
| ID | Entregable | Fuente |
|---|---|---|
| E1 | Documento de solución estratégica | p.10 |
| E2 | Repositorio de código con instrucciones claras | p.10 |
| E3 | Backend funcional (distribución, agentes, llamadas) | p.10 |
| E4 | Frontend funcional (dashboard de agentes + panel de monitoreo en tiempo real) | p.10 |
| E5 | Diagrama de arquitectura (componentes y comunicación) | p.10 |
| E6 | Pruebas con su comando (énfasis en concurrencia/asignación simultánea) | p.10 |
| E7 | Documentación técnica: tecnologías, justificación del stack, instalación/ejecución, variables de entorno con archivo de ejemplo, arquitectura y decisiones, limitaciones conocidas, mejoras para producción | p.10 |
| E8 | Indicar qué herramientas de IA se usaron y para qué | p.11 |
| E9 | Indicar claramente qué está implementado y qué es propuesta futura | p.12 |
| E10 | Supuestos razonables dejados por escrito | p.12 |
| E11 | Instrucciones para configurar integraciones externas, si se usan | p.11 |
| E12 | Proyecto ejecutable localmente siguiendo las instrucciones, sin ayuda | p.11, p.13 |
| E13 | Historial de commits que muestre cómo avanzó el trabajo | p.11 |
| E14 | Sin servicios pagos ni telefonía real | p.12 |

### Defensa (p.11)
| ID | Qué debo poder hacer en 30-40 min | Fuente |
|---|---|---|
| D1 | Presentar la solución del Reto 1 | p.11 |
| D2 | Explicar la arquitectura | p.11 |
| D3 | Mostrar el sistema de distribución funcionando | p.11 |
| D4 | Simular varios agentes intentando aceptar la misma llamada | p.11 |
| D5 | Explicar desconexión, concurrencia y escalabilidad | p.11 |
| D6 | Presentar las decisiones técnicas principales | p.11 |
| D7 | Explicar cómo llevarlo a producción | p.11 |
| D8 | Mostrar criterio de priorización con tiempo/recursos limitados | p.11 |

### Criterios de evaluación explícitos (p.13)
| ID | Criterio | Fuente |
|---|---|---|
| C1 | La asignación única se cumple siempre y las pruebas lo demuestran | p.13 |
| C2 | Decisiones justificadas, incluyendo lo que se decidió NO hacer | p.13 |
| C3 | Propuestas apoyadas en números: qué se mide, cómo, qué se haría con el resultado | p.13 |
| C4 | Proyecto ejecutable siguiendo las instrucciones, sin ayuda | p.13 |
| C5 | Capacidad de explicar y defender todo lo entregado | p.13 |

### Criterios implícitos (I)
| ID | Criterio implícito | Origen |
|---|---|---|
| I1 | Justificar lo que NO se hizo en ambos retos | C2, p.4 "no esperamos que implementes todas" |
| I2 | Todo número con respaldo (medición propia o fuente citada con fecha); lo no verificable se marca | C3 + regla del encargo |
| I3 | Defendible: nada que no se pueda explicar; uso de IA no reemplaza criterio | p.11 |
| I4 | Regulación vigente y propuestas legales (sin spoofing ni contacto sin consentimiento) | p.4 + regla del encargo |
| I5 | Pruebas deterministas: sin intermitencia | p.7 "mismo resultado al repetirlas" |
| I6 | Separación clara implementado vs propuesto | E9 |
| I7 | Priorizar bajo tiempo limitado (7-9 h) y justificar el corte | p.1, p.11 |
| I8 | Mentalidad de producto y orientación a resultados | p.12-13 |
| I9 | Seguridad y calidad del software (validación de entrada, secretos fuera del repo) | p.13 |
| I10 | La pregunta final no debe basarse en suposiciones: fijar una métrica base medible | p.12 |

## 2. Matriz de trazabilidad

Estado: `[ ]` pendiente, `[x]` cumplido y verificado. Se actualiza en cada iteración (ver también `STATE.md`).

| Requisito(s) | Dónde se cumple | Estado |
|---|---|---|
| R1-R11, R12-R22 | `docs/reto1-estrategia-contactabilidad.md` (+ PDF, + `docs/research/reto1/*`) | [x] |
| R23 | §13 (última sección) del mismo documento, ≈400 palabras, métrica base M3 | [x] |
| R24, R25 | `src/engine/dispatch.ts`, `src/providers/simulator/simulator.ts` | [x] |
| R26-R30 | `src/engine/agents.ts`, `src/http/server.ts`, `web/src/AgentsAdmin.jsx` | [x] |
| R31, R32 | `src/engine/dispatch.ts` (`ingestProviderEvent`), `POST /api/simulate/call`, tabla `calls` | [x] |
| R33-R39 | `src/engine/dispatch.ts`, `claims.ts`, `src/realtime/gateway.ts`, tabla `call_events` | [x] |
| R40-R43 | `docs/decisiones/ADR-003-ciclo-de-vida.md`, `src/engine/engine.ts` (sweeper), `test/lifecycle.test.ts` | [x] |
| R44-R49, T1 | `src/engine/claims.ts` (UPDATE atómico), `001_init.sql` (índice único), `test/concurrency.test.ts` | [x] |
| R50-R54 | `web/src/Dashboard.jsx`, `src/engine/metrics.ts`, `GET /api/metrics`, README "Métricas del panel" | [x] |
| R55-R64 | `docs/decisiones/*`, `docs/arquitectura.md`, `docs/documentacion-tecnica.md` | [x] |
| T2 | `scripts/loadtest.ts`, `test/load.test.ts`, `docs/resultados/carga-500.md` | [x] |
| T3 | `test/lifecycle.test.ts` (escenario 3), `documentacion-tecnica.md` §3 | [x] |
| T4 | `test/latency.test.ts`, ADR-008 (+ desviaciones), `documentacion-tecnica.md` §4 | [x] |
| T5 | `test/webhooks.test.ts`, ADR-007 | [x] |
| T6 | `test/lifecycle.test.ts` (escenario 6), `documentacion-tecnica.md` §6 | [x] |
| E2, E12 | `README.md`, `docker-compose.yml` (no ejecutado), `.env.example`; verificado en Fase H (`docs/auditoria-final.md`) | [x] |
| E5 | `docs/arquitectura.md` + `docs/arquitectura.svg` | [x] |
| E7-E11 | `README.md` + `docs/documentacion-tecnica.md` | [x] |
| E13 | Historial git (commits por unidad, con trailers) | [x] |
| D1-D8 | `docs/defensa/*` | [x] |
| C1-C5, I1-I10 | Revisión transversal en Fase H | [x] |

## 3. Ambigüedades y supuesto elegido

| # | Ambigüedad | Supuesto |
|---|---|---|
| A1 | "Contesta" vs "acepta/reclama" | En el simulador, "contestar" = el agente acepta en el panel; se registra como `claim`. |
| A2 | Si "rechazar" saca al agente de la llamada | Sí, solo para esa llamada; la llamada sigue sonando a los demás. Si todos rechazan, la llamada vuelve a `QUEUED` (sin reofrecerse a quien rechazó) y vence como `NO_ANSWER` si nadie la toma. |
| A3 | Cuánto timbra | 30 s por defecto, configurable por `.env` (los tests usan reloj falso). |
| A4 | Qué es "tiempo de conexión desde el proveedor simulado" | Tiempo que tarda el proveedor simulado en conectar el audio entre la asignación y el evento `bridged` (`provider_connect_ms`, configurable). Además se mide aparte la latencia del webhook (recibido − ocurrido en el proveedor). |
| A5 | Un agente en dos llamadas a la vez | No: un agente solo recibe una llamada simultánea (si está `AVAILABLE`). Al sonar pasa a reservado en memoria lógica, ver ADR. |
| A6 | Elegibilidad | Campaña asociada + producto/vertical compatible + estado `AVAILABLE`. (Un agente cuyo WebSocket se cae sigue `AVAILABLE` durante la gracia de 5 s; si no reconecta pasa a `DISCONNECTED` y se le cancelan los intentos.) |
| A7 | Autenticación | Fuera del alcance del MVP (se documenta como mejora de producción). |
| A8 | "Dashboard de agentes" | Vista de agente (simula una softphone): ve llamadas entrantes y pulsa aceptar/rechazar; además hay un panel de monitoreo global. |
| A9 | Qué pasa con llamadas encoladas sin agentes | Cola con tiempo máximo (por defecto 20 s) y luego `NO_ANSWER` con propuesta de callback (no se implementa telefonía de callback). |
| A10 | Webhook = ingreso de llamada | El simulador envía `POST /webhooks/simulator` (evento `incoming`) con un `eventId`; reenvíos del mismo ID se descartan (200 `{duplicate:true}`). |
| A11 | Cifras de mercado (precios, tasas) | Solo con fuente y fecha de consulta; si no, "orden de magnitud no verificado". |
| A12 | Máquina de pruebas de carga | Se usa el entorno de ejecución disponible (Linux arm64, 4 vCPU, ~3.9 GB RAM) y se documenta tal cual. |

## 4. Estimación de tiempo y priorización (7-9 h de referencia)

| Prioridad | Bloque | Horas aprox. | Corte |
|---|---|---|---|
| Indispensable | Motor + asignación única + pruebas T1, T5, T6, T3 | 3.0 | Nunca se recorta |
| Indispensable | Panel en tiempo real con métricas mínimas | 1.5 | Se recorta estilo, no datos |
| Indispensable | Documento Reto 1 con pregunta final | 2.0 | Se recorta profundidad de proveedores secundarios |
| Indispensable | README, docs técnicas, diagrama | 1.0 | - |
| Importante | Carga de 500 llamadas con números reales (T2) | 0.5 | - |
| Extra | Métricas propias (p95, tasa de reclamos perdidos, salud de WS) | 0.5 | Se cortan primero si falta tiempo |
| Extra | Redis / multi-instancia real | 0 | Se documenta como propuesta, no se implementa |
| Extra | Autenticación, SMS/branded calling real | 0 | Propuesta |

Regla de corte: si el tiempo se agota, se conserva todo lo "Indispensable", se documenta lo no hecho en "implementado vs propuesto".

## 5. GATE A

Revisión: cada párrafo de las 13 páginas está cubierto por algún ID (introducción p.1-2 → contexto, sin requisito propio; "Libertad tecnológica" p.10-11 → E8/I3; "Condiciones de entrega" p.11-12 → E2, E9-E14; "Qué buscamos" p.12-13 → C1-C5, I8). No hay ítems huérfanos.
