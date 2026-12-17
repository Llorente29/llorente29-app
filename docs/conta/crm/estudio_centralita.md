# Estudio · Centralita en la nube y llamadas en la ficha del cliente

> 17/12/2026 · Solo estudio: no hay código, rama ni PR. Objetivo: que las llamadas de los clientes queden en la línea de
> tiempo de su ficha del CRM **de forma automática**. El registro manual de llamadas, para quien no tenga centralita,
> queda fuera de este estudio.
>
> **Sobre los precios.** Se han buscado el 17/12/2026. Junto a cada dato va su fuente y la fecha que da esa fuente. Cuando
> dos fuentes no coinciden, aparecen las dos. Cuando un dato no se ha encontrado, se dice «no encontrado» (regla 5).
> Todos los precios son **sin IVA**. Antes de firmar nada, hay que pedir una oferta por escrito.

---

## 0. En una página

- **Recomendación: Ringover (plan Smart) como centralita**, y que el CRM reciba sus llamadas por **webhook** en una
  edge function nueva, con el mismo patrón que el correo de Gmail. Hay dos condiciones previas, que se piden por escrito
  a su comercial: que la API y los webhooks estén **incluidos en el plan Smart** y que los datos se alojen **en la UE**.
  Si Ringover no confirma las dos, la alternativa es **Aircall**: su API es la mejor documentada y aloja las grabaciones
  en Fráncfort, pero cuesta más (en dólares) y exige un mínimo de 3 licencias.
- **El riesgo que más pesa son los móviles**, no el proveedor. Una centralita solo ve las llamadas que pasan por ella. Si
  el cliente llama al móvil de empresa o al personal de un gestor, esa llamada no llega al CRM. Para que llegue, ese
  número tiene que vivir en la centralita: en su app con un número de la centralita, o con la línea móvil integrada en
  la centralita del operador. Las llamadas a móviles personales no se recogen, y no deben recogerse. Ver §2.6.
- **Coste orientativo de la licencia (Ringover Smart, anual):** unos 210 €/mes con 10 usuarios, 525 € con 25 y 1.050 €
  con 50, con las llamadas nacionales incluidas. Hipótesis en §4.
- **Encaje técnico:** una tabla de llamadas por cuenta (`account_id`), unida a la conversación del canal como hoy el
  correo y WhatsApp. El cliente se encuentra por su teléfono, normalizado a formato E.164. Un número repetido o
  desconocido va a **«Por clasificar»**, nunca se adivina. Las grabaciones se quedan en el proveedor y se piden cuando
  alguien las abre. Ocho piezas de trabajo (LL1–LL8), de unas 2.300 líneas en total (§5).
- **Antes de grabar nada hay que consultar a un abogado** (§3). Lo más delicado: el aviso de grabación, la base legal,
  el control laboral de los propios gestores y los datos de salud que aparecen en las llamadas de laboral.

---

## 1. Comparativa de proveedores

Hay tres tipos de proveedor, y conviene no mezclarlos:

- **A. Centralita lista para usar** (Ringover, Aircall): app de escritorio y móvil, grabación, webhooks e
  integraciones ya hechas. El CRM solo recibe los eventos.
- **B. Centralita española de bajo coste** (Más IP, Zadarma): barata y con numeración española. Su API para CRM es
  pobre o no está documentada.
- **C. Infraestructura (CPaaS)** (Twilio, Telnyx): se paga por minuto, pero **no trae teléfono para el equipo**. La app,
  las colas y el buzón de voz habría que construirlos nosotros. No encaja con una gestoría de decenas de personas.

### 1.1 Tabla

