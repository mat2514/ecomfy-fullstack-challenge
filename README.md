# Ecomfy · Prueba técnica Fullstack — Reto 1 y Reto 2

Autor: Matías Palacio Gómez. Idioma de documentación: español; identificadores de código en inglés.

| Entregable | Dónde |
|---|---|
| **Reto 1** — estrategia de contactabilidad (la pregunta final es la última sección) | [`docs/reto1-estrategia-contactabilidad.md`](docs/reto1-estrategia-contactabilidad.md) y [PDF](docs/reto1-estrategia-contactabilidad.pdf) |
| **Reto 2** — MVP de distribución de llamadas con simulador | este repositorio (`src/`, `web/`, `test/`) |
| Arquitectura y diagramas | [`docs/arquitectura.md`](docs/arquitectura.md), [`docs/arquitectura.svg`](docs/arquitectura.svg) |
| Decisiones técnicas (ADR) | [`docs/decisiones/`](docs/decisiones) |
| Resultados medidos (carga, repeticiones) | [`docs/resultados/`](docs/resultados) |
| Investigación con fuentes | [`docs/research/`](docs/research) |
| Guía para defender la entrega | [`docs/defensa/`](docs/defensa) |

## Qué hace el Reto 2

Simula el flujo entrante de un call center de seguros: entra una llamada de un prospecto, el sistema identifica a los agentes **elegibles** (campaña + producto) y **disponibles**, la hace sonar a todos a la vez, el **primero que la reclama gana** y a los demás se les cancela el intento y reciben "ya fue tomada". No hay telefonía real: un `SimulatorProvider` implementa el puerto `TelephonyProvider` y emula al proveedor (webhooks de entrada, puente, colgado).

**Garantía de asignación única:** vive en el backend, en PostgreSQL. La llamada solo pasa de `RINGING` a `ASSIGNED` con un `UPDATE ... WHERE status='RINGING'` atómico (solo una transacción lo ve cumplirse), y un índice único parcial (`UNIQUE(call_id) WHERE state='WON'`) impide un segundo ganador aunque el código fallara. Detalle en [ADR-004](docs/decisiones/ADR-004-asignacion-unica.md).

## Ejecutar desde un clon limpio

Requisitos: **Node.js ≥ 22** y npm. Docker es opcional.

### Opción A — sin Docker (probada)
```bash
npm install
npm run start:local
```
Levanta un PostgreSQL 17 real embebido (binarios descargados por npm, datos en `.pgdata/`), aplica las migraciones, compila el panel, carga datos de demo (3 campañas, 5 agentes) y sirve todo en **http://localhost:3000**.

- Panel en vivo: http://localhost:3000
- Agentes y campañas (CRUD): http://localhost:3000/#/agents
- Vista de agente (abra varias pestañas, una por agente): http://localhost:3000/#/agent

Demo rápida: en 2–3 pestañas de "Vista de agente" elija agentes distintos y pulse *Disponible*; en el panel use *Simular llamada(s)*; acepte en una pestaña y vea cómo las demás reciben "tomada por otro".

### Opción B — Docker Compose
```bash
docker compose up --build
```
Levanta PostgreSQL 17 y la aplicación en http://localhost:3000 (los datos de demo se cargan con `npm run seed` en otra terminal). **Nota honesta:** el entorno donde se desarrolló no tenía Docker, así que este camino se escribió pero **no se ejecutó**; la opción A sí está probada.

### Opción C — PostgreSQL propio
```bash
cp .env.example .env        # ajuste DATABASE_URL
npm install && npm run build:web && npm start
npm run seed                # opcional
```

## Pruebas (un solo comando)
```bash
npm test
```
Corre 22 pruebas contra un PostgreSQL real embebido (una base por archivo, sin Docker). Cubren los 6 escenarios obligatorios:

| # | Escenario | Archivo |
|---|---|---|
| 1 | Aceptaciones simultáneas: 15 agentes reclaman a la vez, **100 iteraciones**, exactamente 1 ganador en cada una; el índice único rechaza un segundo ganador; reclamo vs rechazo vs colgado | `test/concurrency.test.ts` |
| 2 | 500 llamadas concurrentes con 100 agentes autónomos, invariantes verificados | `test/load.test.ts` |
| 3 | Desconexión de agente (antes y después de aceptar), reconexión dentro de la gracia, pasar a "ocupado" sonando | `test/lifecycle.test.ts` |
| 4 | Marcas de tiempo ordenadas y latencias derivadas (asignación, timbre, conexión, notificación→ack) | `test/latency.test.ts` |
| 5 | Webhooks duplicados: 20 entregas simultáneas del mismo evento → 1 llamada; mismo ID de llamada con otro ID de evento; por HTTP | `test/webhooks.test.ts` |
| 6 | Sin agentes disponibles: cola, vencimiento a `NO_ANSWER`, agente que aparece mientras espera, todos rechazan | `test/lifecycle.test.ts` |

