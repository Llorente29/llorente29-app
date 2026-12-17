# Estudio · La bandeja de correo del CRM frente a Gmail

17/12/2026 · Solo estudio: aquí no hay código, ni rama, ni PR. Todo lo que se afirma está comprobado en el código, con su ruta y su línea.
No se ha podido ver ninguna captura de la bandeja: en `docs/conta/capturas/crm` solo hay capturas de la ficha.

Objetivo de Julio: que la bandeja sea tan cómoda como estar dentro de Gmail.

---

## 1. Qué hace hoy la bandeja

Las piezas son estas:

- **Pantalla:** `src/modules/conta/crm/Bandeja.tsx`, con 813 líneas y cuatro columnas: vistas, lista, conversación y ficha.
- **Filtros, horas y limpieza del html:** `bandejaModelo.ts`.
- **Llamadas al servidor:** `canal.ts`.
- **Sincronización con Gmail y envío:** `supabase/functions/conta-crm-correo-gmail/` (`index.ts` y `correo.ts`).
- **Funciones que no tienen que ver con la bandeja:**
  - `conta-envio-gmail` sirve para mandar facturas desde el Gmail de la empresa y solo tiene permiso para enviar.
  - `send-email` y `account-email` mandan correos de la plataforma por Resend.
  - El chat interno del equipo (`crm/chat/`) tampoco tiene que ver con el correo.