| | **Ringover** (FR) | **Aircall** (FR) | **Más IP** (ES) | **Zadarma** | **Twilio** | **Telnyx** |
|---|---|---|---|---|---|---|
| Tipo | A | A | B | B | C | C |
| €/usuario·mes | **Smart 21 € anual / 29 € mensual**; Business 44–49 € [R1][R2] | **Essentials 30 $ / Professional 50 $** anual; mensual unos 40 $ / 70 $ [A1]. Una fuente habla de una subida en oct. 2026 a 40 $ / 67 $ anual [A2]. Mín. 3 licencias | **Desde 13,95 €**, mín. 5 usuarios (69,75 €/mes) [M1] | Centralita: Estándar 0 €, Microempresa 18 €/mes (hasta 10 usuarios, 2.000 min), Empresa 36 €/mes (precio por centralita, no por usuario) [Z1][Z2] | Sin cuota por usuario: hay que construir el teléfono | Sin cuota por usuario: ídem |
| €/minuto | Llamadas ilimitadas a fijos y móviles nacionales en Smart [R1]; los destinos concretos, a confirmar | Entrantes ilimitadas; salientes nacionales ilimitadas en España según Clientify [A3]. Las internacionales, solo bajo presupuesto | «Tarifa plana nacional» [M1] | Fijo ES 0,013 €/min (Standard); móvil ES entre 0,029 y 0,05 €/min según terceros [Z1]. Entrantes gratis [Z1] | Saliente a fijo 0,0178 $/min; a móvil 0,0486 $/min con identificador del EEE (0,18 $ fuera) [T1]. Entrante por número local: no publicado; 0,004 $/min por app o SIP [T1] | Spain: **no encontrado**. Genérico: saliente desde 0,005 $/min, entrante desde 0,0032 $/min y 0,002 $/min de plataforma [X1] |
| Numeración 91/93 | Sí (números españoles); precio del número adicional no encontrado | Sí; el número adicional cuesta unos 6 €/mes y cada plan incluye uno [A3] | Sí, incluida | Número 91: 1,70 € anual o 3,40 € mensual; otra página da 2 $/4 $ [Z2] | 5,50 $/mes; pide CIF y dirección en la provincia del prefijo [T1][T2] | 1 $/mes (genérico) [X1] |
| Móvil 6xx | No encontrado | Números móviles «por país». La eSIM española, «próximamente» [A3] | **Líneas móviles de empresa integradas como extensión, desde 9,95 €/línea** [M1] | No encontrado | Los móviles españoles **no se pueden usar para atención al cliente** (cambio de julio de 2025) [T2] | No encontrado |
| Webhooks de llamada | Sonando, contestada, colgada, **perdida, buzón de voz** y trabajo posterior a la llamada [R3]. No se han encontrado los campos exactos ni la firma. **¿Incluido en Smart? A confirmar** | `call.ended` unos 30 s después de colgar, con duración y grabación; `call.voicemail_left`; perdida = `missed_call_reason`; `transcription.created` [A4]. Enlaces MP3 firmados que caducan en 1 h [A4]. Según un tercero, sin cabecera de firma (solo token) [A5] | No encontrado. «Si usas un CRM sin integración, consúltanos» [M2] | API propia y webhooks de PBX (no verificado en esta búsqueda) | Total (lo construimos nosotros) | Total (lo construimos nosotros) |
| Grabación / buzón | Grabación incluida en Smart [R1] | Sí; grabaciones y buzón de voz [A4] | «Grabación conforme a RGPD» [M1] | Sí (no verificado el precio) | Sí, por minuto | Sí, por minuto |
| Transcripción | Complemento de pago, o la de HubSpot sobre su audio [R4] | Por plan e idioma, solo en llamadas grabadas [A4] | Mencionan «IA» sin detalle [M1] | No encontrado | Aparte (otro producto) | Aparte |
| Google / Gmail | Extensión para Google Workspace; Gmail y Outlook en su bandeja omnicanal [R4] | Sí (no verificado en detalle) | No encontrado | No encontrado | — | — |
| HubSpot y otros CRM | App certificada por HubSpot, unas 2.000 instalaciones, 3,9/5 [R4] | La integración más conocida del mercado (no se ha verificado la cifra) | «Consúltanos» [M2] | Integraciones básicas | — | — |
| Apps | Escritorio, web y móvil | Escritorio, web y móvil | Sí (no verificado) | Sí | Hay que hacerlas | Hay que hacerlas |
| UE / RGPD | **Alojamiento en la UE no encontrado**: hay que pedirlo por escrito | **Grabaciones y buzón en Fráncfort desde 2022**; transcripciones también; región asignada al darse de alta [A6] | Empresa española (no verificado dónde aloja) | Valoración de 2,1/5 en Trustpilot y verificación documental estricta [Z3] | EE. UU. con DPA; región configurable (no verificado) | EE. UU. |

