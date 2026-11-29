# 02 — Comunicación en tiempo real

Fecha de consulta: 2026-11-29.

## Alternativas
| Opción | Dirección | Reconexión | Entrega | Observaciones |
|---|---|---|---|---|
| WebSocket nativo (librería `ws` en Node) | Bidireccional | El `WebSocket` del navegador **no reconecta solo**: tras cerrarse hay que crear otro objeto, normalmente con backoff [F: MDN, https://developer.mozilla.org/en-US/docs/Web/API/WebSocket] | Lo que se implemente | Mínimas dependencias; control total; el cliente debe implementar reconexión y heartbeats |
| Socket.IO | Bidireccional | Reconexión automática | Por defecto **at-most-once**: un evento interrumpido por caída puede no llegar y el servidor no guarda búfer; para at-least-once servidor→cliente hay que construirlo (ID por evento, persistencia, offset al reconectar) [F: https://socket.io/docs/v4/delivery-guarantees/]. Soporta acks y reintentos del cliente | Con varias instancias necesita adaptador (Redis) **y** sticky sessions [F: https://socket.io/docs/v4/redis-adapter/] |
| Server-Sent Events (SSE) | Solo servidor→cliente | El navegador reconecta solo y envía `Last-Event-ID` [CG] | Entrega ordenada por conexión | Para aceptar/rechazar habría que usar HTTP POST aparte (válido, y de hecho útil: el reclamo es una petición con respuesta explícita) |
| Long polling | — | — | — | Latencia y carga mayores; descartado |

## Decisión: WebSocket (`ws`) para notificaciones + HTTP REST para comandos críticos
- **Los reclamos ("aceptar") van por HTTP POST**, no por el socket: tienen respuesta explícita (ganó / ya tomada / expirada), idempotencia natural y se pueden probar sin WebSocket. El WebSocket se usa para **empujar** eventos (llamada sonando, cancelada, asignada, métricas).
  - Alternativa considerada: aceptar por el socket con ack. Se descarta porque un socket caído justo tras aceptar no sabría si ganó; con HTTP el resultado queda en la base y se consulta con `GET /calls/:id`.
- **Heartbeats**: ping/pong del protocolo WebSocket cada N s; si no hay pong en M s el servidor marca la conexión como caída (agente → `DISCONNECTED` tras la ventana de gracia, ver ADR de ciclo de vida).
- **Orden y recuperación**: cada evento difundido lleva `seq` monotónico (el `id` de `call_events`). Al reconectar el cliente envía `lastSeq` y el servidor reenvía los eventos perdidos desde la base de datos (patrón recomendado por la propia documentación de Socket.IO para at-least-once servidor→cliente). Además, el cliente puede refrescar el estado completo con `GET /state` (snapshot).
- **Por qué `ws` y no Socket.IO**: menos magia, menos dependencias y, sobre todo, defendible: cada pieza (heartbeat, reconexión, replay) está escrita y probada, y no se depende de un adaptador + sticky sessions para escalar; la escalabilidad se resuelve con pub/sub de Postgres/Redis (ver `05`).

## Qué NO se hizo
- No se implementa un broker de mensajes ni QoS por mensaje: el replay desde `call_events` cubre la pérdida de eventos.
- No se usa SSE aunque sería válido para el panel de solo lectura: se prefiere un único canal para agente y panel.