| Función | Hoy | Dónde |
|---|---|---|
| **Lista** | Muestra las conversaciones abiertas y las cerradas de los últimos 30 días, cada una con su último mensaje y su ficha. Cada fila lleva avatar, quién escribe, asunto, primeras líneas, hora corta, cuánto lleva esperando (en rojo desde 2 h), adjuntos, hasta 2 etiquetas, el paso de la ficha y quién la lleva. | `canal.ts:177` (`conta_crm_canal_bandeja`), `Bandeja.tsx:333-369`, `bandejaModelo.ts:85` |
| **Vistas** | Para mí, Sin asignar, Sin contestar (con su cifra), Todas, Por clasificar, Clientes sin ficha y Cerradas. Hay filtro por canal (correo o WhatsApp) y por etiqueta de Gmail. | `bandejaModelo.ts:8-60`, `Bandeja.tsx:208-215` |
| **Hilos** | Una conversación es **un contacto en un canal**, no un hilo de Gmail. Todos los correos de esa persona, sean del asunto que sean, salen juntos. Se muestran los 100 últimos mensajes; los anteriores van plegados («N mensajes más») y el último sale abierto. | `canal.ts:124-130` (`limit(100)`), `Bandeja.tsx:513-524` |
| **Lectura** | El cuerpo entero (html o texto) y los adjuntos **se piden a Gmail al abrir el mensaje** y no se guardan en Sumied. El html se pinta en un marco sin scripts y lo citado queda escondido tras «…». En la base solo se guarda el *snippet* (los primeros 2000 caracteres) y el asunto. | `Bandeja.tsx:579-680`, `canal.ts:193`, `correo.ts:205` |
| **Responder** | **Solo texto plano**, desde la dirección por la que llegó y en el mismo hilo (`In-Reply-To`, `References` y `threadId`). Se envía con Ctrl+Intro y el aviso dice a quién y desde dónde se mandó. **Solo se puede contestar si el contacto tiene ficha.** El correo no sale al momento: espera en una cola que se repasa cada minuto y reintenta a los 1, 5, 15, 60 y 180 minutos. | `Bandeja.tsx:434-442, 536-560`, `canal.ts:132`, `correo.ts:304-335`, `index.ts:383-420` |
| **Para, CC y CCO** | El destinatario es siempre el contacto de la conversación. **No se pueden poner CC ni CCO, ni varios destinatarios, ni cambiar el asunto.** | `index.ts:404-406` (`para: m.para`) |
| **Reenviar** | **No existe.** | — |
| **Adjuntos al leer** | Se ven con nombre, tipo y tamaño, y se pueden abrir o guardar. Cada uno se baja de Gmail como base64 a través de la función. | `Bandeja.tsx:682-728`, `canal.ts:200`, `index.ts:167-185` |
| **Adjuntos al escribir** | **No se puede adjuntar nada:** el correo es `multipart/alternative` con texto y html, sin anexos. | `correo.ts:317-320` |
| **Búsqueda** | Busca, sin tener en cuenta las tildes, en lo que ya está cargado en pantalla: persona, asunto y ficha. **No busca en el cuerpo ni en Gmail, ni en lo cerrado hace más de 30 días.** | `bandejaModelo.ts:47` |
| **Etiquetas** | Se **leen** las etiquetas de usuario de Gmail; sirven para filtrar y para proponer reglas. **No se pueden poner ni quitar desde Sumied.** | `index.ts:325-329`, `correo.ts:152` |
| **Archivar** | «Cerrar» (tecla `e`) cierra la conversación **en Sumied**; en Gmail no se toca. Cerrada sigue 30 días en «Cerradas» y se puede reabrir. | `Bandeja.tsx:146-156` |
| **Leído / no leído** | **No existe para el correo.** Hay tres estados: sin contestar, contestada y cerrada. Las únicas cifras de «sin leer» son las de las **notas internas**. Gmail tampoco se entera, porque el permiso es solo de lectura. | `canal.ts:21`, `Bandeja.tsx:101-107` |
| **Borradores** | **No hay.** Si se cambia de conversación, el texto escrito se pierde, porque es estado local de la conversación. | `Bandeja.tsx:536-552` |
| **Firma** | **No hay firma de correo:** el html sale sin firma. La «firma» que existe es la del WhatsApp inteligente, que pone el nombre de quien escribe. | `correo.ts:306`, `NumeroInteligente.tsx:64` |
| **Envío programado y deshacer envío** | No hay. Como el envío espera en la cola un minuto, se podría deshacer, pero no se ofrece. | — |
| **Atajos de teclado** | `j`/`k` o las flechas para moverse, `e` para cerrar, `r` para contestar, `/` para buscar, Esc para salir y Ctrl+Intro para enviar. | `Bandeja.tsx:158-172` |
| **Sincronización** | **Por sondeo, no push.** Hay una tarea cada minuto (`conta-crm-canal-repaso`). En cada pasada entran como mucho **10 buzones** de los que llevan más de 2 min sin repasar, y como mucho **200 mensajes** por buzón, usando el `historyId`. La primera vez se traen 30 días; si Gmail ha perdido el `historyId`, solo 7. **Solo se guarda lo de contactos con ficha** (o lo que diga el ajuste «desconocidos»). La pantalla vuelve a pedir la lista cada 30 s. Un correo tarda en verse entre 1 y 3 min, más aún con muchos buzones. | `20261210T1830_cw1_crm_whatsapp.sql:415`, `index.ts:281-308, 320-368, 434-437`, `correo.ts:32-35`, `Bandeja.tsx:52` |
| **¿Bidireccional?** | **No.** Gmail → Sumied es solo lectura (`gmail.readonly`) y Sumied → Gmail solo envía (`gmail.send`). Ni leído, ni archivado, ni etiquetas, ni borradores vuelven a Gmail. Lo que se archiva o se lee en Gmail tampoco cambia nada en Sumied. | `correo.ts:19-21` |
| **Varios buzones** | Cada persona tiene su Gmail y además hay buzones compartidos de la cuenta, con reglas por dirección («lo que llegue a altas@ es de X y se contesta desde altas@») y reglas propuestas a partir de las etiquetas. | `BuzonesCanal.tsx`, `AjustesCorreo.tsx`, `index.ts:97-138, 200-230` |
| **Asignar** | Un desplegable de responsable, más «Crear tarea» enlazada a la conversación. Además, notas internas en el hilo, en amarillo y con menciones. «Pasar a…» con nota solo existe para WhatsApp. | `Bandeja.tsx:466-490, 424-433, 531-535` |
| **Enlazar al cliente** | Con ficha, la columna derecha muestra paso, importe, responsable y datos. Sin ficha, se puede crear el prospecto o la ficha, decir «es de esta ficha» o ignorar a la persona o su dominio. Si quien escribe ya es cliente del despacho, se dice. | `Bandeja.tsx:733-800`, `ClasificarCanal.tsx`, `canal.ts:145` |
| **Línea de tiempo de la ficha** | Cada correo apuntado crea una actividad `correo_entrada` o `correo_salida` con remitente, asunto y snippet. En la ficha se ve como «Correo recibido de …» o «Correo enviado desde …», **sin enlace a la conversación**. | `cw5…clasificar.sql:269, 327`, `clientes/ficha/modelo.ts:208-209`, `SeccionActividad.tsx` |

