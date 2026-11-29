# 05 — Escalabilidad: de 1 a N instancias

Fecha de consulta: 2026-11-29.

## Qué cambia al pasar de 1 a N instancias del servidor
1. **Estado en memoria deja de ser fiable**: cualquier dato que viva solo en un proceso (timers, conexiones WS, cachés) no lo ven las demás instancias. Por eso la verdad vive en PostgreSQL y los timers se reconstruyen desde la base (`ring_expires_at`).
2. **Difusión de eventos**: un evento generado en la instancia A debe llegar a los clientes conectados a la B. Opciones:
   | Opción | Pros | Contras |
   |---|---|---|
   | Redis pub/sub | Estándar, baja latencia; es lo que usa el adaptador de Socket.IO (Redis solo retransmite paquetes, no guarda claves) [F: https://socket.io/docs/v4/redis-adapter/] | Un componente más; pub/sub es fire-and-forget → combinar con replay desde BD |
   | PostgreSQL `LISTEN/NOTIFY` | Sin infraestructura extra; transaccional con el commit [CG] | Payload limitado (8000 bytes) y no escala a muy alto volumen [CG]; verificar con prueba propia |
   | Broker (NATS, Kafka, RabbitMQ) | Entrega duradera | Sobredimensionado para el MVP |
3. **Sticky sessions**: con Socket.IO siguen siendo necesarias aunque se use el adaptador Redis [F, misma fuente]. Con WebSocket puro la conexión es persistente a una instancia, y basta con un balanceador que soporte upgrade; no se necesita afinidad para las peticiones HTTP porque son sin estado.
4. **Timers de timbrado**: en multi-instancia un `setTimeout` local puede perderse si la instancia muere. Solución: un *sweeper* que cada pocos cientos de ms ejecuta `UPDATE calls SET status='NO_ANSWER' WHERE status IN ('RINGING','QUEUED') AND ring_expires_at < now() RETURNING ...`; cualquiera de las instancias puede ejecutarlo (el UPDATE es atómico, así que no hay doble transición).
5. **Cuellos de botella esperables**: (a) contención en la fila de la llamada (por diseño es 1 fila por llamada, no global); (b) la tabla `agents` si todas las llamadas compiten por los mismos agentes → reservas con UPDATE condicional y orden estable; (c) el pool de conexiones de Postgres; (d) fan-out de WebSocket al panel (agrupar/limitar frecuencia); (e) escritura de `call_events`.

## Decisión para el MVP
Una instancia de la API, PostgreSQL como fuente de verdad, difusión local en proceso **detrás de una interfaz `EventBus`** para poder sustituirla por Redis/`LISTEN/NOTIFY` sin tocar el motor. El sweeper por SQL ya es multi-instancia-safe. Redis **no** se incluye en el MVP (ADR-002): no es necesario para la corrección y añade un servicio a levantar.

## Cómo respondería la arquitectura a 500 llamadas concurrentes (T2)
- Cada llamada toca su propia fila → sin contención global.
- Las reservas de agentes serializan solo cuando dos llamadas compiten por el mismo agente; la que pierde pasa a cola.
- Con pocos agentes, la mayoría de llamadas esperan en cola hasta su máximo de espera y terminan `NO_ANSWER`: es el comportamiento diseñado, no un fallo. Los números reales se medirán y publicarán en `docs/resultados/` (no se anticipa ninguna cifra aquí).