Además: `npm run test:repeat` ejecuta la suite completa 10 veces seguidas ([resultado](docs/resultados/repeticion-suite.md): 10/10), y `npm run loadtest` repite la prueba de carga y guarda los números ([resultado](docs/resultados/carga-500.md)). `test/helpers/invariants.ts` define los invariantes que deben cumplirse siempre (un ganador por llamada, un agente con una sola llamada activa, nada "sonando" en llamadas terminadas).

**Qué demuestran y qué no.** Demuestran la asignación única, la idempotencia y el ciclo de vida del motor contra PostgreSQL real, con carga concurrente en una sola máquina. No demuestran: comportamiento con varias instancias del servidor, latencia de red real, ni telefonía real (no hay).

### Carga medida (500 llamadas simultáneas, 100 agentes)
En 3 corridas, el 100 % de las llamadas terminó `COMPLETED`, con 500 ganadores y 0 duplicados; tiempo total ≈ 1.9–2.1 s. Máquina, comando y valores exactos (percentiles de asignación incluidos) en [`docs/resultados/carga-500.md`](docs/resultados/carga-500.md). Es una prueba en **una sola máquina** (generador, servidor y PostgreSQL juntos): sirve para verificar corrección bajo concurrencia, no como capacidad de producción.

**Límite de diseño que esta prueba deja ver:** con *ring-all* cada llamada reserva a todos los agentes libres elegibles mientras suena, así que el despacho de llamadas simultáneas se va serializando (la asignación p50 ronda 1 s con 500 llamadas a la vez). Es el costo de cumplir "suena a todos a la vez" con un agente que solo atiende una llamada.

## Stack y por qué
Node 22 + TypeScript, Fastify, `pg` con SQL directo, `zod`, `ws`, React + Vite, Vitest, PostgreSQL 17. Justificación y alternativas descartadas en [ADR-001](docs/decisiones/ADR-001-stack.md). Decisiones clave: **PostgreSQL como única fuente de verdad** y **sin Redis** en el MVP ([ADR-002](docs/decisiones/ADR-002-postgres-fuente-de-verdad.md)): la exclusión mutua la da la base, no un bus; el bus es una interfaz (`EventBus`) lista para sustituirse por Redis/LISTEN-NOTIFY al escalar a varias instancias.

## API (resumen)
| Método y ruta | Qué hace |
|---|---|
| `GET/POST /api/agents`, `GET/PATCH/DELETE /api/agents/:id` | CRUD de agentes (campañas y productos incluidos) |
| `PUT /api/agents/:id/status` `{status: disponible\|ocupado\|desconectado}` | Estado del agente |
| `GET/POST /api/campaigns`, `GET /api/products` | Campañas y verticales (`AUTO, HEALTH, LIFE, MEDICARE, HOME`) |
| `POST /webhooks/simulator` | Webhook del proveedor simulado: `incoming`, `bridged`, `hangup`. Idempotente por `eventId`; un duplicado responde **200** `{duplicate:true}` |
| `POST /api/simulate/call` `{campaign, product}` | Atajo de demo: genera un `incoming` con IDs nuevos |
| `POST /api/agents/:id/calls/:callId/claim` | Reclamar. **200** gana · **409** `ALREADY_TAKEN`/no ofertada · **410** expirada |
| `POST /api/agents/:id/calls/:callId/reject` · `/end` | Rechazar · finalizar llamada |
| `GET /api/calls`, `GET /api/calls/:id` | Llamadas; el detalle incluye intentos y todos los eventos con marca de tiempo |
| `GET /api/metrics` | Métricas del panel |
| `WS /ws/agent?agentId=…` | Ofertas en tiempo real; `snapshot` al conectar; el cliente envía `{type:'ack', callId}` |
| `WS /ws/monitor` | Panel: `snapshot` y luego `update` agrupados cada `MONITOR_FLUSH_MS` |

## Ciclo de vida (resumen; completo en [ADR-003](docs/decisiones/ADR-003-ciclo-de-vida.md))
Llamada: `RECEIVED → QUEUED / RINGING → ASSIGNED → IN_PROGRESS → COMPLETED`, y terminales `NO_ANSWER` (sin agentes en `QUEUE_MAX_WAIT_MS` o sin contestar en `RING_TIMEOUT_MS`), `ABANDONED` (el prospecto cuelga antes de ser asignada) y `FAILED` (el agente ganador se cae o falla el puente; queda `needs_callback`). Agente: `DISCONNECTED / AVAILABLE / RINGING / BUSY / WRAP_UP`; tras colgar pasa `WRAP_UP_MS` en pausa y vuelve a disponible. Un agente suena para **una sola llamada a la vez** (reserva atómica). Variables en [`.env.example`](.env.example).

