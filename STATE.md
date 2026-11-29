# STATE.md — memoria de trabajo del orquestador

Última actualización: ver `git log`. Relee este archivo al inicio de cada iteración.

## Entorno (hechos verificados)
- Ejecución en Linux arm64 (4 vCPU, ~3.9 GB RAM), Node v22, git 2.34, sin Docker ni Postgres del sistema, sin sudo.
- PostgreSQL real disponible vía npm `embedded-postgres` (verificado: arranca y responde). Docker Compose se entrega para el usuario pero NO se pudo ejecutar aquí.
- No se pudo escribir en el panel de Claude Code de VS Code (solo clic/lectura): el trabajo lo hizo el orquestador directamente desde shell.
- git local: user.name "Matías Palacio Gómez", user.email placeholder (ajustar antes de entregar).

## Decisiones/supuestos
- Ver `docs/analisis/00-enunciado-desglosado.md` (A1-A12).

## Fases
- [x] Fase A: desglose, matriz, ambigüedades, priorización (GATE A)
- [x] Fase B: investigación (GATE B)
- [x] Fase C: diseño/ADR (GATE C)
- [x] Fase D: implementación (motor, API, WS, simulador, panel React, scripts, Docker) — verificada E2E con 3 agentes WS
- [x] Fase E: 22 pruebas; suite 10/10 corridas OK (docs/resultados/repeticion-suite.md); carga 500 en docs/resultados/carga-500.md
- [x] Fase F: documentos
- [x] Fase G: defensa
- [x] Fase H: auditoría

## Qué falló / aprendido
- device_bash: git necesitó permiso de borrado (concedido). Locks viejos eliminados.
- Decisión clave: asignación única con UPDATE condicional en PG (ADR-004); Redis fuera (ADR-002).
- Pendiente de verificar: estado final de la regla FCC de revocación (R&O de sep-2026) y horarios de Maryland (fuentes en conflicto).
- Cada llamada de device_bash es un `bash -c` nuevo: procesos en segundo plano mueren; levantar servidor y probar en el MISMO comando. No usar pkill con patrón que coincida con el propio comando (mata el shell).
- Comandos heredoc >~100 KB fallan ("too long"): escribir ficheros grandes por capas (engine: base/agents/dispatch/claims/engine).
- Bug real hallado en E2E: POST sin cuerpo con content-type JSON daba 400 -> parser tolerante en src/http/server.ts.
- Carga 500 llamadas/100 agentes: ~2 s, 0 duplicados (docs/resultados/carga-500.md). Ring-all serializa el despacho: cada llamada reserva a todos los agentes libres (límite de diseño a documentar).
- PENDIENTE F: corregir arquitectura.md (Clock inyectado vs now() de PG; snapshot al conectar vs resume/lastSeq), matriz de trazabilidad, README, reto 1.
- Fallo intermitente hallado en la repetición (corrida 9/10): error 57P01 no capturado del pool al hacer DROP DATABASE FORCE -> manejador 'error' en createPool. Tras el arreglo 12 + 10 corridas OK.
- FASES A-H COMPLETAS. Auditoría en docs/auditoria-final.md. Pendientes declarados: Docker no ejecutado; 2 puntos regulatorios; email git placeholder.