### 1.2 Fuentes (consultadas el 17/12/2026)

- [R1] cloudtalk.io/es/precios-ringover · masip.es/blog/mas-ip-vs-ringover (comparativa 2026; la web española de Ringover,
  consultada por el buscador el 11/09/2026, da Smart a 21 € anual o 29 € mensual, sin IVA, con 3 usuarios mínimo).
- [R2] squaretalk.com/resources/ringover-pricing · appvizer.es (Business entre 44 y 49 €; no coinciden entre sí).
- [R3] support.ringover.com/hc/en-gb/articles/15206913970577-Using-our-webhooks · ringover.com/webhooks.
- [R4] ecosystem.hubspot.com/es/marketplace/apps/ringover · ringover.com/integrations ·
  support.ringover.com/hc/es/articles/14163560276753.
- [A1] squaretalk.com/aircall-pricing-explained · saasrat.com/products/aircall (2026).
- [A2] costbench.com/software/business-phone/aircall-phone (habla de una subida en octubre de 2026; otras fuentes del
  mismo periodo mantienen 30 $ y 50 $).
- [A3] clientify.com/blog/crm/alternativas-a-aircall · aircall.io/es/precios · aircall.io/es/products/esim.
- [A4] developer.aircall.io/docs/webhooks · developer.aircall.io/docs/work-with-call-data · developer.aircall.io/docs/ai-assist.
- [A5] hookdeck.com, «Guide to Aircall Webhooks» (fuente secundaria).
- [A6] aircall.io/en-gb/regional-data-hosting · aircall.io/blog/news/regional-data-storage (anuncio de octubre de 2026).
- [M1] masip.es/precios-centralita-virtual (dice «precios vigentes en diciembre de 2026, sin IVA»).
- [M2] masip.es/blog/mas-ip-vs-ringover.
- [Z1] zadarma.com/es/blog/comparativa-centralita-virtual · iavoz.pro/blog/zadarma-resena-telefonia-ip (2026).
- [Z2] zadarma.com/en/tariffs/numbers/spain/madrid · zadarma.com/en/tariffs/numbers/spain.
- [Z3] iavoz.pro/blog/zadarma-resena-telefonia-ip.
- [T1] twilio.com/en-us/voice/pricing/es · dialsheet.io (tarifas de Twilio por país, 2026).
- [T2] twilio.com/en-us/guidelines/es/regulatory · twilio.com/en-us/blog/insights/2025-july-regulatory-updates.
- [X1] telnyx.com/pricing/voice-api · developers.telnyx.com (precios) · pricingsaas.com/companies/telnyx (consultado el
  14/12/2026).
- Móviles en la centralita del operador: comunidad.movistar.es (Fusión Digital, extensiones móviles sobre VoLTE) ·
  vodafone.es (One Net).
- Prefijos: skipcall.io/es/blog/numero-virtual-empresas (Orden TDF/149/2025; rango 400 para llamadas comerciales).

**No encontrado (hay que preguntarlo a cada comercial):** la API y los webhooks de Ringover por plan, sus campos y su
firma; dónde aloja Ringover; móviles 6xx en Ringover y Aircall; el precio en euros de Aircall; la API de Más IP; las
tarifas de Telnyx para España.

---

## 2. Cómo encajaría en el CRM

### 2.1 El patrón que ya existe (correo)

`supabase/functions/conta-crm-correo-gmail` lee el buzón y llama a la RPC `conta_crm_canal_correo_apuntar(p_buzon,
p_mensajes)`, que:

1. Fija la cuenta por el buzón: `account_id` sale del buzón, nunca del mensaje.
2. Busca la ficha de la dirección. Primero `conta_crm_registro` y, si no la encuentra, un cliente del despacho con
   `_conta_crm_canal_cliente(p_cuenta, p_correo)`, que mira `conta_gc_cliente` y después `conta_cegid_cliente`,
   **siempre con `account_id = $1`** (regla 9).