## Métricas del panel
Pedidas: entrantes, en distribución, asignadas, sin respuesta, agentes disponibles/ocupados, tiempo promedio de asignación, y por llamada/agente los campos del enunciado. **Propias** (con justificación): percentiles p50/p95/p99 (el promedio esconde las colas), tasa de reclamos perdidos (mide cuánto compiten los agentes y cuánto trabajo se descarta), edad de la llamada más antigua en cola (detecta falta de agentes antes de que venzan), latencia notificación→confirmación (detecta clientes de agente lentos o caídos), webhooks duplicados descartados (salud del proveedor), desconexiones de agentes y llamadas que requieren devolución.

## Implementado vs propuesto
| Implementado y probado | Propuesto, no implementado |
|---|---|
| Asignación única en PostgreSQL, idempotencia de webhooks, ciclo de vida completo, sweeper de plazos | Varias instancias del servidor (bus Redis o LISTEN/NOTIFY, sweeper con líder o `SKIP LOCKED` ya preparado) |
| WebSocket con heartbeat, ack, snapshot al conectar y reconexión del cliente | Replay de eventos por cursor; autenticación y autorización de agentes y del panel |
| Panel en vivo, vista de agente, CRUD de agentes/campañas | Adaptadores reales (Twilio/Telnyx) detrás del puerto `TelephonyProvider` (mapeo en ADR-005) |
| Simulador de proveedor, pruebas de concurrencia, carga y repetición | Reasignación automática si el agente se cae tras aceptar (hoy: `FAILED` + `needs_callback`), colas por prioridad, enrutamiento por habilidades/peso |
| Docker Compose (escrito, no ejecutado) | Retención/archivado de `call_events` y `webhook_events` (`DEDUP_RETENTION_DAYS` documentado), métricas Prometheus, trazas |

## Supuestos
- Un agente atiende **una** llamada a la vez; "elegible" = asociado a la campaña **y** al producto de la llamada.
- El plazo de timbre (30 s), la espera máxima en cola (20 s), la gracia de desconexión (5 s), la gracia tras aceptar (15 s) y el wrap-up (3 s) son valores por defecto razonables, configurables; no vienen del enunciado.
- La llamada que nadie contesta o abandona queda marcada `needs_callback` (devolver la llamada); no hay lógica de devolución automática.
- Sin autenticación: el `agentId` en la URL identifica al agente. Es una simplificación explícita del MVP.
- Detalle y alternativas en [`docs/analisis/00-enunciado-desglosado.md`](docs/analisis/00-enunciado-desglosado.md) (ambigüedades A1–A12).

## Herramientas de IA utilizadas
Este proyecto se desarrolló con **Claude (Anthropic)** como agente de trabajo, orquestado a partir de un prompt de fases escrito por el autor (análisis, investigación, diseño/ADR, implementación, pruebas, documentos, auditoría). Claude investigó con búsqueda web, escribió el código, las pruebas y los documentos, y ejecutó las pruebas en una máquina virtual local. Los commits llevan el trailer `Co-Authored-By` de Claude. El autor revisa, ejecuta y debe poder explicar cada decisión (ver `docs/defensa/`). Las cifras de rendimiento salen de ejecuciones reales (comandos y máquina en `docs/resultados/`); los datos externos del Reto 1 llevan fuente y fecha.

## Limitaciones conocidas
- Una sola instancia del servidor: el sweeper y el bus son en proceso.
- Sin autenticación; sin límite de tasa en la API.
- `docker-compose.yml` no se ejecutó en el entorno de desarrollo.
- La prueba de carga corre todo en una máquina; la latencia de red real no está medida.
- Con *ring-all* el despacho de llamadas simultáneas se serializa (ver arriba).
- El estado final de dos puntos regulatorios del Reto 1 (regla FCC de revocación de consentimiento; horarios de Maryland) quedó marcado como **PENDIENTE: confirmar con cliente**.

## Estructura
```
src/            motor (engine/), dominio, db (migraciones SQL), realtime (gateway WS), http, providers/simulator
web/            panel React (Vite)
test/           pruebas (Vitest) y helpers (arnés, invariantes, carga)
scripts/        local (PG embebido), seed, loadtest, repeat-tests
docs/           reto1, arquitectura, ADR, análisis, investigación, resultados, defensa
```
