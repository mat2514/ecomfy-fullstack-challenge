# ADR-001 — Stack tecnológico

**Estado**: aceptada · **Fecha**: 2026-11-29

## Contexto
MVP de 7-9 h, defendible por una sola persona, que debe levantarse con un comando y probar concurrencia real contra una base de datos.

## Opciones
| Capa | Opción A (elegida) | Opción B | Por qué A |
|---|---|---|---|
| Lenguaje | TypeScript sobre Node 22 | Go, Python | Un solo lenguaje front/back, tipos para estados y eventos, ecosistema `ws`/`pg`; es la hipótesis inicial del encargo |
| HTTP | Fastify | NestJS, Express | Fastify: rápido, validación nativa, poco "mágico"; NestJS agrega capas (DI, decoradores) difíciles de defender en 30 min |
| Base | PostgreSQL | MySQL, SQLite | UPDATE condicional atómico + restricciones parciales únicas + `RETURNING` (ADR-004) |
| Acceso a datos | `pg` + SQL explícito | ORM (Prisma, Drizzle) | La garantía de concurrencia ES una sentencia SQL; escribirla a mano evita que un ORM la oculte |
| Tiempo real | `ws` (WebSocket) | Socket.IO, SSE | SSE es solo servidor→cliente y Socket.IO añade dependencia y protocolo propio sin necesitarlo |
| Frontend | React + Vite | Vue, HTML plano | Hipótesis inicial; componentes para panel y vista de agente; build estático servido por la API |
| Pruebas | Vitest | Jest | Rápido, TypeScript nativo, soporte de fake timers |
| Carga | Script Node propio | k6, autocannon | Un script propio comparte el arnés de invariantes con las pruebas |
| Contenedores | Docker Compose (Postgres + app) | Solo scripts | Un comando para el revisor |
| Pruebas sin Docker | `embedded-postgres` (binarios reales de PostgreSQL vía npm) | SQLite/pg-mem | Prueba contra **PostgreSQL real**, no un simulador de SQL; las garantías de bloqueo y re-evaluación del WHERE son específicas de Postgres |

## Decisión
Stack de la columna A.

## Consecuencias
- `npm test` funciona sin Docker (Postgres embebido) y con Docker (`DATABASE_URL`).
- Una dependencia curiosa (`embedded-postgres`) solo en pruebas/desarrollo; en el contenedor se usa la imagen oficial `postgres`.

## Qué se decidió NO hacer
- Sin ORM, sin NestJS, sin Redis, sin microservicios.
