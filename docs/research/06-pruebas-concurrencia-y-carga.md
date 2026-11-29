# 06 — Pruebas de concurrencia deterministas y herramientas de carga

Fecha de consulta: 2026-11-29.

## Principios para pruebas deterministas
1. **Barrera de arranque**: todas las tareas se crean y esperan en una barrera (`Promise` compartida) y se liberan a la vez; no se usan `sleep` para "dar tiempo".
2. **`Promise.all` sobre N reclamos reales** contra el servicio con un pool de conexiones suficiente (≥N), de modo que las transacciones realmente se solapen en Postgres.
3. **Aserciones sobre el estado final en la base** (no solo sobre las respuestas): exactamente 1 fila `WON`, 1 `winner_agent_id`, N-1 intentos `LOST`, agentes en estados coherentes.
4. **Reloj inyectable (fake timers)** para timeouts: el motor recibe un `Clock`; las pruebas lo avanzan manualmente, sin depender del tiempo de pared.
5. **Sin reintentos para "hacer pasar"**: una prueba intermitente es un bug.
6. **Semillas fijas** para cualquier aleatoriedad.

## Herramientas de carga
| Herramienta | Notas |
|---|---|
| k6 | El ejecutor `constant-arrival-rate` mantiene una tasa fija de iteraciones sin importar lo que responda el sistema (modelo abierto) [F: https://grafana.com/docs/k6/latest/using-k6/scenarios/executors/constant-arrival-rate/]. Requiere instalar el binario |
| autocannon | Paquete npm; fácil en Node [CG] |
| Script propio en Node | Cero dependencias nuevas, mide exactamente las marcas de tiempo del dominio (entrada→asignación), reproducible con un comando |

**Decisión**: script propio en Node (`scripts/loadtest.ts`) porque (a) el entorno de ejecución no garantiza poder instalar binarios externos, (b) la métrica que importa (tiempo hasta asignación) no es la latencia HTTP, sino una marca de tiempo del dominio que el script lee de la API/BD. Se documenta k6 como alternativa para producción. Los resultados son los realmente medidos, con el comando exacto y las características de la máquina.

## Límites declarados
Una prueba local con simulador mide la lógica y la base de datos, **no** la latencia de red real, ni de telefonía, ni de navegadores reales.