3. Deja fuera lo que no es de un contacto: los buzones y las reglas del despacho (`delDespacho`), los bloqueados y lo
   masivo.
4. Lo que llega sin ficha sigue lo que diga el buzón en `desconocidos`: `ignorar`, `clasificar` (va a «Por clasificar»
   en la bandeja) o `prospecto`. Desde CW5, si es un cliente que ya existe, se marca «Cliente» y **nunca crea un
   prospecto**. El incidente del 11/12: 50 prospectos en una hora, de los que 32 eran clientes.
5. Guarda la conversación en `conta_crm_canal_conversacion` y el mensaje en `conta_crm_canal_mensaje`. Es idempotente:
   cuenta los `repetidos`.

WhatsApp ya casa por teléfono: `conta_crm_registro.telefono`, en E.164 (migración `20261211T0720_cw2_crm_correo.sql`,
línea 234).

### 2.2 El flujo de una llamada

```
Cliente llama al 91… (o el gestor llama desde la app de la centralita)
  └─ Centralita (Ringover/Aircall) ── webhook HTTPS (llamada terminada / perdida / buzón)
       └─ edge function conta-crm-llamada (pública, sin JWT; verifica token o firma)
            ├─ busca la conexión de telefonía por el id de la empresa en el proveedor → account_id
            ├─ normaliza los números a E.164 y averigua cuál es el nuestro y cuál el del cliente
            ├─ traduce el usuario del proveedor a nuestro user_id (tabla de correspondencias)
            └─ rpc conta_crm_canal_llamada_apuntar(p_conexion, p_llamadas)   ← mismo patrón que el correo
                 ├─ ficha por teléfono (registro → cliente gc → cliente cegid), con account_id
                 ├─ fuera: números del despacho, bloqueados, número oculto
                 ├─ conversación canal 'llamada' + una fila de llamada (idempotente por id del proveedor)
                 └─ perdida sin devolver → aviso «Devolver llamada» (solo filtra lo que interrumpe: regla 7)
Ficha del cliente → línea de tiempo: «☎ Entrante · 4 min · atendió <gestor>», «Perdida», «Buzón (0:42)»
```

Si el webhook falla, hace falta una **vuelta de reconciliación** cada hora: pedir a la API las llamadas de las últimas
24 h y apuntar las que falten. Es lo mismo que hace el `history_id` en Gmail.

### 2.3 Qué se guarda

Propuesta, que se confirmará contra `information_schema` al construirla. Una tabla `conta_crm_canal_llamada`:

| columna | para qué |
|---|---|
| `id`, `account_id` | siempre; RLS con `current_user_account_ids()` como el resto del canal |
| `conexion_id` | la centralita conectada (tabla `conta_crm_canal_telefonia`: proveedor, id de la empresa allí y el secreto, guardado en Vault) |
| `proveedor`, `proveedor_llamada_id` | **unique** (`account_id`, `proveedor`, `proveedor_llamada_id`): idempotencia |
| `conversacion_id` | la conversación del canal (`canal = 'llamada'`), para la bandeja y «Por clasificar» |
| `direccion` | `entrada` / `salida` |
| `resultado` | `contestada` / `perdida` / `buzon` / `fallida` |
| `numero_cliente`, `numero_nuestro` | E.164; `null` si el número está oculto |
| `user_id` | quién atendió o llamó (si se sabe) |
| `empieza_at` (timestamptz, UTC), `duracion_s`, `espera_s` | se muestran en `Europe/Madrid` (regla 4) |
| `grabada` (bool), `grabacion_ref` | **solo la referencia** del proveedor, no el audio (§2.5) |
| `resumen` | opcional, si se contrata transcripción o resumen (§3) |

Para elegir entre una tabla propia y un `conta_crm_canal_mensaje` con `canal = 'llamada'`: la propuesta es **las dos
cosas**. La conversación y una línea de mensaje («Llamada entrante · 4 min») para que la bandeja, los avisos y
«Por clasificar» funcionen sin tocar nada, y la tabla de llamada con lo que es propio del teléfono. Es una decisión de
arquitectura y la tomaría Opus en LL1.

