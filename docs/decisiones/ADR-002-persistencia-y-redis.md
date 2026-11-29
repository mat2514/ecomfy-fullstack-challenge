# ADR-002 — PostgreSQL como fuente de verdad; Redis fuera del MVP

**Estado**: aceptada · **Fecha**: 2026-11-29

## Contexto
Se necesitan persistencia, exclusión mutua y coordinación. El enunciado menciona Redis como referencia, no como obligación.

## Opciones
1. **Solo PostgreSQL** (estado, asignación atómica, eventos, deduplicación, sweeper de timeouts).
2. PostgreSQL + Redis (locks/pub-sub/estado efímero).
3. Solo memoria + persistencia asíncrona.

## Decisión
Opción 1. La investigación (`01`, `03`, `05`) muestra que:
- La asignación única es más fuerte en Postgres (UPDATE condicional atómico) que con un lock en Redis, cuya propia documentación advierte de carreras con réplicas/caídas.
- La deduplicación de webhooks con UNIQUE es duradera y válida entre instancias.
- Los timers se reconstruyen desde la base (`*_expires_at`) con un sweeper atómico.
- Redis solo aportaría pub/sub entre instancias, que el MVP no necesita (una instancia) y se aísla tras la interfaz `EventBus`.

## Consecuencias
- Cada reclamo cuesta ≥1 ida y vuelta a Postgres. Se mide en la prueba de carga y se documentan los límites.
- Escala vertical y de lectura primero; para multi-instancia se añade `EventBus` sobre Redis o `LISTEN/NOTIFY` (propuesta).

## Qué se decidió NO hacer
- No hay caché de estado en memoria con autoridad. Lo que está en memoria (conexiones WS, temporizadores de gracia) es **derivable o reintentable**.