**Resumen:** la bandeja es buena como **mesa de trabajo de equipo**: vistas por responsable, «sin contestar» con su espera, notas internas, tareas y ficha al lado. Esa parte es más de CRM que de Gmail. Donde se queda corta es como **cliente de correo**: no tiene leído/no leído, ni CC, ni adjuntos al escribir, ni reenviar, ni redactar un correo nuevo, ni borradores, ni firma, ni formato, ni búsqueda de verdad, y no sincroniza nada de vuelta a Gmail.

---

## 2. Paridad con Gmail y con los CRM de bandeja compartida

Las referencias son Gmail, HubSpot (bandeja de conversaciones), Front, Missive y Attio.

- **Peso** es lo que nota un gestor de despacho: **A** lo usa a diario y su falta hace volver a Gmail; **B** se nota cada semana; **C** es un detalle.
- **Tamaño de la pieza:** **S** cabe en un PR pequeño de una sesión, **M** es un PR normal y **L** es varias piezas o lleva base y función.

| Falta | Quién lo tiene | Peso | Tamaño | Nota |
|---|---|---|---|---|
| **CC, CCO y varios destinatarios** al contestar, y **contestar a todos** | Todos | A | M | Hay que cambiar la cola (`para` como lista, con `cc` y `bcc`), `correoEntero` y la pantalla. En el despacho hay mucho correo con el asesor en copia. |
| **Adjuntar archivos** al contestar | Todos | A | L | Subida a Storage, MIME `multipart/mixed` y, por encima de unos 5 MB, subida de tipo *upload* a la API de Gmail. Los ficheros pueden venir del ordenador o de los documentos del cliente. |
| **Redactar un correo nuevo** a una ficha, sin que haya conversación | Todos | A | M | Hoy solo se puede contestar. La ficha manda a la bandeja (`Escribir.tsx:108`), pero en la bandeja no hay «Nuevo». |
| **Leído / no leído** por persona, en negrita y con su cifra | Todos | A | M | Es estado propio de Sumied, por usuario. Que llegue a Gmail depende de la pieza de permisos de la sección 3. |
| **Reenviar**, con sus adjuntos | Todos | A | M | Depende de poder adjuntar. Si es a un compañero, es «Pasar a…», que ya existe en WhatsApp. |
| **Firma** por persona y por buzón, en html | Todos | A | S | Guardada en los ajustes del correo y añadida en `correoEntero`. |
| **Respuesta con formato** (negrita, listas, enlaces) y **cita del correo anterior** | Gmail, Front, Missive | B | M | Un editor sencillo. La cita hace que el cliente vea el hilo en su programa de correo. |
| **Borradores** que se guardan solos y aguantan cambiar de conversación o recargar la página | Todos | A | S/M | Basta un borrador en Sumied. Llevarlo a Gmail necesita `gmail.compose`. |
| **Plantillas y respuestas rápidas** para correo | Front, HubSpot, Missive | B | S | Ya hay plantillas para WhatsApp (`p_plantilla` en `conta_crm_mandar_mensaje`). |
| **Búsqueda de verdad**: en el cuerpo, en lo cerrado y en el histórico | Todos | A | M/L | Se puede buscar en la base por snippet y asunto, o lanzar la búsqueda de Gmail (`q=`) del buzón y traer lo que encuentre. |
| **Hilo por asunto** dentro del contacto, o separar los hilos | Gmail, Front | B | M | Hoy todo el correo de una persona va en un solo chorro. Lo ideal es agrupar por el `hilo` de Gmail, que ya se guarda (`conta_crm_canal_mensaje.hilo`), dentro de la conversación. |
| **Archivar, leer y etiquetar de vuelta en Gmail** (bidireccional) | Front, Missive, HubSpot | B | L | Necesita `gmail.modify`, reconectar todos los buzones y leer también los cambios de etiquetas del historial. |
| **Posponer** («recuérdamelo el lunes») | Gmail, Front, Missive, Superhuman | B | S/M | Se puede hacer en Sumied: un estado `pospuesta_hasta` y la pasada de cada minuto la vuelve a abrir. |
| **Programar el envío** | Gmail, Front, Missive | C | S | La cola ya tiene `proximo intento`, así que basta reutilizarla con una fecha. |
| **Deshacer el envío** durante unos 10 s | Gmail | B | S | La cola ya da ese margen; falta el botón en el aviso. |
| **Correo «en directo»**, que entre en segundos | Todos | B | M/L | Hoy tarda de 1 a 3 min por el sondeo. Se puede dar el paso a push con Pub/Sub (sección 3). La pantalla, además, se refresca por intervalo y no en tiempo real. |
| **Colisión**: «X está escribiendo o viendo esto» | Front, Missive, HubSpot | B | S/M | Presencia con Supabase Realtime. Evita que dos personas contesten lo mismo al cliente. |
| **Comentarios internos con @mención** | Front, Missive, HubSpot | — | hecho | Ya existe (notas internas, CRM05). |
| **Asignar y repartir** | Front, HubSpot | — | hecho / parcial | La asignación está hecha. Las colas y «Pasar a…» del correo funcionan solo en WhatsApp: llevarlas al correo es S. |
| **Plazos de respuesta (SLA) e informes de tiempos** | Front, HubSpot | B | M | Ya se calcula la espera y se pinta en rojo desde 2 h; faltan el informe y los objetivos. |
| **Abrir en Gmail** (enlace al mensaje) | Front, Missive | C | S | Con el `gmail_id` ya guardado se puede montar el enlace al mensaje. |
| **Más atajos** (`a` contestar a todos, `f` reenviar, `c` redactar, `#`, `u`, `?` ayuda) | Gmail, Superhuman | C | S | |
| **Seguimiento de correos de fuera del despacho** con contactos sin ficha | Attio, HubSpot | B | — | Es una decisión, no una pieza: hoy solo se guarda lo de contactos con ficha (ver preguntas). |
| **Móvil** | Todos | B | M | La bandeja tiene 4 columnas y habría que revisarla en el teléfono. No se ha comprobado en este estudio. |