### 2.4 Cómo se casa el número con el cliente

1. **Normalizar:** quitar espacios, puntos y guiones; convertir `0034` en `+34`; añadir `+34` a un número de 9 cifras
   que empieza por 6, 7, 8 o 9. Una función SQL, `_conta_crm_tel_e164(text)`, y la misma en TypeScript con sus pruebas
   unitarias.
2. **Buscar, siempre con `account_id`** (regla 9): `conta_crm_registro.telefono`, después los clientes de
   facturación y de contabilidad. *Hay que comprobar en `information_schema` qué columnas de teléfono tienen
   `conta_gc_cliente` y `conta_cegid_cliente` y en qué formato están: no se ha mirado en este estudio.* Un teléfono
   puede estar guardado con varios números en un mismo campo, como pasa con el correo (`regexp_split_to_array`).
3. **Un número en varias fichas** (el administrador de varias sociedades, el asesor de varios clientes): **no se
   elige**. La llamada entra en «Por clasificar» con las fichas candidatas y una persona elige. Como las reglas de
   correo, se puede dejar recordado «este número es de esta ficha» y la siguiente llamada se asigna sola. Nunca se
   pone «la primera» (regla 30).
4. **Número desconocido:** sigue el modo de la conexión (`ignorar` / `clasificar` / `prospecto`), por defecto
   **`clasificar`**. Lo de CW5 vale igual aquí: un cliente que ya existe no crea prospecto.
5. **Número oculto:** se guarda la llamada sin número, en «Por clasificar», y se puede asignar a mano.
6. **Llamadas internas** entre extensiones del despacho: no se guardan.

### 2.5 Quién ve qué

- **Que hubo una llamada** (fecha, duración, quién atendió y el resultado): todo el que ve la ficha, como el correo.
- **La grabación y la transcripción:** solo quien lleva la ficha (sus responsables) y los roles de dirección. Cada
  escucha queda apuntada (quién y cuándo). El audio **no se copia a Supabase**: la edge function pide al proveedor un
  enlace firmado cuando alguien pulsa «Escuchar». Así hay menos datos personales en nuestro lado, y el plazo de
  conservación lo controla un solo sitio. *Ojo con Aircall: sus enlaces caducan en 1 h y recomiendan descargarlos
  enseguida [A4]. Hay que confirmar que la API permite volver a pedirlos más tarde. Si no lo permite, hay que copiar
  el audio a un bucket privado alojado en la UE.*
- **Las llamadas que no son de clientes** (personales, proveedores): no se guardan. Con `clasificar`, se quedan en
  «Por clasificar» y se pueden ignorar o bloquear.

### 2.6 Móviles: el límite real

| Caso | ¿Llega al CRM? | Cómo |
|---|---|---|
| El cliente llama al 91/93 de la centralita | Sí | Es lo normal |
| El gestor llama desde la app de la centralita (móvil o escritorio) | Sí | Sale con el 91 o con su número directo |
| El cliente llama al **móvil de empresa** (SIM de operador) | **No**, salvo que esa línea esté integrada en la centralita | Integrar la línea: Más IP desde 9,95 €/línea [M1], Movistar Fusión Digital o Vodafone One Net. En Ringover y Aircall no se ha encontrado; la eSIM de Aircall, «próximamente» [A3] |
| El cliente llama al **móvil personal** del gestor | **No**, y no debe | Avisar a los clientes del número nuevo; las llamadas personales no se recogen |
| WhatsApp (voz) | No por esta vía | Va por el canal de WhatsApp |

Twilio no deja usar móviles españoles para atención al cliente [T2]. La salida limpia es **dar a cada gestor un número
directo fijo (91/93) en la app** y, poco a poco, que los clientes pasen a usarlo.

---

## 3. Regulación (qué comprobar con un abogado; esto no es asesoría legal)

