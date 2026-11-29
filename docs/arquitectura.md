# Arquitectura (Reto 2)

> **Implementado** salvo donde se indique "(propuesta)". Imagen exportada: [`arquitectura.svg`](arquitectura.svg).

## 1. Componentes

```mermaid
flowchart LR
  subgraph Cliente["Navegador (React + Vite)"]
    AG["Vista de agente<br/>(softphone simulada)"]
    MON["Panel de monitoreo<br/>(tiempo real)"]
    SIMUI["Controles del simulador"]
  end

  subgraph API["API Node/TS (Fastify)"]
    REST["REST: agentes, llamadas,<br/>claim/reject/end, métricas"]
    WH["Webhook de proveedor<br/>POST /api/webhooks/:provider"]
    WS["Gateway WebSocket (ws)<br/>heartbeat, snapshot al conectar, ack"]
    ENG["Motor de distribución<br/>(dominio)"]
    SW["Sweeper de timeouts<br/>(SQL atómico)"]
    BUS["EventBus (en proceso)<br/>propuesta: Redis/NOTIFY"]
  end

  subgraph Prov["Proveedor de telefonía"]
    PORT["Puerto TelephonyProvider"]
    SIM["Adaptador Simulador<br/>(implementado)"]
    TW["Adaptador Twilio/Telnyx<br/>(propuesta)"]
  end

  DB[("PostgreSQL<br/>fuente de verdad")]

  SIMUI -->|HTTP| REST
  AG -->|HTTP claim/reject/end| REST
  AG <-->|WS| WS
  MON <-->|WS| WS
  SIM -->|webhook (incluye duplicados)| WH
  WH --> ENG
  REST --> ENG
  SW --> ENG
  ENG -->|SQL transaccional| DB
  ENG --> BUS --> WS
  ENG -->|ringAgents / cancelRing / bridge| PORT
  PORT --- SIM
  PORT -.- TW
```

## 2. Flujo de una llamada entrante

```mermaid
sequenceDiagram
  participant P as Prospecto (simulador)
  participant W as Webhook
  participant E as Motor
  participant D as PostgreSQL
  participant A1 as Agente 1
  participant A2 as Agente 2
  P->>W: incoming (provider_event_id)
  W->>D: INSERT webhook_events ON CONFLICT DO NOTHING + INSERT calls
  alt duplicado
    W-->>P: 200 {duplicate:true} (sin efectos)
  else nuevo
    W->>E: dispatch(call)
    E->>D: elegibles + reserva atómica de agentes (UPDATE ... WHERE status='AVAILABLE')
    E-->>A1: ws call.ringing
    E-->>A2: ws call.ringing
    A1->>E: POST claim
    A2->>E: POST claim (casi simultáneo)
    E->>D: UPDATE calls SET ASSIGNED ... WHERE status='RINGING' RETURNING
    D-->>E: 1 fila (A1) / 0 filas (A2)
    E-->>A1: 200 WON
    E-->>A2: 409 ALREADY_TAKEN
    E-->>A2: ws call.taken (cancela el intento)
    E-->>A1: ws call.assigned
    E->>D: commit eventos y estados
  end
```

## 3. Modelo de datos (PostgreSQL)