---

## 3. Límites técnicos

### Permisos de Google

Hoy se piden `gmail.readonly` y `gmail.send` (`correo.ts:19-21`).

- Para marcar como leído, archivar o etiquetar hace falta **`gmail.modify`**. Para borradores en Gmail, **`gmail.compose`**.
- Los dos son permisos *restringidos*. Como la app se da de alta **dentro del Workspace del despacho** (`FALTA_ALTA_CRM`, `correo.ts:26`), al ser interna no necesita la verificación ni la auditoría de seguridad (CASA) que Google exige a las apps públicas. Para un despacho con Gmail personal (@gmail.com) o de otro Workspace sí haría falta.
- **Cambiar los permisos obliga a reconectar todos los buzones**: el `prompt=consent` vuelve a salir.

### Cuotas de la API

- Por usuario hay un máximo de unas 250 unidades por segundo.
- Coste de cada llamada: `messages.get` 5, `history.list` 2, `messages.send` 100, `attachments.get` 5, `watch` 100. El sondeo actual, con 10 buzones por minuto, va muy por debajo.
- El límite real es el de **envío**: unos 2.000 correos al día por usuario de Workspace, y el de destinatarios por mensaje. Para un despacho no es un problema.

### Historial

- El `historyId` caduca: Google garantiza como mínimo una semana. Si caduca, el código vuelve a leer **solo 7 días** (`index.ts:300`) y se perdería lo anterior si un buzón ha estado más tiempo caído. Hay que avisar en pantalla cuando ocurra.
- La primera conexión se trae 30 días.
- El tope de 200 mensajes por pasada solo avanza el `historyId` cuando la pasada lee todo (`index.ts:332, 363-366`). Está bien, pero con un buzón muy cargado el retraso se acumula.

