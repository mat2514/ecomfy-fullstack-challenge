# 09 — Proveedores, servicios y costos

Fecha de consulta: **2026-11-29**. Regla: solo se anotan precios con fuente. Los precios cambian; los de terceros (agregadores) son **secundarios** y se marcan.
Nadie se contrata en esta prueba; es un estudio de mercado.

## Telefonía/CPaaS
| Proveedor | Dato | Precio | Fuente |
|---|---|---|---|
| Twilio | Llamada entrante a número local | US$0.0085/min | https://www.twilio.com/en-us/voice/pricing/us (la página indica "Pricing current as of October 2026") |
| Twilio | Saliente a EE. UU./Canadá | US$0.0140/min | ídem |
| Twilio | Número local | US$1.15/mes | ídem |
| Twilio | Toll-free entrante | US$0.0220/min + US$2.15/mes | ídem |
| Twilio | Llamada con identidad de marca ("Branded calling") | US$0.12/llamada | ídem |
| Twilio | SMS EE. UU. long code, por segmento (saliente) | desde US$0.0083 (+ cargos de operadora) | https://www.twilio.com/en-us/sms/pricing/usa |
| Telnyx | Voice API | US$0.002/min + tarifa SIP | https://telnyx.com/pricing/voice-api.md |
| Telnyx | SIP trunking US | desde US$0.0032/min entrante y US$0.005/min saliente | https://telnyx.com/pricing/voice-ai |
| Telnyx | Número local US | US$1.00/mes | ídem |
| Telnyx | Consulta de número (lookup) | desde US$0.0015/consulta | https://telnyx.com/pricing/ai |
| Telnyx | SMS saliente | desde US$0.004/mensaje (+ cargos de operadora) | https://telnyx.com/pricing/ai |

## Identidad de llamada (branded calling) y reputación
| Servicio | Qué hace | Costo (orden de magnitud) | Fuente / estado |
|---|---|---|---|
| Free Caller Registry | Un único envío reenvía datos del negocio a las analíticas de First Orion, Hiya y TNS | Gratis | https://signalwire.com/docs/platform/voice/resolving-spam-labels ; https://blog.hiya.com/dont-pay-a-vendor-to-register-your-phone-numbers-across-carriers-use-free-caller-registry |
| Hiya Registration / Connect | Registro de números; llamada con marca | Registro gratuito (Hiya, jul-2024); Branded Call desde US$29/mes (G2, feb-2025) y **US$0.14/llamada** en pago por uso (comparativa de terceros del 5-nov-2026) | https://blog.hiya.com/dont-pay-a-vendor-to-register-your-phone-numbers-across-carriers-use-free-caller-registry ; https://g2.com/products/hiya-connect-branded-caller-id/pricing ; https://skipcall.io/en/blog/branded-caller-id-providers *(secundaria)* |
| First Orion INFORM | Branded calling | Plan de entrada US$31/mes por 250 llamadas (comparativa de terceros, 5-nov-2026); precios oficiales por tramos en https://firstorion.com/pricing | *Secundaria; verificar en la página oficial al contratar* |
| TNS Enterprise Branded Calling | Branded calling | Sin precio público verificable → **orden de magnitud no verificado** | https://tnsi.com/enterprise-branded-calling/ |
| Referencia de analista | "hasta 10-12 centavos por llamada" con paquetes de bajo volumen; "3 centavos por llamada" como supuesto de planeación con decenas de miles al mes | Orden de magnitud no verificado (blog de TransNexus, sin fecha clara) | https://transnexus.com/whitepapers/branded-calling-id/ |

## Efecto esperado (honestidad sobre la evidencia)
- Los proveedores publican que la identidad sube la tasa de contestación (p. ej., Hiya: 77 % de consumidores dicen que contestan más si saben quién llama [F: https://hiya.com/robocall-radar], dato de encuesta de un proveedor).
- Un testimonio publicado por First Orion afirma que su tasa de contacto bajó 1.5-2 % pero los ingresos por intento subieron 15-40 % según la marca [F: https://firstorion.com/?p=27803]. Es **un testimonio de marketing**, sirve de recordatorio de que "contactabilidad" y "valor por intento" no son lo mismo: **hay que medir ambos en un piloto A/B**.
- No existe aquí una cifra verificada de mejora para Ecomfy: **no se promete ninguna**.

## Otras categorías (sin precio verificado aquí → "orden de magnitud no verificado")
- Validación/higiene de teléfonos (lookup de línea: tipo, activo, portado): Telnyx publica lookup desde US$0.0015/consulta (arriba); Twilio Lookup y otros no se consultaron.
- Dialers (Convoso, etc.), monitoreo de reputación continuo, scrub de DNC federal/estatal, IA de priorización: no se verificaron precios; se proponen como fases posteriores y se evaluarán con una RFI.

## Recomendación de costo para un piloto (orden de magnitud, con la aritmética a la vista)
Ejemplo ilustrativo, NO una predicción: con 5,000 llamadas de marca al mes a US$0.14 (tarifa Hiya PAYG de la fuente secundaria) = **US$700/mes**; a US$0.03 (supuesto de planeación de TransNexus) = **US$150/mes**. El rango de la comparativa de terceros para 5,000 llamadas/mes es US$425-700 (skipcall.io, secundaria). El costo real depende del contrato.
