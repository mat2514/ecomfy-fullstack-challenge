# Auditoría final (Fase H) — 29-nov-2026

Hecha sobre un **clon limpio** del repositorio (`git clone` → `npm install` → `npm test` → `npm run start:local` → `npm run demo:race`), siguiendo solo el README.

| Comprobación | Resultado |
|---|---|
| `npm install && npm test` desde clon limpio | 22/22 pruebas verdes (≈3.4 s) |
| `npm run start:local` desde clon limpio | PostgreSQL embebido + migraciones + panel + seed (5 agentes); `/health` y `/` responden |
| `npm run demo:race` contra ese servidor | 3 rondas, siempre 1 ganador y el resto "ya tomada" |
| Suite repetida 10 veces | 10/10 OK (`docs/resultados/repeticion-suite.md`); en la primera tanda apareció 1 fallo intermitente real (57P01 del pool), corregido y repetido 12 + 10 veces |
| Carga 500 llamadas / 100 agentes (3 corridas) | 500/500 `COMPLETED`, 0 duplicados (`docs/resultados/carga-500.md`) |
| Enlaces internos de README y docs | Sin enlaces rotos |
| Variables de `.env.example` vs `src/config.ts` | Coinciden |
| Archivos que no deben versionarse (`.pgdata`, `node_modules`, `.env`, `dist`) | Ninguno versionado |
| Secretos en el repo | Ninguno (solo credenciales de desarrollo `postgres/postgres`, declaradas) |
| Todos los commits llevan trailer `Co-Authored-By` | Sí |
| Pregunta final del Reto 1 | Última sección, ≈400 palabras, métrica base y sin promesas |

## Lo que NO se pudo verificar
- `docker compose up`: el entorno no tenía Docker (escrito, no ejecutado).
- Estado final de la regla FCC de revocación de consentimiento y horarios de Maryland: marcados **PENDIENTE: confirmar con cliente**.
- Correo del autor: corregido en los 18 commits (fechas intactas); la configuración local del repo ya usa el real.
- Windows no se probó. macOS (Apple Silicon, Node 26) sí: `npm install && npm run start:local` arrancó, y en el navegador se verificó el flujo completo (agente disponible → llamada simulada → oferta en tiempo real → aceptar → panel actualizado con latencias). Un primer intento falló solo porque se había entregado un `.pgdata` ajeno; el script ahora da un mensaje claro y `.pgdata` está en `.gitignore`.