1. **Aviso de grabación.** Si se graba, quien llama tiene que saberlo antes de empezar. Lo habitual es informar por
   capas: una locución breve («esta llamada puede grabarse para…; más información en …») y el detalle en la web. Hay
   que comprobar el texto exacto y cómo avisar en las **llamadas salientes**, donde no hay locución.
2. **Base legal (art. 6 RGPD).** ¿Interés legítimo, ejecución del contrato de gestoría, consentimiento? Puede cambiar
   según la finalidad (calidad, prueba de un encargo o formación). *Solo registrar que hubo una llamada (los
   metadatos, sin audio) es mucho menos delicado que grabar. Se puede empezar sin grabar.*
3. **Plazo de conservación, uno por finalidad**, con borrado automático. La transcripción tiene su propia finalidad y
   su propio plazo. Hay que fijarlo (por ejemplo, 30 días, 1 año, o mientras dure el encargo) y comprobar si el
   proveedor puede borrar solo.
4. **Dónde se guardan los audios.** Hay que firmar un contrato de encargado del tratamiento (art. 28) con el
   proveedor, con la lista de subencargados. Hay que saber si la transcripción o la IA **sacan datos de la UE**
   (transferencias internacionales). Aircall dice que todo se queda en Fráncfort [A6]. Ringover, sin confirmar.
5. **Control laboral de los propios empleados** (arts. 87–89 LOPDGDD y el Estatuto de los Trabajadores): grabar y medir
   las llamadas de los gestores es tratar sus datos. Hay que informarles antes, por escrito, y quizá a la representación
   de los trabajadores.
6. **Categorías especiales.** En las llamadas de una gestoría (laboral, renta) salen bajas médicas, discapacidad o
   afiliación sindical. ¿Hace falta una evaluación de impacto (EIPD), sobre todo con transcripción automática?
7. **Secreto profesional y deber de confidencialidad** de la gestoría frente a terceros (el proveedor y su IA).
8. **Derecho de acceso:** el cliente puede pedir copia de su grabación. La AEPD ha resuelto reclamaciones por esto.
   Hay que tener un procedimiento para darla.
9. **Numeración y llamadas comerciales:** la Orden TDF/149/2025 reserva un rango (400) a las llamadas comerciales.
   Hay que confirmar que las llamadas de la gestoría a sus propios clientes no entran ahí.

Fuentes orientativas: resoluciones de la AEPD (aepd.es, por ejemplo AI/00433/2022) y skipcall.io/es/blog/grabacion-llamadas-empresa-rgpd
(fuente comercial). **No se ha encontrado una guía de la AEPD específica sobre grabar llamadas** de atención al
cliente.

---

## 4. Costes estimados

**Hipótesis:**
- Un usuario es una persona con licencia de la centralita. Cada usuario tiene un número directo, y hay además un número
  general.
- 21 días laborables al mes. Por usuario, 300 min salientes al mes (40 % a fijos y 60 % a móviles) y 400 min entrantes.
  Esto solo importa en los proveedores que cobran por minuto.
- Pago anual y precios de lista, sin IVA. Sin transcripción ni IA (se cotizan aparte).
- Cambio orientativo: 1 $ ≈ 0,95 € (no se ha buscado el tipo del día).
- No incluye las horas de desarrollo propio (§5) ni las líneas móviles integradas.

| €/mes (aprox.) | 10 usuarios | 25 usuarios | 50 usuarios | Notas |
|---|---|---|---|---|
| **Ringover Smart** (21 €) | **210** | **525** | **1.050** | Llamadas nacionales incluidas [R1]. Números adicionales, sin precio encontrado |
| Ringover Business (≈47 €) | 470 | 1.175 | 2.350 | Si la API o la transcripción solo vienen en Business |
| **Aircall Essentials** (30–40 $) | 285–380 | 715–950 | 1.425–1.900 | + unos 6 €/mes por número adicional [A3]: con 1 por usuario, + 54 / 144 / 294 € |
| Aircall Professional (50–67 $) | 475–635 | 1.190–1.590 | 2.375–3.180 | Más funciones de IA y análisis |
| **Más IP** (13,95 €) | 140 | 350 | 700 | API sin confirmar. + 9,95 € por cada móvil integrado |
| **Zadarma** Empresa (36 €) + minutos | ≈ 140 | ≈ 300 | no se sabe | Saliente ≈ 0,013 × 120 + 0,04 × 180 ≈ 8,8 € por usuario; números a 1,70 €. Límite de usuarios del plan Empresa: no encontrado |
| **Twilio** (por minuto) | ≈ 170 | ≈ 430 | ≈ 860 | 0,0178 × 120 + 0,0486 × 180 + 0,004 × 400 + 5,50 por número ≈ 18 $ por usuario. **Más el teléfono, que hay que construirlo:** semanas de trabajo y mantenimiento |
| **Telnyx** | no se sabe | no se sabe | no se sabe | Sin tarifas de España publicadas |