### Adjuntos grandes

- **Al leer:** hoy el adjunto entero pasa como base64 por la función y por JSON hasta el navegador (`canal.ts:200-206`). Para PDF de decenas de MB conviene una descarga en *streaming*, o una URL firmada de corta duración.
- **Al enviar:** en `messages/send` con JSON, el `raw` tiene un límite práctico de unos 5 MB; más allá hace falta la subida `uploadType=multipart` o `resumable`, hasta 35 MB. Gmail no deja pasar de 25 MB de adjuntos; por encima, lo que se hace es mandar un enlace (a Drive o a un enlace de Sumied).

### Tiempo real

- **Hoy:** la tarea de cada minuto, la condición de «más de 2 min sin repasar» y el límite de 10 buzones por pasada (`index.ts:434-437`) dan un retraso de 1 a 3 min con pocos buzones, y crece de forma lineal con muchos. La pantalla vuelve a pedir la lista cada 30 s.
- **Push de verdad:** `users.watch` con **Cloud Pub/Sub**. Google avisa a un *topic*, que llama a una función (webhook), y la función lee el `history` de ese buzón. Hay que renovar el *watch* antes de 7 días (una vez al día) y mantener el sondeo como red de seguridad. Necesita un topic de Pub/Sub en el proyecto de Google Cloud de Sumied y dar permiso de publicación a `gmail-api-push@system.gserviceaccount.com`.
- **En la pantalla:** Supabase Realtime sobre `conta_crm_canal_conversacion` y `conta_crm_canal_mensaje` en lugar del intervalo de 30 s.

### Privacidad (ya se cumple)

El cuerpo no se guarda y se pide a Gmail con la RLS de quien lo abre (`index.ts:150-160`). Si se añade búsqueda en el cuerpo, habrá que decidir si se guarda el texto, o si se busca en Gmail en el momento.

---

## 4. Cómo debe salir cada correo en la línea de tiempo de la ficha

Hoy sale como «Correo recibido de X · asunto · snippet», sin enlace (`ficha/modelo.ts:208-209`). Lo que se propone:

1. **Un momento por hilo de Gmail, no por mensaje.** Por ejemplo: «Correo · *Renta 2026: documentación* · 4 mensajes · último de [cliente], hace 2 h». Los mensajes se despliegan dentro y así un intercambio largo no inunda la línea de tiempo. La clave es el `hilo`, que ya se guarda.
2. **Datos visibles en cada correo:**
   - El sentido (recibido o enviado), con icono y color distintos.
   - Quién lo mandó: el contacto, o la persona del despacho y el buzón.
   - Para y CC, plegados.
   - El asunto y las dos primeras líneas del snippet.
   - Un clip con el número de adjuntos.
   - Si está **sin contestar** y cuánto lleva esperando.
3. **Acciones en la propia fila:**
   - «Abrir en la bandeja», que lleve a la conversación y al mensaje, por ejemplo con `?conversacion=…&mensaje=…`.
   - «Contestar» desde la ficha.
   - Abrir los adjuntos.
   - «Abrir en Gmail».
4. **Las notas internas de la conversación** salen en la línea de tiempo como notas (amarillo) junto al hilo, nunca mezcladas con el correo.
5. **El filtro «Conversaciones»** se divide en Correo y WhatsApp. El de correo deja escoger un buzón cuando hay varios.
6. **Lo enviado desde la bandeja y lo enviado desde Gmail** salen igual: los dos llegan por la sincronización. Ya se evita que un correo salga dos veces gracias al Message-ID (`index.ts:414-420`).
7. **Los documentos adjuntos que llegan de un cliente** podrían proponerse para guardarlos en sus documentos (por ejemplo, para la Renta). Es una pieza aparte, y es lo que más valor de despacho añade frente a un Gmail.

