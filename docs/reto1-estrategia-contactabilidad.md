# Reto 1 — Estrategia para mejorar la contactabilidad de leads

**Autor:** Matías Palacio Gómez · **Fecha de investigación:** 29-nov-2026 · **Estado:** documento técnico, no presentación comercial.

Convenciones: **[F]** dato con fuente citada (URL) · **[H]** hipótesis propia que se debe validar con datos de Ecomfy · **[CG]** conocimiento general no verificado aquí · **PENDIENTE: confirmar con cliente** = decisión que no se puede cerrar sin información de Ecomfy. Los precios son de páginas públicas consultadas en la fecha indicada y cambian; los de comparadores de terceros se marcan como secundarios. Donde no hay fuente: *orden de magnitud no verificado*. No soy abogado; lo regulatorio debe revisarlo el equipo legal de Ecomfy.

## 0. Resumen

1. **No hay una línea base verificada de contactabilidad.** Todo lo que sigue parte de esa premisa: la primera entrega es *medir*, no comprar identidad de llamadas.
2. Las causas con más probabilidad de pesar son (A) reputación/identidad del número y (B) cómo y cuándo se marca (velocidad, horarios, reintentos). Su peso relativo **no se puede jerarquizar sin los CDR** del dialer [H].
3. Ecomfy no controla el dialer, las operadoras ni el teléfono del prospecto. Sí controla el lead (calidad, consentimiento, velocidad de entrega), la telemetría y las herramientas que da al agente. La solución propuesta es una **capa de contacto** dentro de la plataforma (§5) que es agnóstica del dialer.
4. Se descartan explícitamente: spoofing, rotación de números para evadir etiquetas de spam, contacto sin consentimiento y aumento de frecuencia a costa del cumplimiento (§11).

## 1. Qué controla Ecomfy, qué depende del agente y qué de terceros

| Lo controla **Ecomfy** | Depende del **agente** | Depende de **terceros** |
|---|---|---|
| Calidad y validación del lead antes de entregarlo (formato, tipo de línea, duplicados) | Qué número usa para marcar y la reputación de ese número | Etiquetas de spam de operadoras y analíticas (Hiya, First Orion, TNS) |
| Velocidad de entrega del lead al agente | Configuración del dialer: ritmo, reintentos, orden de prioridad | Atestación STIR/SHAKEN, que decide el proveedor de telefonía que origina la llamada |
| Evidencia de consentimiento por lead y lista de supresión | Horarios en que marca; respeto de ventanas legales | Dispositivo y hábitos del prospecto (silenciar desconocidos, buzón, preferir SMS) |
| Telemetría y medición (CDR, resultados, A/B) | Guion de la llamada, mensaje de voz, seguimiento | Cobertura y fallas de red |
| Ranking de leads, planificador de contacto, herramientas y alertas para el agente | Adherencia a la normativa en lo que hace con su dialer | Cambios regulatorios y su vigencia |
| Llamada entrante: el prospecto devuelve la llamada y el motor la enruta (Reto 2) | | |

## 2. Diagnóstico: causas principales (pregunta 1)

Causas agrupadas; el detalle y las fuentes están en `docs/research/reto1/08-causas-contactabilidad.md`.

**A. Identidad y reputación del número**

