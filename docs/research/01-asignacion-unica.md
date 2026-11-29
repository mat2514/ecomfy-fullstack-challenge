# 01 — Asignación única bajo concurrencia

Fecha de consulta de fuentes: 2026-11-29. Convención: **[F]** = fuente citada, **[M]** = medición propia (ver `docs/resultados/`), **[CG]** = conocimiento general no verificado en esta investigación (se valida con prueba propia).

## Problema
Varios agentes pulsan "aceptar" casi a la vez sobre la misma llamada. Debe ganar exactamente uno (R44-R48, T1) y la garantía debe vivir en el backend.

## Alternativas comparadas

| # | Mecanismo | Cómo funciona | Ventajas | Riesgos | Cómo probarlo |
|---|---|---|---|---|---|
| 1 | `UPDATE ... WHERE status='RINGING' RETURNING` en PostgreSQL (READ COMMITTED) | Un solo statement condicional. Si otra transacción modificó la fila, el segundo UPDATE espera a que termine y **re-evalúa el WHERE** sobre la versión nueva; si ya no cumple, no actualiza ninguna fila. [F: PostgreSQL docs, *Transaction Isolation*, Read Committed — https://www.postgresql.org/docs/current/transaction-iso.html] | Atómico, sin locks de aplicación, el estado queda en la fuente de verdad (sobrevive a reinicios), una sola ida y vuelta | Solo protege filas que el statement actualiza; las condiciones complejas multi-fila son frágiles (los docs lo advierten) → mantener la condición en la **misma fila** | Barrera + `Promise.all` de N reclamos; contar filas afectadas = 1 |
| 2 | `SELECT ... FOR UPDATE SKIP LOCKED` | Cada consumidor toma una fila distinta no bloqueada | Excelente para colas donde cada worker toma **un trabajo distinto** | Los docs advierten que SKIP LOCKED da una vista inconsistente y es para tablas tipo cola [F: https://www.postgresql.org/docs/current/sql-select.html]. Aquí el problema es el opuesto: todos compiten por LA MISMA fila; con SKIP LOCKED los perdedores no verían la fila (no recibirían "ya tomada", sino "nada") | No aplica a este caso; sí sirve para workers que reclaman llamadas en cola |
| 3 | `SELECT ... FOR UPDATE` (bloqueo pesimista) + UPDATE | Bloquea la fila, lee, decide, actualiza | Fácil de razonar; permite lógica compleja | 2 round-trips, mantiene la transacción abierta más tiempo → más contención | Igual que (1) |
| 4 | Versionado optimista (`version` en la fila; `UPDATE ... WHERE id=$1 AND version=$2`) | El reclamante lee la versión y la usa en el UPDATE | Genérico | Requiere leer antes; reintentos innecesarios; para un solo cambio de estado es equivalente a (1) pero más largo | Igual |
| 5 | Redis `SET key NX PX` (lock) | Primer cliente en crear la clave gana | Muy rápido | El propio Redis documenta que con una sola instancia solo es correcto si se tolera una carrera ocasional; con réplicas asíncronas dos clientes pueden tener el lock tras una caída; recomienda fencing tokens [F: https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/]. Y la fuente de verdad seguiría siendo Postgres → dos sistemas que pueden divergir | Pruebas con caída de Redis |
| 6 | Redis Lua script atómico | Compara-y-asigna en un solo script | Atómico en una instancia | Mismas limitaciones de durabilidad/replicación; estado fuera de la base principal | Igual |
| 7 | Actor/cola serializada por llamada (un único procesador por `call_id`) | Todos los reclamos de una llamada pasan por una cola/mailbox y se procesan de a uno | Elimina carreras por construcción dentro de un proceso | En multi-instancia exige enrutar por clave (sharding/sticky) o un broker; más complejidad; en memoria se pierde al reiniciar | Pruebas de orden |

## Conclusión comparativa y recomendación
**Se elige (1): UPDATE condicional atómico en PostgreSQL** como garantía primaria.
- Cumple "sin depender solo de memoria" y "garantía en el backend".
- El ganador y el cambio de estado ocurren en el mismo statement: no hay ventana entre "comprobar" y "actuar".
- Los perdedores reciben 0 filas → se traduce a la respuesta "ya tomada".
- Se complementa con una restricción de base de datos como segunda red de seguridad: índice único parcial que impide dos intentos `WON` para la misma llamada (`UNIQUE (call_id) WHERE state='WON'`). Así, aunque un bug futuro saltara el UPDATE, la base rechaza el duplicado.
- Un actor en memoria NO se usa como garantía (alternativa 7): sirve para ordenar eventos en una instancia, no para exclusión entre instancias.

## Qué se decidió NO hacer
- **Redis como árbitro**: añade un segundo sistema con garantías más débiles que Postgres para este problema. Se reserva para pub/sub si hay multi-instancia (ver `05-escalabilidad.md`).
- **SKIP LOCKED en el reclamo**: inadecuado (ver tabla).
- **Aislamiento SERIALIZABLE**: innecesario aquí y obliga a reintentos por fallos de serialización.

## Riesgos residuales y mitigación
- La transacción que reclama también debe actualizar al agente ganador y los intentos; todo va en **una transacción**: o se registra todo o nada.
- Orden de bloqueos fijo (primero `calls`, luego `dispatch_attempts`, luego `agents`) para evitar deadlocks.
- Pruebas: barrera de arranque simultáneo, 100 iteraciones por ejecución, comprobación a nivel de base de datos (conteo de filas `WON` y de `winner_agent_id` por llamada).