```mermaid
erDiagram
  agents ||--o{ agent_campaigns : "atiende"
  agents ||--o{ agent_products : "atiende"
  campaigns ||--o{ agent_campaigns : ""
  calls ||--o{ dispatch_attempts : "ofrece"
  agents ||--o{ dispatch_attempts : "recibe"
  calls ||--o{ call_events : "registra"
  agents {
    uuid id PK
    text name
    text status "DISCONNECTED|AVAILABLE|RINGING|BUSY|WRAP_UP"
    uuid current_call_id
    timestamptz available_at "fin de WRAP_UP"
    int calls_received
    int calls_accepted
  }
  calls {
    uuid id PK "Call ID"
    text provider
    text provider_call_id "UNIQUE con provider"
    text from_number
    text campaign_id
    text product
    text status
    timestamptz provider_occurred_at
    timestamptz received_at
    timestamptz first_ring_at
    timestamptz ring_expires_at
    timestamptz queue_expires_at
    uuid winner_agent_id
    timestamptz assigned_at
    timestamptz bridged_at
    timestamptz ended_at
    text end_reason
    bool needs_callback
  }
  dispatch_attempts {
    uuid id PK
    uuid call_id FK
    uuid agent_id FK
    text state "RINGING|WON|LOST|REJECTED|CANCELLED"
    timestamptz notified_at
    timestamptz acked_at
    timestamptz claim_attempted_at
    timestamptz resolved_at
    text resolution_reason
  }
  call_events {
    bigint id PK "seq monotónico"
    uuid call_id FK
    uuid agent_id
    text type
    jsonb payload
    timestamptz occurred_at
  }
  webhook_events {
    text provider PK
    text provider_event_id PK
    timestamptz received_at
  }
```

Restricciones clave: `UNIQUE(provider, provider_call_id)` en `calls`; `UNIQUE(provider, provider_event_id)` en `webhook_events`; `UNIQUE(call_id, agent_id)` y **índice único parcial** `(call_id) WHERE state='WON'` en `dispatch_attempts`; `CHECK` de estados válidos.

## 4. Contrato de API REST (resumen)

| Método y ruta | Cuerpo | Respuestas |
|---|---|---|
| `POST /api/agents` | `{name, campaigns[], products[]}` | 201 agente |
| `GET /api/agents` | — | 200 lista con contadores |
| `PATCH /api/agents/:id` | `{name?, campaigns?, products?}` | 200 |
| `POST /api/agents/:id/status` | `{status: 'AVAILABLE'|'BUSY'|'DISCONNECTED'}` | 200 / 409 si está en llamada |
| `GET /api/campaigns`, `POST /api/campaigns` | `{id, name}` | 200/201 |
| `POST /api/webhooks/:provider` | evento normalizado (ver ADR-005) | 200 `{duplicate:boolean, callId}` |
| `POST /api/simulator/calls` | `{campaignId, product, fromNumber?, duplicate?:boolean, callDurationMs?}` | 202 (envía webhook al sistema; con `duplicate` lo envía dos veces) |
| `POST /api/simulator/calls/:id/hangup` | — | 202 (el prospecto cuelga) |
| `POST /api/calls/:id/claim` | `{agentId}` | 200 `WON` · 409 `ALREADY_TAKEN` · 410 `EXPIRED` · 403 `NOT_OFFERED` |
| `POST /api/calls/:id/reject` | `{agentId}` | 200 |
| `POST /api/calls/:id/end` | `{agentId}` | 200 |
| `GET /api/calls`, `GET /api/calls/:id` | — | lista / detalle con eventos y marcas |
| `GET /api/metrics` | — | indicadores generales y avanzados |
| `GET /api/state` | — | snapshot completo (agentes, llamadas recientes, métricas) |
| `GET /health` | — | 200 |

Errores: JSON `{error:{code, message}}`; entrada validada (zod); sin trazas internas en la respuesta.

## 5. Contrato de eventos WebSocket

Servidor → cliente: `{seq, type, ts, data}`

| `type` | Destinatario | `data` |
|---|---|---|
| `snapshot` | al conectar/reanudar | estado completo relevante |
| `call.ringing` | agentes elegibles | `{callId, campaignId, product, fromNumber, expiresAt}` |
| `call.taken` | agentes perdedores | `{callId, winnerAgentId}` — "ya fue tomada", el intento se cancela |
| `call.assigned` | ganador y monitor | `{callId, agentId, assignmentMs}` |
| `call.cancelled` | agentes con intento | `{callId, reason}` (`caller_hangup`, `expired`, `disconnect`) |
| `call.updated` | monitor | llamada con estado y tiempos |
| `agent.updated` | monitor | agente con estado y contadores |
| `metrics` | monitor (≤ 4/s) | métricas agregadas |

