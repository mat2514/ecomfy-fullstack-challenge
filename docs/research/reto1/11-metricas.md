# 11 — Cómo medir: definiciones, fórmulas, fuentes y línea base

Fecha: 2026-11-29. **No hay línea base verificada de Ecomfy**: ninguna cifra de partida se inventa. Cada métrica indica de dónde sale el dato y cómo se obtendría la línea base en las dos primeras semanas.

| # | Métrica | Fórmula | Fuente del dato | Línea base |
|---|---|---|---|---|
| M1 | **Tasa de intento** (lead intentado) | leads con ≥1 intento / leads recibidos | Dialer (CDR) + plataforma Ecomfy | Medir 2 semanas |
| M2 | **Tasa de contestación** | llamadas contestadas / llamadas marcadas | CDR del dialer/telefonía (campo de estado de la llamada) | Medir |
| M3 | **Tasa de contacto con humano** (la que se usa para "contactabilidad") | leads con ≥1 conversación ≥ X s con el prospecto / leads recibidos (X = 30 s como supuesto, ajustable) | CDR + duración + disposición del agente | M3 medida en las 4 semanas previas al cambio; el objetivo de +30 % es **relativo a ese valor** (ver pregunta final del Reto 1) |
| M4 | **Contactos por lead en N intentos** | leads contactados en ≤N intentos / leads | CDR | Medir |
| M5 | **Speed-to-lead** | mediana y p90 de (primer intento − hora de recepción del lead) | Timestamp del lead (Ecomfy) y del primer CDR | Medir |
| M6 | **Tasa de etiqueta spam** | números con etiqueta de spam/escam en ≥1 carrier / números activos | Monitoreo de reputación (proveedor) + prueba de llamadas reales entre carriers | Medir con muestra |
| M7 | **Atestación A** | llamadas con atestación A / llamadas salientes | Cabecera STIR/SHAKEN / CDR del proveedor de telefonía | Medir |
| M8 | **Tasa de teléfono inválido** | leads con número inválido/desconectado / leads | Lookup de línea (validación) | Medir |
| M9 | **Abandono** (inbound/outbound según aplique) | llamadas conectadas sin agente / llamadas conectadas | Dialer / motor del Reto 2 | Medir |
| M10 | **Conversión por lead** (guardarraíl) | ventas o cotizaciones / leads | CRM del agente | Medir; **se vigila para no optimizar contactos de baja calidad** |
| M11 | **Opt-out y quejas** (guardarraíl) | bajas + quejas / contactos | Registro de STOP y soporte | Medir |

## Diseño de medición
- **Piloto A/B** con asignación aleatoria de leads o de agentes a tratamiento/control, misma ventana de tiempo, y duración suficiente definida por un cálculo de tamaño de muestra una vez se conozca la línea base [CG; sin cifra aquí].
- Las comparaciones usan **intervalos de confianza** y se miran junto con M10 y M11.
- Datos mínimos por intento: `lead_id`, `agent_id`, `number_used`, `started_at` (UTC), `lead_local_time`, `state`, `answered`, `duration`, `disposition`, `attestation`, `spam_label`, `consent_ref`.