**Desarrollo propio (con cualquier proveedor de tipo A):** unas 2.300 líneas en ocho piezas (§5), sin coste de
licencias aparte.

---

## 5. Recomendación, riesgos y piezas de trabajo

### 5.1 Recomendación

**Ringover Smart, con las dos condiciones de arriba** (API y webhooks en Smart, datos en la UE), por cuatro razones:

1. **Precio:** 21 €/usuario con llamadas nacionales incluidas; es la mitad o menos que Aircall a igualdad de uso.
2. **Los eventos que necesitamos:** perdida, buzón de voz, colgada y contestada [R3].
3. **Empresa europea con presencia en España**, app de móvil y escritorio, y una integración con HubSpot muy usada
   [R4]. Esto demuestra que su API aguanta un CRM.
4. **Grabación incluida** en Smart, aunque al principio no se use.

**Alternativa: Aircall**, si Ringover no confirma las condiciones. Su API es la mejor documentada [A4] y el alojamiento
en la UE está confirmado [A6]. A cambio, cuesta más, cobra en dólares y exige un mínimo de 3 licencias.

**Descartados por ahora:** Twilio y Telnyx (habría que construir el teléfono), Zadarma (reputación y límite de
usuarios dudosos) y Más IP como primera opción (API sin documentar). Más IP vuelve a ser candidata si los **móviles
de empresa integrados** son imprescindibles; en ese caso hay que pedirle su API.

**Diseño independiente del proveedor:** la edge function lleva un adaptador por proveedor (`ringover.ts`,
`aircall.ts`) que traduce el evento a una forma común. La base y la pantalla no saben qué centralita hay detrás.
Cambiar de proveedor sería escribir un adaptador nuevo.

**Por fases:** primero **solo los metadatos** (quién, cuándo, duración, perdida), sin grabar. La grabación y la
transcripción llegan después de que el abogado dé el visto bueno (LL7).

### 5.2 Riesgos

| Riesgo | Cómo se mitiga |
|---|---|
| Los clientes siguen llamando a los móviles y el CRM no ve esas llamadas | Número directo fijo por gestor en la app; avisar a los clientes; integrar los móviles de empresa si hace falta (§2.6) |
| La API no está incluida en el plan barato | Pedirlo por escrito antes de firmar |
| Se pierden webhooks (caídas o reintentos) | Idempotencia por id del proveedor y reconciliación cada hora por la API |
| Un número de varias fichas se asigna a la equivocada | Nunca se elige: va a «Por clasificar» con las candidatas (§2.4) |
| Los avisos de «Devolver llamada» se convierten en ruido | Solo para fichas de cliente y llamadas perdidas sin devolver en X horas (regla 7) |
| Problema legal por grabar | Empezar sin grabar; la grabación, en LL7, con el visto bueno del abogado |
| Los enlaces de grabación caducan (Aircall, 1 h) | Pedir el enlace cuando se abre; si la API no deja, copiarlo a un bucket privado en la UE |
| Webhook público sin firma (Aircall, según un tercero) | Token secreto por conexión, comparación en tiempo constante y comprobar el id de la empresa |
| Dependencia de un solo proveedor | Adaptador por proveedor (§5.1) |

### 5.3 Piezas de trabajo

Ordenadas por dependencias. Tamaño = líneas cambiadas aproximadas (código y pruebas).