---

## 5. Plan en piezas

Orden propuesto: lo que más pesa y menos depende, primero.

| # | Pieza | Tamaño | Modelo | Depende de |
|---|---|---|---|---|
| P1 | **Leído / no leído por persona** en Sumied: negrita, cifra y `u` para marcar sin leer | M (base y pantalla) | Sonnet | — |
| P2 | **Firma html** por persona y buzón, con la cita del anterior al contestar | S | Sonnet | — |
| P3 | **Borrador local** que aguanta cambiar de conversación y recargar, más **deshacer envío** en el aviso | S | Sonnet | — |
| P4 | **Para, CC, CCO y contestar a todos**, con el asunto editable | M (cola, función y pantalla) | Sonnet. El diseño de la cola, con Opus | — |
| P5 | **Redactar un correo nuevo** desde la bandeja y desde la ficha | M | Sonnet | P4 |
| P6 | **Adjuntar al enviar** (Storage, `multipart/mixed` y subida de tipo *upload*) y **reenviar** | L | Opus para el diseño, Sonnet para construirlo | P4 |
| P7 | **Hilos por asunto** dentro de la conversación, y en la línea de tiempo de la ficha con enlace a la bandeja (sección 4) | M | Opus para el diseño, Sonnet para construirlo | — |
| P8 | **Búsqueda en Gmail** desde la bandeja (`q=` del buzón) más la búsqueda en lo cerrado | M | Sonnet | — |
| P9 | **Tiempo real**: Realtime en la pantalla y luego push de Gmail con Pub/Sub, renovación del *watch* y sondeo de respaldo | L (pantalla S, más push L) | Opus | Alta de Pub/Sub en Google Cloud (lo hace Julio) |
| P10 | **Bidireccional con Gmail** (`gmail.modify`): leído, archivado y etiquetas en los dos sentidos | L | Opus | Reconectar todos los buzones; P1 |
| P11 | **Posponer, programar el envío, plantillas de correo y más atajos** | S cada una | Sonnet | P3 (programar) |
| P12 | **Colisión**: «X está viendo o escribiendo» | S/M | Sonnet | — |
| P13 | **Guardar los adjuntos del cliente en sus documentos** | M | Opus para el diseño | P7 |

P1, P2, P3 y P4 juntas ya quitan la mayor parte de las razones para volver a Gmail en el día a día.

### Preguntas para Julio

1. **¿Bidireccional con Gmail?** Si el equipo seguirá abriendo Gmail a la vez, lo leído y lo archivado tienen que coincidir en los dos sitios (P10, con `gmail.modify` y reconectar todos los buzones). Si la bandeja va a ser *el* sitio, basta con el estado de Sumied (P1). ¿Cuál de los dos?
2. **¿El «leído» es por persona o compartido por buzón?** Por ejemplo, en un buzón compartido como altas@: si lo lee uno, ¿queda leído para todos?
3. **¿Se debe poder contestar a alguien sin ficha?** Hoy no se puede: hay que crearle la ficha antes.
4. **¿Se guarda el correo de quien no tiene ficha?** Hoy se descarta, salvo el ajuste «desconocidos». Si no se guarda, no se puede buscar luego.
5. **¿Se busca dentro del cuerpo?** Hay dos caminos: guardar el texto en Sumied (más rápido, pero hoy no se guarda a propósito) o buscar en Gmail en el momento.
6. **¿Hilos por asunto o un chorro por persona?** Lo que se ve hoy es un único chorro por persona.
7. **¿Alta de Pub/Sub en Google Cloud** para que el correo entre en segundos? ¿O basta con 1 a 3 minutos?
8. **Firma:** ¿la pone cada persona o se usa una única del despacho con el nombre de quien escribe?
9. **Adjuntos de clientes:** ¿se proponen para guardar en sus documentos (Renta, etc.)?
