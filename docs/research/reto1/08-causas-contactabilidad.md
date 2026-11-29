# 08 — Causas de la baja contactabilidad

Fecha de consulta: 2026-11-29. Etiquetas: **[F]** fuente citada; **[H]** hipótesis propia a validar con datos de Ecomfy (ver `11-metricas.md`); **[CG]** conocimiento general no verificado aquí.

## Mapa de causas, agrupadas por quién las controla

### A) Identidad y reputación del número (depende del agente/dialer y de terceros)
1. **Etiquetas de spam** puestas por carriers, fabricantes de dispositivos y apps (Hiya, First Orion, TNS, etc.) a partir de analítica; una etiqueta vive en la red/app del receptor, no en la línea del llamante [F: https://signalwire.com/docs/platform/voice/resolving-spam-labels ; https://www.withallo.com/number-reputation/spam-likely]. Cada carrier usa su analítica (p. ej., TNS en Verizon, First Orion en T-Mobile) [F: https://tiny.write.as/acceleratenetworks/why-are-my-calls-showing-up-as-scam-or-spam, fuente secundaria].
2. **Tamaño del problema general**: Hiya reportó que el 28 % de 46.75 mil millones de llamadas desconocidas en 2023 se marcaron como spam o fraude [F: https://hiya.com/robocall-radar]. *Dato de un proveedor con interés comercial en vender identificación de llamadas; sirve como contexto, no como línea base de Ecomfy.*
3. **Llamada no identificada**: Hiya (2022) reportó que solo 2 de cada 10 llamadas no identificadas se contestan frente a 7 de cada 10 identificadas [F: https://www.hiya.com/newsroom/press-releases/should-you-call-text-email-or-video-call-new-research-reveals-consumers-and-businesses-prefer-voice]; en 2019 midió 26 % (sin identificar), 69 % (con nombre de negocio) y 11 % (marcadas como spam) [F: https://www.businesswire.com/news/home/20190625006028/en/]. *Son cifras de 2019/2022, del mismo proveedor y de consumo en general: orden de magnitud, no benchmark de seguros.*
4. **Atestación STIR/SHAKEN baja** (B/C en lugar de A) o ausente: reduce la confianza de la analítica [F: SignalWire, ver 1]. La atestación la decide el proveedor de telefonía que origina la llamada: el agente/dialer depende de a qué proveedor y bajo qué número marca.
5. **CNAM** (nombre de llamante) vacío o inconsistente [F: SignalWire].
6. **Patrones de marcación que parecen spam**: alto volumen por número, llamadas muy cortas, tasas altas de abandono, muchos números de un mismo origen en poco tiempo [H/CG; Hiya publica una lista de "top 10 razones de reportes de spam" que no se verificó en detalle: https://blog.hiya.com/can-reputation-services-erase-my-spam-labels].

### B) Marcación y velocidad de respuesta (depende del agente/dialer, parcialmente de Ecomfy)
7. **Velocidad hasta el primer intento (speed-to-lead)** y reintentos mal espaciados [H; la literatura sobre "lead response time" no se verificó en esta investigación → no se cita cifra].
8. **Horarios y zona horaria**: llamar fuera de las franjas en que el prospecto contesta, o violar ventanas legales (8-21 h local; 8-20 h en algunos estados) [F: ver `10-regulacion-eeuu.md`].
9. **Configuración del dialer** (pacing, abandono, número de reintentos, orden de prioridad de los leads) [H].
10. **Voicemail y reconocimiento**: sin mensaje ni canal alternativo (SMS con consentimiento), el prospecto no tiene forma de devolver la llamada [H].

### C) Calidad del lead (controla Ecomfy)
11. **Teléfono inválido, desconectado, VoIP/desechable, duplicado o de un tercero** [H].
12. **Intención/consentimiento débil**: leads que no esperaban la llamada, o que no recuerdan haber dejado su dato [H].
13. **Discrepancia entre el momento del lead y el del contacto** (lead envejecido) [H].

### D) Terceros (ni Ecomfy ni el agente)
14. Filtrado de operadoras y apps del receptor (modo "silenciar desconocidos", bloqueo por analítica).
15. Cobertura/fallas de red, buzón lleno, teléfono apagado, preferencia por mensajes de texto.

## Qué controla quién (resumen; se desarrolla en el documento final)
| Lo controla Ecomfy | Depende del agente | Depende de terceros |
|---|---|---|
| Calidad y validación del lead; velocidad de entrega del lead; consentimiento y evidencia (p. ej., registro de consentimiento); telemetría y medición; plantilla de "scripts" de contacto; ranking/priorización; inbound (el modelo de llamada entrante del Reto 2) | Número usado y su reputación; configuración del dialer; horarios de marcación; reintentos; adherencia a normativa | Etiquetado por carriers/analítica; STIR/SHAKEN del proveedor de telefonía; dispositivo y hábitos del prospecto; regulación y su vigencia |

## Conclusión
Las causas A y B explican probablemente la mayor parte del problema descrito, pero **sin datos de Ecomfy no se puede jerarquizar su peso**. Por eso la primera acción propuesta es medir (ver documento final y `11-metricas.md`), no comprar identidad de llamadas.
