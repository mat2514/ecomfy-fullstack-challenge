# Prueba de carga: 500 llamadas concurrentes, 100 agentes

Generado por `npm run loadtest` el 2026-11-29T22:32:06.697Z. Máquina: 4x unknown, 4.1 GB RAM, Linux 6.8.0-149-generic arm64, Node v22.23.5.

> PostgreSQL embebido en la MISMA máquina que el generador de carga y el motor; pool de 30 conexiones; sin red real.

| Corrida | Tiempo total (ms) | Llamadas/s | COMPLETED | Ganadores | Reclamos enviados | Perdidos (ALREADY_TAKEN) | Asignación p50/p95/p99 (ms) | Ingesta p95 (ms) |
|---|---|---|---|---|---|---|---|---|
| 1 | 1990 | 251.3 | 500 | 500 | 12664 | 12164 | 1095/1791/1849 | 157 |
| 2 | 2055 | 243.3 | 500 | 500 | 13384 | 12884 | 1069/1835/1910 | 124 |
| 3 | 1932 | 258.8 | 500 | 500 | 13323 | 12823 | 995/1792/1866 | 113 |

Invariantes verificados al terminar cada corrida: 0 llamadas con más de un ganador, 0 agentes con más de una llamada activa, ningún intento "sonando" en llamadas terminadas.