Cliente → servidor: `{type:'ack', callId}` (el pong del heartbeat lo contesta el protocolo WS). **No hay `resume`/replay**: al reconectar el servidor envía un `snapshot` con el estado real del agente y sus ofertas vigentes.

## 6. Garantías y límites
- **Fuente de verdad**: PostgreSQL. La memoria solo contiene conexiones WS y temporizadores de gracia, reconstruibles.
- **Sweeper**: cada `SWEEP_INTERVAL_MS` (250 ms) ejecuta UPDATEs atómicos para vencer llamadas, finalizar `WRAP_UP` y desconectar agentes sin latido; funciona con varias instancias sin coordinación adicional.
- **Arranque**: al iniciar, los agentes `AVAILABLE|RINGING` pasan a `DISCONNECTED` (no hay sockets), sus intentos se cancelan y las llamadas activas se reevalúan por el sweeper.

## 7. Revisión adversarial del diseño (Gate C)
Intenté romper el diseño buscando carreras; cada objeción y su resolución:

| # | Objeción | Resolución |
|---|---|---|
| 1 | Dos reclamos simultáneos | UPDATE condicional (ADR-004) + índice único parcial |
| 2 | Reclamo y vencimiento por timeout a la vez | Ambos son UPDATE condicionales sobre la **misma fila** con `status='RINGING'`: gana el primero; el otro obtiene 0 filas y se traduce a `ALREADY_TAKEN`/`EXPIRED`. Resultado único y determinista |
| 3 | Reclamo y colgado del prospecto a la vez | `hangup` hace `UPDATE ... WHERE status IN ('RINGING','QUEUED')`; si ya está `ASSIGNED` pasa a `COMPLETED`. Cualquier orden deja un estado válido de la tabla de transiciones |
| 4 | Un agente cambia a `BUSY`/`DISCONNECTED` entre el cálculo de elegibles y la reserva | La reserva es `UPDATE ... WHERE status='AVAILABLE'`: los no disponibles no se reservan |
| 5 | Un agente reservado intenta pasar a `DISCONNECTED` a mano | La transición cancela sus intentos en la misma transacción y recalcula la llamada (puede volver a `QUEUED`) |
| 6 | Rechazo y reclamo de otros a la vez | El rechazo es `UPDATE dispatch_attempts ... WHERE state='RINGING'`; cuenta de intentos activos se recalcula en la misma transacción |
| 7 | Webhook duplicado simultáneo | UNIQUE; el segundo espera el commit y obtiene 0 filas |
| 8 | Reinicio del servidor con llamadas sonando | Plazos en la base; sweeper al arrancar; agentes sin socket → `DISCONNECTED` |
| 9 | Pérdida de evento WS tras commit | Snapshot al reconectar (estado real + ofertas vigentes desde la base); no hay replay de eventos. El panel además recibe un `update` con el estado de las filas afectadas, no solo avisos. Limitación: un aviso perdido por un corte breve se recupera solo al reconectar |
| 10 | Cola: ¿a qué llamada se asigna un agente que queda libre? | FIFO por `received_at`; la selección usa `FOR UPDATE SKIP LOCKED` (aquí sí es el uso correcto: varios consumidores de una cola) y luego la reserva condicional |
| 11 | Agente con dos pestañas | Una conexión por agente: la nueva reemplaza a la anterior (la anterior recibe cierre `4001`) |
| 12 | Relojes | Plazos y marcas de tiempo usan el `Clock` inyectado en el motor (en producción, el reloj del servidor con NTP); permite pruebas deterministas con reloj manual. Con varias instancias habría que unificar la fuente de hora (p. ej. `now()` de PostgreSQL) — propuesta, no implementado |
| 13 | Entradas maliciosas | Validación con esquemas, límites de tamaño y de tasa en simulador, sin ejecutar SQL dinámico (consultas parametrizadas) |

Quedan sin resolver y documentados como limitaciones: ordenamiento total de eventos WS, reasignación tras caída posterior a aceptar, y multi-instancia real (solo diseñada).
