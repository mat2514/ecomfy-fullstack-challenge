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
- [ ] Fase B: investigación
- [ ] Fase C: diseño/ADR
- [ ] Fase D: implementación
- [ ] Fase E: pruebas y carga
- [ ] Fase F: documentos
- [ ] Fase G: defensa
- [ ] Fase H: auditoría

## Qué falló / aprendido
- (vacío)