- Las etiquetas de spam las ponen operadoras, fabricantes de teléfonos y apps a partir de analítica; viven en la red o app del receptor, no en la línea del agente [F: https://signalwire.com/docs/platform/voice/resolving-spam-labels].
- Una llamada sin identificar se contesta mucho menos que una identificada: Hiya reportó 2 de cada 10 frente a 7 de cada 10 en 2022 [F: https://www.hiya.com/newsroom/press-releases/should-you-call-text-email-or-video-call-new-research-reveals-consumers-and-businesses-prefer-voice]. Es un dato de un proveedor que vende identificación de llamadas y de consumo general: **orden de magnitud, no benchmark de seguros**.
- Atestación STIR/SHAKEN baja (B/C) o ausente, y CNAM vacío o inconsistente reducen la confianza de la analítica [F: SignalWire, enlace anterior].
- Patrones de marcación que parecen spam: mucho volumen por número, llamadas muy cortas, abandono alto [H].

**B. Marcación y velocidad**

- Primer intento lento y reintentos mal espaciados [H]. No cito una cifra de "tiempo de respuesta a leads" porque no la verifiqué en esta investigación.
- Franjas horarias y zona horaria del prospecto mal calculadas (además del riesgo legal, §11) [H].
- Configuración del dialer (pacing, número de reintentos, prioridad) [H]. Sin canal alternativo (SMS con consentimiento) el prospecto no tiene cómo devolver la llamada [H].

**C. Calidad del lead (la controla Ecomfy)**

- Teléfonos inválidos, desconectados, VoIP desechable, duplicados o de terceros; consentimiento o intención débil; lead envejecido [H].

**D. Terceros**

- Filtrado de operadoras y apps, modo "silenciar desconocidos", buzón lleno, preferencia por texto.

**Conclusión del diagnóstico.** A y B probablemente explican la mayor parte, pero **sin CDR no puedo asignar porcentajes** y no voy a inventarlos. El primer entregable técnico es la medición que permite hacerlo.

## 3. Cómo diagnosticar por qué no llegan o no se contestan (pregunta 2)

Se descompone el embudo y se corta por dimensiones. Un lead "no contactado" puede fallar en cualquiera de estas etapas:

`lead recibido → ¿intentado? → ¿la llamada salió y conectó con la red? → ¿sonó? → ¿se contestó? → ¿habló una persona ≥ X s? → ¿conversión?`

| Síntoma observable | Causa candidata | Prueba que la confirma o descarta |
|---|---|---|
| Intentos tardíos o ausentes | Entrega lenta, dialer saturado, lead mal priorizado | Mediana y p90 de (primer intento − recepción del lead) por agente y por hora |
| Contestación baja solo en un operador o con un número concreto | Etiqueta de spam o analítica de ese operador | **Llamadas de prueba reales** desde cada número hacia teléfonos de los 3 grandes operadores; captura de la pantalla de llamada (etiqueta/nombre). Complementa con monitoreo de reputación del proveedor |
| Contestación baja con atestación B/C | Proveedor de telefonía firma bajo | Leer atestación en el CDR del proveedor (campo y disponibilidad: **PENDIENTE: confirmar con cliente** qué proveedor usan los agentes) |
| Caída en ciertas horas o estados | Horario/zona mal elegidos | Tasa de contestación por hora local del prospecto y por estado |
| Contestación decente pero conversaciones cortas | Desconfianza, guion, o llamadas que cuelgan al oír silencio (abandono del dialer) | Distribución de duración; tasa de abandono por campaña |
| Muchos leads sin ningún "ring" | Teléfono inválido o desconectado | Lookup de línea sobre una muestra (tipo, activa) y comparar con resultado |
| Efecto distinto por agente | Práctica del agente (números, ritmo, guion) | Comparar agentes controlando por hora, estado y fuente del lead |

Método: (1) instrumentar y reunir 2 semanas de datos; (2) cortar el embudo por operador, número, hora local, estado, fuente de lead y agente; (3) priorizar causas por *(leads afectados × recuperación posible)*; (4) solo entonces elegir intervenciones y probarlas con A/B (§8).

## 4. Alternativas evaluadas

| Alternativa | Qué ataca | Costo (orden de magnitud, fuente en §7) | Complejidad | Riesgo regulatorio | Decisión |
|---|---|---|---|---|---|
| Medición y telemetría de contacto (CDR, embudo, A/B) | Falta de línea base; habilita todo lo demás | Bajo: desarrollo propio | Media | Ninguno | **Fase 1, imprescindible** |
| Higiene de leads: lookup de línea, scrub DNC, duplicados | Causa C | Lookup desde US$0.0015/consulta (Telnyx) | Baja | Reduce riesgo | **Fase 1** |
| Planificador de contacto (hora local, ventanas legales, speed-to-lead, reintentos con tope) | Causa B | Desarrollo propio | Media | Reduce riesgo (aplica la ventana más restrictiva) | **Fase 1–2** |
| Registro gratuito de números (Free Caller Registry / Hiya) y atestación A | Causa A | Gratis el registro; telefonía con atestación A | Baja | Ninguno | **Fase 2** |
| Monitoreo de reputación de números | Causa A, detección temprana | Sin precio verificado → *orden de magnitud no verificado* | Media | Ninguno | **Fase 2** (RFI a proveedores) |
| Branded calling (nombre/logo en pantalla) | Causa A: reconocimiento | ~US$0.12–0.14 por llamada de marca (Twilio / Hiya PAYG, fuentes en §7) | Media (integración + vetting de marca) | Voluntario hoy; posible expectativa futura | **Piloto A/B acotado**, no despliegue general |
| SMS previo a la llamada | Reconocimiento y canal alterno | ~US$0.004–0.008 por segmento + cargos de operadora | Media | **Alto**: solo con consentimiento escrito documentado y baja con STOP | **Solo si hay evidencia de consentimiento por lead**; PENDIENTE: confirmar con cliente |
| Callback entrante enrutado (el prospecto devuelve la llamada) | Prospecto que no contesta pero sí devolvería | Número entrante ~US$1.15/mes + US$0.0085/min (Twilio) | Baja: reutiliza el motor del Reto 2 | Bajo | **Fase 2** |
| IA de priorización y mejor momento de contacto | Causas B y C | *orden de magnitud no verificado* | Alta (necesita datos históricos) | Medio (sesgos, uso de datos personales) | **Fase 3**, solo con ≥ varios meses de datos propios |
| Cambiar de dialer / construir uno propio | Causa B | *orden de magnitud no verificado* | Muy alta | Alto | **No recomendado** ahora |

Lo que **decidí no hacer**: dialer propio (fuera del alcance y sin evidencia de que sea el cuello de botella), IA antes de tener datos, branded calling masivo sin A/B, y cualquier táctica de evasión (§11).

## 5. Solución propuesta: capa de contacto dentro de Ecomfy (pregunta 3)

Principio de diseño: **agnóstica del dialer**. Ecomfy no reemplaza el dialer del agente; recibe sus eventos, valida y planifica antes, y mide después.

```mermaid
flowchart LR
  L[Lead nuevo] --> V[Validación y consentimiento<br/>lookup, DNC, duplicados, evidencia]
  V --> P[Planificador de contacto<br/>hora local, ventanas legales, prioridad, reintentos]
  P --> A[Agente y su dialer]
  A -->|CDR / webhooks / API| T[Ingesta de telemetría]
  R[Monitor de reputación de números] --> P
  T --> M[(Almacén de eventos de contacto)]
  M --> D[Panel de contacto y alertas]
  M --> E[Experimentos A/B]
  C[Callback entrante] --> Q[Motor de distribución en tiempo real<br/>Reto 2]
  Q --> M
  S[SMS con consentimiento] --> L
```

Componentes y responsabilidad:

1. **Validación y consentimiento.** Lookup de línea (tipo, activa), normalización E.164, duplicados, scrub contra DNC y lista interna de supresión, y registro de la evidencia de consentimiento (`consent_ref`) por lead. Un lead sin evidencia suficiente no entra al planificador.
2. **Planificador de contacto.** Calcula la hora local del prospecto y aplica la ventana más restrictiva del estado (federal 8–21 h; algunos estados 8–20 h, ver §11), limita reintentos y espaciado, y prioriza por antigüedad y señales de calidad. Entrega al agente "a quién llamar ahora y con qué número", no solo una lista.
3. **Ingesta de telemetría.** Adaptadores por dialer/proveedor (webhooks, exportación de CDR, API). Mismo patrón de puertos y adaptadores que el Reto 2 (`TelephonyProvider`), de modo que agregar un dialer es escribir un adaptador. Campos mínimos por intento: `lead_id`, `agent_id`, `number_used`, `started_at` (UTC), `lead_local_time`, `state`, `answered`, `duration`, `disposition`, `attestation`, `spam_label`, `consent_ref`.
4. **Monitor de reputación.** Consulta periódica de etiquetas por número y operador (proveedor de reputación) más llamadas de prueba; alerta al agente y retira de rotación números dañados **para que se corrija la causa** (volumen, registro), no para rotarlos y evadir.
5. **Callback entrante.** Número de retorno en el mensaje de voz o SMS permitido; la llamada entra al motor de distribución del Reto 2 (ring-all, asignación única) y queda medida como contacto.
6. **Panel y A/B.** Embudo por operador, número, hora, estado, fuente y agente; experimentos con asignación aleatoria y guardarraíles (§8).

**Viabilidad:** alta para 1, 2, 3 y 5 (tecnología conocida, sin dependencias exóticas); media para 4 (depende del proveedor de reputación elegido); la parte de branded calling depende del vetting de marca del proveedor y de la contratación de los agentes. **Riesgo principal:** que los CDR no estén disponibles en formato usable (PENDIENTE: confirmar con cliente, §10).

## 6. Cómo ayudar a los agentes (pregunta 4)

- **"Quién llamar ahora"**: cola ordenada por frescura del lead, hora local y calidad estimada, con el número recomendado y la razón.
- **Alertas accionables**: "este número tiene etiqueta de spam en operador X", "estás marcando fuera de la ventana permitida en este estado", "estos 14 leads no tienen primer intento en 5 minutos".
- **Guías de práctica basadas en sus propios datos**: comparar su tasa de contacto por hora/estado con la del equipo, sin ranking punitivo.
- **Plantillas** de mensaje de voz y de SMS (este último solo con consentimiento) con el número de retorno.
- **Higiene de números**: lista de verificación (registro gratuito, atestación, volumen por número) con estado por número.
- **Evidencia de consentimiento visible** en la ficha del lead: el agente sabe en qué puede apoyarse.

## 7. Servicios, APIs y proveedores, con costo (pregunta 5)

Consulta de precios: **29-nov-2026**. Nada se contrata en esta prueba; es un estudio de mercado. Detalle en `docs/research/reto1/09-proveedores-y-precios.md`.

| Servicio | Uso en la propuesta | Precio publicado | Fuente |
|---|---|---|---|
| Twilio Voice (entrante local) | Número de callback | US$0.0085/min; número local US$1.15/mes | https://www.twilio.com/en-us/voice/pricing/us (indica "vigente a octubre 2026") |
| Twilio Voice (saliente EE. UU./Canadá) | Referencia de telefonía saliente | US$0.0140/min | ídem |
| Twilio llamada con identidad de marca | Piloto de branded calling | US$0.12/llamada | ídem |
| Twilio SMS EE. UU. | SMS con consentimiento | desde US$0.0083 por segmento + cargos de operadora | https://www.twilio.com/en-us/sms/pricing/usa |
| Telnyx Voice API / SIP | Alternativa de telefonía | desde US$0.002/min + tarifa SIP; SIP entrante desde US$0.0032/min, saliente US$0.005/min; número local US$1.00/mes | https://telnyx.com/pricing/voice-api.md ; https://telnyx.com/pricing/voice-ai |
| Telnyx lookup de número | Higiene de leads | desde US$0.0015/consulta | https://telnyx.com/pricing/ai |
| Free Caller Registry | Registrar números ante First Orion, Hiya y TNS con un solo envío | Gratis | https://signalwire.com/docs/platform/voice/resolving-spam-labels |
| Hiya (registro / branded call) | Reconocimiento | Registro gratuito (jul-2024); Branded Call desde US$29/mes (G2, feb-2025) y US$0.14/llamada en pago por uso (**comparador de terceros**, 5-nov-2026) | https://blog.hiya.com/dont-pay-a-vendor-to-register-your-phone-numbers-across-carriers-use-free-caller-registry ; https://g2.com/products/hiya-connect-branded-caller-id/pricing ; https://skipcall.io/en/blog/branded-caller-id-providers |
| First Orion INFORM | Branded calling | Entrada ~US$31/mes por 250 llamadas (**comparador de terceros**, 5-nov-2026); verificar en https://firstorion.com/pricing | *secundaria* |
| TNS Enterprise Branded Calling | Branded calling | *orden de magnitud no verificado* (sin precio público) | https://tnsi.com/enterprise-branded-calling/ |
| Monitoreo continuo de reputación, scrub DNC, dialers, IA de priorización | Fases 2–3 | *orden de magnitud no verificado*: pedir cotización (RFI) | — |

Aritmética a la vista, **ilustrativa y no una predicción**: 5,000 llamadas de marca al mes × US$0.14 = US$700/mes; × US$0.03 (supuesto de planeación de TransNexus, https://transnexus.com/whitepapers/branded-calling-id/, *orden de magnitud no verificado*) = US$150/mes. El costo real depende del contrato y del volumen.

**Sobre el efecto esperado:** los proveedores publican mejoras de contestación con identidad de marca, pero son datos de marketing de parte interesada. Un testimonio de First Orion afirma que la tasa de contacto bajó 1.5–2 % mientras los ingresos por intento subieron 15–40 % [F: https://firstorion.com/?p=27803]; sirve como recordatorio de que **contactabilidad y valor por intento no son lo mismo** y hay que medir ambos. No existe aquí una cifra verificada de mejora para Ecomfy y no prometo ninguna.

## 8. Seguimiento y medición de resultados (pregunta 6)

**No hay línea base verificada de Ecomfy: ninguna cifra de partida se inventa.** Cada métrica indica fórmula y de dónde sale el dato.

| # | Métrica | Fórmula | De dónde sale el dato |
|---|---|---|---|
| M1 | Tasa de intento | leads con ≥1 intento / leads recibidos | Plataforma Ecomfy + CDR del dialer |
| M2 | Tasa de contestación | llamadas contestadas / llamadas marcadas | CDR (estado de la llamada) |
| **M3** | **Tasa de contacto con humano** (la de "contactabilidad") | leads con ≥1 conversación de ≥ X s con el prospecto / leads recibidos. X = 30 s como supuesto ajustable | CDR + duración + disposición del agente |
| M4 | Contactos por lead en ≤ N intentos | leads contactados en ≤ N intentos / leads | CDR |
| M5 | Speed-to-lead | mediana y p90 de (primer intento − recepción del lead) | Timestamp del lead (Ecomfy) y del primer CDR |
| M6 | Tasa de etiqueta spam | números con etiqueta en ≥1 operador / números activos | Proveedor de reputación + llamadas de prueba reales |
| M7 | Atestación A | llamadas salientes con atestación A / llamadas salientes | Cabecera STIR/SHAKEN o CDR del proveedor de telefonía |
| M8 | Teléfono inválido | leads con número inválido o desconectado / leads | Lookup de línea |
| M9 | Abandono | llamadas conectadas sin agente / llamadas conectadas | Dialer, o el motor del Reto 2 para entrantes |
| M10 | Conversión por lead (guardarraíl) | ventas o cotizaciones / leads | CRM del agente |
| M11 | Bajas y quejas (guardarraíl) | (STOP + quejas) / contactos | Registro de bajas y soporte |

**Diseño de medición.** Piloto A/B con asignación aleatoria de leads (o agentes) a tratamiento y control, en la misma ventana de tiempo; el tamaño de muestra se calcula cuando se conozca la línea base (no doy cifra aquí [CG]). Las comparaciones llevan intervalos de confianza y se leen junto con M10 y M11: una mejora de M3 que baja la conversión o sube las bajas **no cuenta** como éxito.

## 9. Cómo convertirlo en producto (pregunta 7)

- **Qué se vende:** "contactabilidad como servicio" dentro de la plataforma: validación y planificación de leads, panel de contacto por agente, alertas de reputación y callback entrante. El cumplimiento (ventanas, DNC, consentimiento) es parte del valor, no un extra.
- **Cómo se integra:** adaptadores por dialer/proveedor detrás de una interfaz común; el agente conecta su dialer una vez y ve el panel. Multi-inquilino desde el diseño (datos separados por agente/cuenta).
- **Empaquetado (hipótesis, no precios):** nivel básico (validación + planificador + panel), nivel con reputación y callback, y complementos medidos por uso (branded calling y SMS, que tienen costo variable por llamada o mensaje, ver §7). **PENDIENTE: confirmar con cliente** el modelo de precios y quién absorbe el costo variable.
- **Cómo se demuestra valor:** el A/B (§8) es el propio argumento comercial: se mide M3 con y sin la capa, junto con conversión, por cuenta.
- **Riesgos de producto:** dependencia de proveedores externos, cambios regulatorios y que el agente use mal la herramienta; por eso la capa impone límites (reintentos, ventanas) en vez de solo recomendarlos.

## 10. Datos que pediría a Ecomfy y supuestos mientras no los tengo (pregunta 8)

**Datos a solicitar** (para validar las hipótesis de §2):

1. CDR de los últimos 60–90 días de una muestra de agentes: número usado, hora de inicio, duración, resultado, operador destino, atestación si existe.
2. Leads con fecha/hora de recepción, fuente, estado y zona horaria, y su consentimiento (texto, fecha, origen).
3. Qué dialers y proveedores de telefonía usan los agentes, y qué datos permite exportar cada uno.
4. Lista de números de los agentes y, si existe, historial de etiquetas de spam.
5. Resultados comerciales por lead (CRM) para poder calcular M10.
6. Política actual de reintentos y horarios; quejas recibidas y bajas (STOP).

**Supuestos mientras no hay datos** (todos marcados para revisión):

- S1: Los agentes usan dialers de terceros con acceso a CDR parcial o exportable [H].
- S2: Un porcentaje importante de leads llega con consentimiento documentable, pero el formato no es uniforme [H].
- S3: La etiquetación de spam afecta a una parte de los números, sin saber cuánta [H].
- S4: X = 30 s es un umbral razonable de "conversación real" para M3 [H].
- S5: Los costos de §7 son referencias públicas; los reales dependen de contrato y volumen.

## 11. Regulación de EE. UU. aplicada (consultada el 29-nov-2026)

| Tema | Estado | Qué hago en el diseño |
|---|---|---|
| Horario | Federal 8:00–21:00 hora local del receptor [F: https://www.govinfo.gov/content/pkg/GOVPUB-FT-PURL-gpo19131/pdf/GOVPUB-FT-PURL-gpo19131.pdf]. Florida y Oklahoma más estrictos (8–20 h); Florida limita a 3 llamadas por número en 24 h [fuentes secundarias: https://www.leadgen-economy.com/blog/state-mini-tcpa-laws-ftsa-otsa/ ; https://manatt.com/Insights/Newsletters/TCPA-Connect/State-Mini-TCPA-Telemarketing-Laws-Continue-to-P]. Maryland: **fuentes en conflicto** | Hora local del prospecto y ventana más restrictiva; Maryland **PENDIENTE: confirmar con cliente/asesor legal** |
| Do Not Call | Consultar el registro nacional cada 31 días [F: FTC, enlace anterior]; existen listas estatales e internas | Scrub antes de cada intento y lista de supresión propia |
| Consentimiento "uno a uno" (FCC 2023) | Anulado por el 11.º Circuito el 24-ene-2025 [F: https://www.mofo.com/resources/insights/250130-eleventh-circuit-vacates-fcc-s-tcpa-one-to-one-consent-rule] | No es obligación vigente, pero el riesgo litigioso persiste: guardar evidencia específica por lead y marca |
| Revocación de consentimiento | Palabras clave de baja y plazo de 10 días hábiles vigentes desde 11-abr-2025; la parte "revocar todo" se aplazó hasta 31-ene-2027 [F: https://docs.fcc.gov/public/attachments/DA-26-12A1.pdf]. Troutman (17-sep-2026) reporta un proyecto de Report & Order que cambiaría el marco, sin votación final en el artículo [F: https://www.troutman.com/insights/fcc-revises-tcpa-revocation-of-consent-rules-that-were-set-to-go-into-effect-in-january/] | STOP universal propagado a todos los canales por defecto; **PENDIENTE: confirmar con cliente/asesor legal** el estado final antes de producción |
| STIR/SHAKEN | Obligatorio para proveedores en redes IP; el 28-abr-2026 la FCC propuso endurecer atestaciones (propuesta, no regla final) [F: https://docs.fcc.gov/public/attachments/DOC-421205A1.txt] | Telefonía con atestación A para números propios verificados; no prometer más |
| Branded calling / RCD | En feb-2025 la FCC decidió no regularlo; en oct-2025 abrió una propuesta sobre identidad de llamante, pendiente de regla final [F: https://www.federalregister.gov/documents/2025/12/05/2025-22063/advanced-methods-to-target-and-eliminate-robocalls] | Servicio voluntario hoy; se diseña para poder cumplir una futura exigencia |
| Consentimiento para marcación automática/SMS | La TCPA exige consentimiento previo y, para telemarketing, por escrito [CG: confirmar con 47 CFR 64.1200] | SMS solo con consentimiento documentado y baja con STOP |

**Sí:** registrar números (Free Caller Registry / Hiya), atestación A, branded calling vetado por el proveedor, SMS con consentimiento, horarios por hora local y estado, scrub DNC, supresión propia, reintentos con tope y evidencia de consentimiento por lead.
**No:** spoofing (ilegal bajo la *Truth in Caller ID Act*, https://docs.fcc.gov/public/attachments/FCC-25-76A1.pdf), **rotación de números para evadir etiquetas de spam**, ocultar la identidad, contactar sin consentimiento, comprar listas sin consentimiento, ni subir la frecuencia a costa del cumplimiento.

## 12. Viabilidad, complejidad, plan e implementación priorizada

| Fase | Contenido | Duración orientativa [H] | Complejidad | Criterio de salida |
|---|---|---|---|---|
| **1. Medir y limpiar** | Ingesta de CDR de una muestra de agentes, embudo por dimensiones, M1–M11 con línea base, lookup y scrub DNC en entrada de leads | 2–4 semanas | Media | Línea base de M3 y desglose por operador, hora, estado y agente |
| **2. Corregir lo evidente** | Planificador de contacto (hora local, ventanas, reintentos), registro gratuito de números, pruebas de llamada por operador, callback entrante con el motor del Reto 2 | 4–8 semanas | Media | A/B del planificador con guardarraíles; hallazgos de reputación por número |
| **3. Pilotos de identidad** | Branded calling en un subconjunto aleatorio; SMS solo con consentimiento documentado | 4–6 semanas | Media–alta | Resultado A/B en M3, M10 y M11 con intervalos de confianza |
| **4. Optimización con datos** | Priorización con modelo, mejor momento de contacto | Continuo, tras varios meses de datos | Alta | Mejora sobre el planificador por reglas, validada con A/B |

Regla de priorización: *(leads afectados × recuperación posible) ÷ (costo + riesgo regulatorio)*, con los números reales de la fase 1. Las duraciones son estimaciones mías, no compromisos.

## 13. Pregunta final: mejorar la contactabilidad un 30 %

**Número de partida.** La métrica es **M3, tasa de contacto con humano** = leads con ≥1 conversación de ≥ 30 s / leads recibidos (§8). La línea base se mide **antes de cambiar nada**, con las 4 semanas previas de CDR de Ecomfy, separada por operador destino, hora local, estado, fuente de lead y agente. El "30 %" lo entiendo como **mejora relativa sobre ese valor**: ilustración aritmética, no dato, si la base fuera 20 %, la meta sería 26 %. Si Ecomfy se refiere a 30 puntos porcentuales o a otra definición de contactabilidad, lo confirmamos antes de empezar (**PENDIENTE: confirmar con cliente**).

**Qué desarrollaría primero.** La medición, antes que cualquier compra: la ingesta de CDR y el embudo por dimensiones (§3, fase 1). Sin ella no sé si el problema pesa más en reputación del número, en cómo se marca o en la calidad del lead, y cualquier inversión sería una apuesta. En paralelo, lo que no necesita datos para ser correcto: lookup y scrub DNC en la entrada de leads, y las llamadas de prueba por operador.

**Cómo lo implementaría.** (1) Línea base de 4 semanas y diagnóstico por cortes. (2) Con las 2 o 3 causas de mayor *leads afectados × recuperación posible*, una intervención por vez: primero el planificador de contacto (hora local, ventanas, reintentos), después registro y atestación de números, después, solo si el diagnóstico lo respalda, un piloto de branded calling. (3) Cada intervención en A/B con asignación aleatoria por lead, misma ventana de tiempo, tamaño de muestra calculado con la línea base.

**Qué mediría y por qué.** M3 como métrica principal; M2, M5, M6 y M7 para entender el mecanismo; y como **guardarraíles** M10 (conversión), M11 (bajas y quejas) y el cumplimiento de ventanas. Una subida de M3 que baje la conversión o suba las bajas no cuenta. Se reporta con intervalo de confianza, no como un solo porcentaje.

**Qué no prometo.** No garantizo el +30 %: no existe una cifra verificada de mejora para Ecomfy y las cifras de proveedores son de parte interesada (§7). Si tras la fase 2 el A/B no muestra mejora, el resultado válido es *"esta causa no era la dominante"*, y se reordena la prioridad con la siguiente causa del diagnóstico. Tampoco hay táctica de evasión ni de contacto sin consentimiento como atajo (§11).