| PR | Qué | Tamaño | Modelo | Depende de |
|---|---|---|---|---|
| **LL0** | Decisión y contrato con el proveedor: preguntas del §6 y las del comercial (API por plan, UE, móviles, DPA). Sin código | — | Julio + Opus para revisar la oferta | nada |
| **LL1** | Base: `conta_crm_canal_telefonia` (la conexión, con su secreto en Vault), `conta_crm_canal_llamada`, `_conta_crm_tel_e164`, búsqueda de ficha por teléfono (registro, gc y cegid, con `account_id`), RPC `conta_crm_canal_llamada_apuntar` (idempotente, con «Por clasificar» y CW5) y RLS. Tanda propia y ensayo | 450 | **Opus** (el modelo de datos y su encaje con conversación y mensaje); después, Sonnet | LL0 (solo el nombre del proveedor; el esquema no depende de él) |
| **LL2** | Edge function `conta-crm-llamada`: webhook público con token o firma, adaptador del proveedor elegido, correspondencia de usuarios y reconciliación cada hora. Unitarias con webhooks de ejemplo inventados | 400 | Sonnet | LL1 |
| **LL3** | Ajustes → Teléfono: conectar la centralita, ver su estado, asignar a cada usuario del proveedor una persona del equipo, el modo de desconocidos y probar el webhook («Recibida una llamada de prueba a las 10:42», regla 8) | 300 | Sonnet | LL2 |
| **LL4** | Línea de tiempo de la ficha: el tipo «llamada» (icono, dirección, duración, resultado, quién) y un filtro por tipo | 250 | Sonnet | LL1; la línea de tiempo del plan de la ficha |
| **LL5** | «Por clasificar» con llamadas: reutilizar `ClasificarCanal` con las fichas candidatas cuando el número es de varias; recordar «este número es de esta ficha» y bloquear | 250 | Sonnet | LL1, LL4 |
| **LL6** | «Devolver llamada»: aviso o tarea por llamada perdida de un cliente sin devolver, con umbral (regla 7); se cierra sola si se devuelve la llamada | 200 | Sonnet | LL2, LL4 |
| **LL7** | Grabación y resumen: botón «Escuchar» con enlace bajo demanda, permisos por rol o responsable, registro de escuchas y plazo de borrado. **Solo con el visto bueno del abogado** | 350 | Opus (permisos y legal); después, Sonnet | LL4 y la consulta legal |
| **LL8** | Llamar desde la ficha (click-to-call con la app o la API del proveedor) | 100 | Sonnet | LL3 |

La e2e de LL2 a LL6 simula el webhook contra staging: no hacen falta llamadas reales. El webhook de ejemplo lleva
números y nombres inventados (T11).

---

## 6. Preguntas para Julio

1. **¿Qué números usan hoy los clientes para llamar?** ¿Un fijo general, fijos por oficina, los móviles de empresa
   (cuántos y de qué operador) o los personales? Es lo que más decide el proyecto (§2.6).
2. **¿Cuántas personas necesitan teléfono**, ahora y dentro de un año? ¿Recepción o una cola común para repartir
   llamadas?
3. **¿Se quiere grabar?** ¿Todas las llamadas, solo algunas, o empezamos sin grabar? ¿Transcripción o resumen con IA?
4. **¿Se pueden portar los números** de ahora a la centralita? ¿Hay permanencia con el operador actual?
5. **¿Los móviles de empresa tienen que entrar sí o sí?** Si es así, se reabre Más IP o la centralita del operador.
6. **¿Quién puede escuchar una grabación?** ¿Solo los responsables de la ficha, también dirección, o nadie al
   principio?
7. **Las llamadas de números desconocidos:** ¿«Por clasificar», ignorar o prospecto? (Recomendación: «Por
   clasificar».)
8. **¿Hay presupuesto mensual tope?** ¿Pago anual (más barato) o mensual (sin permanencia)?
9. **¿Hay abogado o delegado de protección de datos** para revisar §3 antes de LL7?
10. **¿Para Folvy también** (otro producto, otra cuenta), o solo para Sumied?
