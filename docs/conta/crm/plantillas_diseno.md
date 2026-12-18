# Plantillas del CRM: diseño (18/12/2026)

> Encargo de la coordinadora del CRM (cuenta B). Es **estudio y diseño**: no se construye
> nada. Producto: **Sumied**. Maqueta con datos inventados:
> [`plantillas_maqueta.html`](plantillas_maqueta.html), con la piel del CRM. **Segunda vuelta (18/12,
> noche):** comparativa contrastada con las páginas de ayuda (§2.1), lo que ellos hacen bien y
> aquí faltaba (§2.5), mercado de plantillas entre despachos (§2.6, §4.9, §6.6; J7 cambiado por
> Julio), maqueta rehecha y decisiones J9–J12.
> **Aprobado por Julio el 18/12 con J1–J12 tal como se recomiendan.** Catálogo de serie
> completo en [`plantillas_catalogo.md`](plantillas_catalogo.md).

Julio quiere plantillas como las de Bitrix24, pero mucho mejores, de cuatro tipos:

1. **Tareas**: pasos, responsable por área, fecha relativa y repetición.
2. **Procesos**: una cadena de tareas en orden, como «Alta de cliente nuevo».
3. **Respuestas** de correo y WhatsApp, con campos del cliente.
4. **Documentos**: hoja de encargo, mandato y cartas, rellenados desde la ficha y listos para firmar.

**La idea en una línea:** en Bitrix24 y en TaxDome la plantilla es un formulario que alguien
rellena y olvida. Aquí la plantilla **conoce al cliente**: sus obligaciones (FD12), sus
responsables por área, sus campos y los plazos de la AEAT. Por eso se lanza sola cuando
toca, avisa antes de enviar si falta un dato y mide dónde se atasca.

---

## 1 · Lo que ya existe y se reutiliza

Lo comprobé en la estructura de staging (`estructura/staging`, volcada el 18/12 a las 11:20)
y en el código de `main`. Sin esto, el diseño inventaría tablas que ya hay.

| Pieza | Dónde | Qué aporta | Hueco |
|---|---|---|---|
| `conta_crm_tarea_plantilla` | `20261211T2010_crm05_tareas.sql:147` | nombre, título, detalle, prioridad, `dias_vence`, `estimado_min`, `pide_aprobacion`, etiquetas, `listas` y `subtareas` en jsonb, `unique (account_id, nombre)`, RLS: la cambian administradores y encargados | Sin área, sin ancla de fecha, sin repetición, sin versión ni variables |
| `conta_crm_tarea_desde_plantilla(uuid, jsonb)` | crm05:813; la redefinen `cbv1_cobranza_viva` y `crmcsr` | Crea la tarea con sus puntos y subtareas | El plazo cuenta siempre desde hoy a las 18:00 |
| `conta_crm_tarea_plantillas_de_serie(cuenta, sector)` | crm05:842 | Tres plantillas de serie de asesoría: cambio de asesoría, alta de autónomo y constitución | No conoce el calendario fiscal |
| `conta_crm_tarea.repetir` y `_conta_crm_tarea_siguiente` | crm05:43 y :490 | `{"cada":"dia\|semana\|mes\|anio","intervalo":n,"hasta":…}`, una abierta por `serie_id` | La repetición es por tarea, no por plantilla ni por periodo fiscal |
| `conta_crm_tarea_dependencia` | crm05 | «No empieces hasta…», con aviso al cerrarse la última | Nadie la rellena desde una plantilla |
| `conta_crm_tarea_tiempo` | crm05 | Cronómetro y apuntes a mano | Nadie lo agrega por paso de plantilla |
| Desplegable «Desde una plantilla» | `tareas/TareasPage.tsx:425-444` | Elegir una plantilla al crear una tarea y el botón «Poner plantillas de asesoría» | No hay pantalla para crear ni editar plantillas |
| `conta_crm_regla` y `conta_crm_ejecucion` (CRM03) | estructura | Disparador, condiciones y acciones; la ejecución guarda su paso, cuándo despierta y su rastro | Es el motor que lanzará los procesos; no hace falta otro |
| `conta_crm_cliente_modelo` y su `_periodo` (FD12a) | `20261217T1340_fd12a_obligaciones.sql:99` y :125 | Qué modelos presenta el despacho por cada cliente y su estado por periodo | Nada crea tareas a partir de él |
| `conta_crm_plazo(…)`, `conta_crm_plazo_aeat` y `conta_crm_plazo_regla` | fd12a:222; catálogos globales | El plazo real de cada modelo y periodo, citado de la sede | Es el ancla de fecha que falta |
| `conta_crm_cliente_responsable` | estructura | El responsable de cada cliente **por área**, con historial | Es el «responsable por área» que pide Julio |
| `conta_crm_atributo` y `conta_crm_cliente_dato` | crm01:141 y crm26:98 | Los campos de la ficha (clave, tipo, **`sensible`**, `obligatorio`) y su valor | Son las variables; falta quien las resuelva |
| `firmaModelo.ts` | `crm/firmaModelo.ts:22-28` | `pintarFirma` cambia `{nombre}` y `{cargo}` y borra la línea que queda vacía | Es la semilla del motor de variables |
| `conta_crm_mandar_mensaje(…, p_plantilla jsonb, …)` | `cw1_crm_whatsapp.sql:276`, `cw2_crm_correo.sql:215` | La base ya acepta plantilla en el envío; la bandeja manda `null` (`canal.ts:140`) | No hay respuestas en la pantalla |
| Plantillas de Meta en WhatsApp | `functions/conta-crm-wa-webhook/whatsapp.ts:236` | `type:'template'` con nombre, idioma y variables | Solo en el servidor; fuera de la ventana de 24 h no se puede enviar otra cosa |
| `conta_crm_plantilla.contenido.mensajes` (CRM02) | `crm02_plantillas.sql:66` | Mensajes de ejemplo por sector («Pedir DNI y actividad»…) | Nadie los usa: serán las respuestas de serie |
| `conta_portal_firma` y las peticiones del portal (GP) | `gp_portal_firmados.sql`, `gestoria/portal/datos.ts:16,70` | Firma por código al correo o al móvil, IP, navegador, PDF firmado y su `sha256` | La firma de documentos ya existe: se reutiliza tal cual |
| `conta_crm_documento_requerido` y `_peticion` (FD14) | estructura | Lo que hay que tener de cada cliente y lo pedido, con recordatorio | Un documento firmado cuenta como «tenido» |
| `jspdf ^4.2.1` | `package.json:40` | PDF en el navegador | Malo para textos largos maquetados: ver §6.4 |

**Dos nombres que no se pueden confundir (regla 30):** `conta_crm_plantilla` es el catálogo
**global de sector** (CRM02), sin `account_id`. `conta_crm_tarea_plantilla` es la plantilla
**de cada despacho**. El diseño no toca la primera y no crea ninguna tabla con un nombre
parecido a ninguna de las dos (ver §4).

---

## 2 · Los líderes

### 2.1 · Fuentes y alcance (segunda vuelta, 18/12 por la noche)

Julio abrió los hosts de ayuda y esta vuelta **leyó las páginas reales** siempre que se
pudo. Las marcas son tres:

- **[leído]**: se leyó el artículo de ayuda del fabricante. Así están Bitrix24, Financial
  Cents, HubSpot y Canopy.
- **[buscador]**: es el resumen del buscador de una página del fabricante, con su URL, sin
  leer el artículo. Karbon solo pinta su ayuda con JavaScript. TaxDome responde con un
  desafío de Cloudflare **del propio sitio**, que no se rodeó.
- **[corrige]**: lo que la primera vuelta suponía y la lectura desmiente o matiza.

Lo que sigue sin confirmar va como «¿?». Este repositorio no guarda capturas ni textos
copiados: solo enlaces y resúmenes propios.

### 2.2 · Comparativa

| | Tipos | Variables y dato que falta | Fechas y repetición | Dependencias y disparadores | Versiones (lo que está en curso) | Firma | Fuente |
|---|---|---|---|---|---|---|---|
| **Bitrix24** | Plantillas de tarea (descripción, plazo, responsable, lista, ficheros, tiempo, repetición), procesos de negocio, documentos CRM, respuestas | Campos, **variables y constantes** del proceso; usuarios de reserva si falta el titular | Plazo de la plantilla; tareas recurrentes desde la plantilla | Proceso secuencial; «pausar el proceso mientras la tarea sigue abierta» | **Tareas: un cambio solo llega a las nuevas. Procesos: los que ya corren siguen con la versión vieja** | ¿? | [leído] [1][2][3] |
| **TaxDome** | Pipeline (con sus plantillas internas de tarea, chat y correo), job, task, correo, propuesta, firma, *organizer* | *Shortcodes* en el nombre y la descripción del job; ¿qué pasa si falta? | Plantilla de job por defecto del pipeline; **una recurrencia puede usar otra plantilla** | Automatizaciones al entrar en una etapa, en orden y **condicionales por cliente**; *automove* por etapa (no en la última) | ¿? Borrar una etapa con jobs dentro no deja guardar | Plantillas de solicitud de firma | [buscador] [4][5][6][7] |
| **Karbon** | Work templates, listas, correo, tareas de correo | Fechas como token en el título («{Start Date - 1 (MMM YYYY)}»); ¿más? | Tareas a «N días tras el inicio» o «N antes del vencimiento» del trabajo; cada repetición recalcula desde su inicio | Automatizadores que fijan fechas por disparador o estado | **[corrige]** Las fechas no se mueven solas al cambiar el inicio, pero se recalculan **en bloque** desde el trabajo | ¿? | [buscador] [8][9] |
| **Canopy** | Plantillas de tarea (madre y subtareas), de **solicitud al cliente**, de firma y de encargo (*engagement*) | ¿? | Reglas de fecha dentro de la plantilla | Automatización por tarea, subtarea y solicitud; **al aceptar el encargo nacen tareas y factura** | Las de serie no se editan: se duplican | **[corrige]** Plantillas de firma con **firmantes por rol** (cliente, cónyuge…), asignados al aplicarla; no se adjunta desde una tarea | [leído] [10][11] · [buscador] [12] |
| **Financial Cents** | Workflow templates con fecha, repetición, inicio y asignados por defecto; **roles comodín** | ¿? | **[corrige]** No es «fecha fija»: hay dos anclas, el inicio o el vencimiento del proyecto. **Si cambia el vencimiento, ofrece reaplicar**; una fecha puesta a mano borra su regla | Fechas por dependencia (cierre + N días), solo en el plan Scale y en el proyecto, no en la plantilla | Cambiar la plantilla **no toca** los proyectos ya creados; acciones en bloque sobre proyectos | ¿? | [leído] [13][14] |
| **HubSpot** | Plantillas de correo de ventas, *snippets*, secuencias | Tokens de contacto, empresa, negocio, ticket y remitente con **valor de reserva**; **tokens de pregunta** (valor puntual que pide al que envía; **si no lo rellena, sale el texto del hueco**); un valor escrito **rellena la propiedad vacía**; con varias asociaciones **puede tomar el dato de otro registro** | Secuencias | Pasos de secuencia | ¿? | No aplica | [leído] [15] |
| **Holded** | Más de 50 plantillas de documento; tareas | Contacto, producto, banco e impuestos se rellenan solos | Facturas y tareas recurrentes | Al avanzar una oportunidad nace la siguiente tarea | ¿? | ¿? | [buscador] [16] |
| **Sage Despachos** | Expedientes, tareas, contratos; plantillas de asiento | ¿? | ¿? (lo completa un tercero) | ¿? | ¿? | ¿? (VIDsigner) | [buscador] [17] |
| **a3 (Wolters Kluwer)** | Procedimientos con ejemplos; más de 250 plantillas de documento | ¿? | ¿? | ¿? | ¿? | a3doc cloud | [buscador] [18] |

### 2.3 · De qué se queja la gente (reseñas en G2, Capterra y Trustpilot, resumidas)

- **Bitrix24**: aprender cuesta y la interfaz es poco intuitiva. Los flujos grandes van lentos. Las plantillas de correo confunden.
- **TaxDome**: montar pipelines cuesta. Confunden los términos (cuentas y contactos; pipelines, jobs y tareas). Piden más plantillas.
- **Karbon**: un cambio de plantilla no llega a los trabajos recurrentes ya creados. Montar automatizaciones exige mucha precisión. Hay poca flexibilidad (adjuntar un PDF).
- **Canopy**: los estados de las tareas son incoherentes y los flujos, demasiado complejos. «Lo más difícil son las plantillas y las automatizaciones.»
- **Financial Cents**: las dependencias se quedan cortas y la recurrencia falla a veces. Faltan plantillas de nicho.
- **HubSpot**: los *snippets* los ven todos, sin permisos por equipo, y son cortos. Una variable puede salir de **otro registro asociado** al que no se esperaba.
- **Holded, Sage y a3**: no encontré quejas concretas de sus plantillas. Las de Holded son de atención al cliente.

**Lo que se repite en todos:** (1) montar una plantilla es difícil; (2) cambiarla no llega bien
a lo que ya está en marcha; (3) las variables fallan en silencio; (4) nadie sabe si la
plantilla funciona, porque nadie mide.

### 2.4 · Enlaces

Fuentes de la tabla:
[1] [Bitrix24, plantillas de tarea](https://helpdesk.bitrix24.com/open/20883624/) ·
[2] [Bitrix24, proceso secuencial](https://helpdesk.bitrix24.com/open/22072330/) ·
[3] [Bitrix24, plantillas y tareas recurrentes](https://helpdesk.bitrix24.com/open/26109271/) ·
[4] [TaxDome, tipos de plantilla](https://help.taxdome.com/article/template-types-reference) ·
[5] [TaxDome, plantillas de job](https://help.taxdome.com/article/274-custom-job-templates) y [recurrencias](https://help.taxdome.com/article/1145-job-recurrences-advanced-using-with-job-templates) ·
[6] [TaxDome, automatizaciones](https://help.taxdome.com/article/108-using-automations) y [automove](https://help.taxdome.com/article/236-jobs-automove) ·
[7] [TaxDome, biblioteca](https://help.taxdome.com/article/749-template-library) ·
[8] [Karbon, fechas de tareas](https://help.karbonhq.com/s/articles/1524493-how-do-task-due-dates-work) ·
[9] [Karbon, trabajo en bloque](https://help.karbonhq.com/en/s/articles/8238754-self-service-create-work-in-bulk-for-your-clients) ·
[10] [Canopy, plantillas de tarea](https://support.getcanopy.com/en/articles/9375810-creating-task-templates) ·
[11] [Canopy, plantillas de firma](https://support.getcanopy.com/en/articles/9375851-how-to-video-esign-templates) ·
[12] [Canopy, plantillas de encargo](https://support.getcanopy.com/en/articles/10263111-how-do-i-create-an-engagement-template-in-canopy) ·
[13] [Financial Cents, restricciones de fecha](https://help.financial-cents.com/en/articles/6779501-due-date-constraints-on-templates) ·
[14] [Financial Cents, ajustes por defecto](https://help.financial-cents.com/en/articles/8888118-default-settings-for-workflow-templates) ·
[15] [HubSpot, tokens en plantillas y snippets](https://knowledge.hubspot.com/conversations/how-do-i-add-personalization-tokens-to-a-template-or-snippet) ·
[16] [Holded, automatización](https://www.holded.com/es/automatizacion) ·
[17] [Sage Despachos](https://www.sage.com/es-es/productos/sage-despachos/) ·
[18] [a3ASESOR Ges](https://www.wolterskluwer.com/es-es/solutions/a3asesor-ges) ·
[19] [TaxDome, Marketplace (FAQ)](https://help.taxdome.com/article/1302-mr-3638-marketplace-faq) ·
[20] [TaxDome, Creators hub: publicar y vender](https://help.taxdome.com/article/1310-marketplace-for-creators-advanced-listing-and-selling-templates) ·
[21] [TaxDome, presentación del Marketplace](https://blog.taxdome.com/introducing-taxdome-marketplace-like-the-app-store-but-for-taxdome-templates) ·
[22] [Karbon, Template Library](https://karbonhq.com/resources/videos/reimagine-your-firms-processes-with-karbon-template-library/) ·
[23] [Karbon, cientos de plantillas](https://karbonhq.com/resources/hundreds-of-workflow-templates-to-transform-your-accounting-firm/) ·
[24] [Financial Cents, workflow templates](https://financial-cents.com/new-feature-workflow-templates/).

Reseñas: Capterra ([Bitrix24](https://www.capterra.com/p/113540/Bitrix24/reviews/),
[TaxDome](https://www.capterra.com/p/186749/TaxDome/reviews/),
[Karbon](https://www.capterra.com/p/156181/Karbon/reviews/),
[Financial Cents](https://www.capterra.com/p/186837/Financial-Cents/reviews/)) y G2
([Bitrix24](https://www.g2.com/products/bitrix24/reviews),
[Canopy](https://www.g2.com/products/canopy-tax/reviews)).

### 2.5 · Lo que ellos hacen bien y el diseño no tenía (y si entra)

| # | Qué | De | ¿Entra? | Cómo, aquí |
|---|---|---|---|---|
| 1 | **Reaplicar las fechas cuando cambia el ancla**, sin tocar las que alguien movió a mano | Financial Cents [13] | **Sí, en P2** | Si la AEAT prorroga un plazo o cambia la fecha de la ficha, se recalculan las tareas ancladas que siguen con su regla. «Prorrogado el plazo del 303 4T: 212 tareas movidas, 7 no porque se fijaron a mano» (regla 8). Decisión J9 |
| 2 | **Pedir al cliente dentro del paso** (solicitud con lista de documentos) | Canopy [10] | **Sí, en P1** | Un paso de tipo «Pedir al cliente» crea su `conta_crm_documento_peticion` (FD14), queda «esperando al cliente» y se cierra solo cuando el portal recibe todo |
| 3 | **Firmantes por rol** en la plantilla de documento | Canopy [11] | **Sí, en D2** | Roles «cliente», «administrador de la sociedad» y «cónyuge», resueltos con las personas de la ficha al generar. Si falta una, el botón lo dice |
| 4 | **Hueco que pregunta al que envía** («importe de la cuota») | HubSpot [15] | **Sí, en R1, pero mejor** | `{{pregunta:Importe}}` pide el dato en un recuadro. A diferencia de HubSpot, **no deja enviar** con el hueco vacío |
| 5 | **Rellenar la ficha desde el aviso** del dato que falta | HubSpot [15] | **Sí, en R1** | «Rellenar ahora» escribe el campo en la ficha, con su historial (`conta_crm_dato_ver_apunte`). Nunca en silencio |
| 6 | **Suplente si falta el titular** | Bitrix24 [2] | **Sí, en T2** | Si el responsable está de ausencia (`conta_crm_ausencia`, ya existe), la tarea va a su suplente o al responsable del departamento, con el motivo en la tarea |
| 7 | **Plantilla de serie como paquete** (el proceso trae sus respuestas y documentos) | TaxDome [7] | **Sí, en P2** | Adoptar «303 trimestral» trae también las respuestas «Pedir documentación» y «Borrador 303». Lo que ya exista por nombre en la cuenta no se pisa |
| 8 | **Cambios en bloque** sobre lo que ya está en marcha (reasignar, mover fechas) | Financial Cents [14], Karbon [8] | **Sí, en P3** | Desde Medidas: «Pasar a Rosa Ficticia las 31 de Luis Prueba en «Pedir la documentación»», con vista previa y confirmación con números |
| 9 | **Al aceptar el encargo nacen las tareas** | Canopy [12] | **Sí, en D2** | Cuando se firma la hoja de encargo, se lanza solo «Alta de cliente nuevo». Es un `se_activa` más: `{"evento":"documento_firmado","clase":"hoja_encargo"}` |
| 10 | **Una recurrencia con su propia plantilla**, distinta de la del pipeline | TaxDome [5] | **No** | Aquí la activación ya va por obligación y cliente. Una segunda vía haría más difícil saber qué nace y por qué |
| 11 | **Pausar el proceso mientras una tarea sigue abierta** | Bitrix24 [2] | **Ya está** | Son las dependencias de `conta_crm_tarea_dependencia` |
| 12 | **Automatización condicional al entrar en una etapa** | TaxDome [6] | **Ya está** | Las condiciones `si` del paso y el motor CRM03 |


### 2.6 · El mercado de plantillas en los líderes

| | Qué es | Quién publica | Precio | Al instalar | Fuente |
|---|---|---|---|---|---|
| **TaxDome** | *Marketplace* dentro de la app («como la App Store»), con tarjetas que dicen «Free» o el precio | TaxDome y los despachos, desde su **Creators hub**. Un anuncio nace en borrador y se publica. Hace falta suscripción de pago | Gratis o de pago. Se cobra con Stripe, **menos la comisión** de TaxDome y la de Stripe | Instalar un pipeline trae **todas sus plantillas internas** (tareas, chats, correos). Las de temporada llevan la fecha en el título («Dec 1, 2026») | [buscador] [19][20][21] |
| **Karbon** | *Template Library*, un catálogo curado: plantillas de expertos de Karbon, de clientes y de partners, «Add to Karbon» | Karbon y la comunidad, a través de Karbon (no hay autoservicio de publicación). También construye plantillas de pago a partir de los procesos del despacho | Gratis | Copia en la cuenta, con etiqueta «New» durante 7 días | [buscador] [22][23] |
| **Financial Cents** | Biblioteca pública de plantillas | El fabricante | Gratis | Copia | [buscador] [24] |
| **Canopy** | Más de 100 plantillas de serie | El fabricante | Gratis | Se duplican; las originales no se editan | [leído] [10] |
| **Bitrix24** | Marketplace de **apps**, no de plantillas de proceso del cliente | Partners | Apps gratis o de pago | — | [buscador] |

**Lo que nadie hace:** decir **si una plantilla funciona**, con datos de uso de verdad;
**limpiar** lo que se publica para que no salgan datos de clientes; y **ofrecer las
actualizaciones del autor** sin pisar la copia de quien la adaptó. TaxDome, de hecho, saca
cada temporada una plantilla nueva con la fecha en el título, en vez de una versión nueva.

---

## 3 · Lo que copiamos y lo que hacemos mucho mejor

### 3.1 · Lo que copiamos

| De | Qué |
|---|---|
| TaxDome | La cadena **proceso › tarea › paso** y que el proceso avance solo al cerrarse sus tareas (*automove*) |
| Karbon | Las fechas que **guardan su desfase** al recalcularse |
| Financial Cents | **Roles comodín** que se resuelven al lanzar, y la biblioteca de serie |
| HubSpot | **Valor de reserva** por variable y compartir con todos o con personas concretas |
| Bitrix24 | Copiar a la tarea listas, subtareas y participantes; numerar los documentos |
| Canopy | Pedir al cliente, rellenar y firmar **dentro** del mismo proceso |

### 3.2 · Lo que hacemos mucho mejor (y contra qué queja)

1. **La plantilla se lanza sola según el cliente.** *(Contra «montar cuesta».)* El despacho no
   configura disparadores. Las plantillas de serie traen su regla de activación: «a cada
   cliente con el **303 trimestral** vivo en `conta_crm_cliente_modelo`, un proceso por
   periodo». La fecha sale de `conta_crm_plazo()` y no de «+15 días». Dar de alta el 303 en la
   ficha ya pone en marcha su calendario. Primero se ve lo que va a pasar: «En enero: 212
   tareas del 303 4T para 4 personas». Ver la decisión J1.
2. **El responsable sale de la ficha, no de la plantilla.** El paso dice «área Fiscal», y al
   lanzarse toma el responsable fiscal de ese cliente en `conta_crm_cliente_responsable`. Si
   el cliente no tiene responsable de Fiscal, la tarea **no se pierde**: va al responsable del
   departamento con el aviso «Sin responsable fiscal en la ficha», como en `crmcsr`.
3. **Las fechas se anclan a lo que de verdad manda.** Hay cinco anclas: al lanzar, al cerrar
   el paso anterior, el **plazo AEAT** del modelo y periodo, el fin del periodo, o una fecha de
   la ficha (la de alta, la de cierre del ejercicio). Se cuenta en días naturales o hábiles
   (decisión J4). «5 días hábiles antes del plazo del 303» es una línea.
4. **Las versiones no rompen nada, y se ve.** *(Bitrix24 ya deja los procesos en curso en su
   versión [2], pero en silencio. Financial Cents no toca lo creado [13]. Karbon obliga a
   recalcular a mano [8].)* Una plantilla publicada
   no cambia nunca. Editar crea un borrador y publicarlo crea la versión siguiente. Cada
   proceso y cada tarea guarda **la versión con la que nació**. Al publicar se ve, con números,
   cómo queda: «Publicada la v4 de «Alta de cliente nuevo». 3 procesos en curso siguen
   con la v3 y los nuevos usan la v4». Hay un botón opcional para pasar a la v4 los que aún no
   han empezado, con su vista previa (decisión J5).
5. **Las variables nunca fallan en silencio.** *(Contra HubSpot.)* Cada variable dice de
   dónde sale: `{{cliente.nombre}}`, `{{campo.fecha_alta}}`, `{{responsable.fiscal.nombre}}`,
   `{{periodo.nombre}}`, `{{plazo.fecha}}`, `{{despacho.nombre}}`, `{{yo.nombre}}`. Antes de
   enviar se resuelven contra **ese** cliente (el registro abierto, nunca uno asociado). Si
   falta una, el botón cambia a «Falta el correo de facturación de Talleres Inventados SL ·
   Rellenar» y el envío no sale. El valor de reserva solo se usa si la plantilla lo declara.
   Un campo `sensible` (IBAN, documento de identidad) pide confirmación y no va nunca en un
   WhatsApp libre.
6. **Se mide dónde se atasca.** *(Nadie lo hace.)* Cada tarea sabe de qué plantilla, versión y
   paso viene. Con su historial de estados y `conta_crm_tarea_tiempo` sale, por paso: mediana
   de días, tiempo de trabajo, espera del cliente y retrasos. El paso «Pedir documentación»
   puede tener 4,2 días de mediana y 61 % de espera del cliente. Se ordena por atasco, **sin
   ocultar ningún paso** (regla 7).
7. **La IA propone plantillas a partir de cómo trabaja el despacho.** Busca tareas
   repetidas, las parecidas con `pg_trgm`, que ya está en staging. Ejemplo: «38 tareas de
   «Pedir extractos» en 6 meses, creadas a mano, casi siempre por la misma persona y entre el
   1 y el 5 de cada mes». Propone la plantilla con su evidencia. La IA no publica nada: una
   persona la revisa y pulsa. En la primera versión no lee el texto de los correos (decisión
   J6).
8. **La biblioteca de serie es española y está viva.** *(Catálogo completo, 152 plantillas en
   11 áreas: [`plantillas_catalogo.md`](plantillas_catalogo.md).)* Trae el 303, 111, 115, 130, 200, 202, 390,
   347, 190 y 180, el cierre contable, el alta y la baja de cliente, el cambio de asesoría y la
   renta. Las fechas son las de la AEAT (FD12a) y no unas inventadas. Cuando sale una versión
   nueva de una plantilla de serie, el despacho la ve como **propuesta**, con lo que cambia, y
   la adopta o no. Nunca se le pisa la suya.
9. **Respuestas que saben de WhatsApp.** Con la ventana de 24 h cerrada, la bandeja ofrece
   solo las plantillas **aprobadas por Meta**, con las variables ya puestas en su sitio, y no
   un error 131047.
10. **El documento queda como prueba.** Al generarse se guardan el PDF, su `sha256`, la versión
    de la plantilla y **los valores usados**. Se firma con el portal que ya existe y, una vez
    firmado, cuenta como documento requerido «tenido» (FD14). «Hoja de encargo firmada por
    Ana Ejemplo el 19/12 a las 10:14, desde un móvil.»

---

## 4 · Modelo de datos (solo añadir)

Todas las tablas nuevas llevan `account_id uuid not null references accounts(id) on delete
cascade`, RLS e índice. Los catálogos globales son la única excepción (ver §5). Antes de
cada PR se repasan en `information_schema` y `pg_class`, y se pega el resultado (regla 40).

### 4.1 · Versiones, común a los cuatro tipos

```sql
-- One immutable snapshot per published version, for every kind of template.
create table public.conta_crm_plantilla_version (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  tipo text not null check (tipo in ('tarea', 'proceso', 'respuesta', 'documento')),
  plantilla_id uuid not null,           -- id in its own table (by tipo)
  numero integer not null check (numero >= 1),
  contenido jsonb not null,             -- full snapshot: what instances read
  cambios text,                         -- "what changed", shown on publish
  origen text not null default 'propia' check (origen in ('propia', 'serie', 'ia')),
  serie_clave text, serie_version integer,   -- when adopted from the global catalog
  publicada_at timestamptz not null default now(),
  publicada_por uuid default auth.uid(),
  unique (account_id, tipo, plantilla_id, numero)
);
```

Nadie la cambia ni la borra: no hay política de `update` ni de `delete`. Se escribe solo con
`conta_crm_plantilla_publicar(tipo, id, cambios)`.

### 4.2 · Tareas: columnas nuevas en `conta_crm_tarea_plantilla`

`add column if not exists`, todas con valor por defecto o nulas, sin tocar las que hay:

| Columna | Tipo | Para qué |
|---|---|---|
| `area` | text | Área del responsable («fiscal», «laboral», «contable»…), resuelta con `conta_crm_cliente_responsable` |
| `departamento_id` | uuid | Cuando la tarea es de un departamento y no de una persona |
| `ancla` | jsonb | `{"desde":"lanzar\|anterior\|plazo\|fin_periodo\|campo","campo":"fecha_alta","dias":-5,"habiles":true,"hora":"18:00"}`. Si es nulo, vale `dias_vence` como hoy |
| `repetir` | jsonb | El mismo formato que `conta_crm_tarea.repetir` |
| `variables` | boolean | Si el título y el detalle llevan `{{…}}` |
| `version_actual` | integer | La última publicada (nulo = borrador sin publicar) |
| `borrador` | jsonb | La edición sin publicar |
| `actualizado_at`, `actualizado_por` | | Quién la tocó |

En `conta_crm_tarea` se añaden `plantilla_version_id uuid`, `proceso_id uuid` y
`proceso_paso text`. `plantilla_id` ya existe. También se añade **`vence_regla jsonb`**:
el ancla con la que se calculó la fecha. Cuando alguien cambia la fecha a mano, pasa a nulo
y la tarea queda «fijada a mano». Así se puede reaplicar cuando cambia el plazo (§2.5-1).

El responsable se resuelve en este orden: el del área en la ficha; si está de ausencia
(`conta_crm_ausencia`), su suplente; si no hay, el responsable del departamento. La tarea
dice por qué le llegó a quien le llegó (§2.5-6).

**`conta_crm_tarea_desde_plantilla` no se toca.** Añadirle un parámetro sería DROP + CREATE
(regla 2), y la llaman la cobranza (`cbv1`, `crmcsr`). Al lado nace
`conta_crm_tarea_lanzar(p_version uuid, p_datos jsonb)`, que lee la versión, resuelve el
ancla, el área y las variables, y llama a `conta_crm_tarea_crear`.

### 4.3 · Procesos

```sql
create table public.conta_crm_proceso_plantilla (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  nombre text not null check (length(btrim(nombre)) between 1 and 120),
  descripcion text,
  -- [{"clave":"pedir_doc","tarea_plantilla_id":"…","depende_de":["firmar_encargo"],
  --   "ancla":{…},"area":"fiscal","si":[{"campo":"forma_juridica","es":"sl"}]}]
  borrador jsonb not null default '[]'::jsonb check (jsonb_typeof(borrador) = 'array'),
  -- {"modelo":"303","cadencia":"quarterly"} | {"evento":"alta_cliente"} | {"evento":"baja_cliente"} | null = only by hand
  se_activa jsonb,
  activacion text not null default 'propone' check (activacion in ('manual', 'propone', 'sola')),
  version_actual integer,
  creado_at timestamptz not null default now(),
  archivado_at timestamptz,
  unique (account_id, nombre)
);

create table public.conta_crm_proceso (           -- one running instance
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  version_id uuid not null references public.conta_crm_plantilla_version(id),
  party_id uuid not null,
  registro_id uuid,
  periodo text,                                   -- '2026-4T', '2026-12', '2026-0A'
  estado text not null default 'en_curso' check (estado in ('en_curso', 'hecho', 'cancelado')),
  lanzado_por uuid default auth.uid(),            -- null = launched by the calendar
  lanzado_at timestamptz not null default now(),
  cerrado_at timestamptz,
  unique (account_id, version_id, party_id, periodo)   -- the calendar can run twice safely
);
```

- Los pasos viven en el jsonb de la versión. Al lanzar se crean **todas** las tareas a la vez,
  con sus `conta_crm_tarea_dependencia`, para que se vea el camino entero. Una tarea
  bloqueada sale en gris con «Empieza cuando se cierre «Firmar encargo»».
- El `unique` de `conta_crm_proceso` es la llave contra duplicados. El 303 4T de un cliente
  nace una sola vez, aunque el calendario pase dos veces. La protección va **por versión**:
  publicar una versión nueva a mitad de trimestre no lanza otra vez los procesos del periodo.
  Eso lo frena una comprobación por plantilla en `conta_crm_proceso_calendario`.
- Un paso puede ser de tipo **«Pedir al cliente»** (`"tipo":"pedir_cliente","requeridos":[…]`).
  Al lanzarse crea su `conta_crm_documento_peticion` (FD14) y la tarea queda `esperando`. Se
  cierra sola cuando el portal recibe lo pedido (§2.5-2).
- `se_activa` admite también `{"evento":"documento_firmado","clase":"hoja_encargo"}`: al
  firmarse la hoja de encargo, nace el alta (§2.5-9).
- Una condición (`si`) se resuelve al lanzar: un paso que no aplica a una sociedad civil no se
  crea, y el proceso apunta por qué.
- El calendario es una función, `conta_crm_proceso_calendario(cuenta, desde, hasta,
  aplicar boolean)`. Con `aplicar = false` devuelve lo que crearía, para la vista previa; con
  `true` lo crea. pg_cron la llama a diario solo para las plantillas con `activacion =
  'sola'`. Las de `propone` dejan una propuesta en Hoy.

### 4.4 · Respuestas de correo y WhatsApp

```sql
create table public.conta_crm_respuesta (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  nombre text not null check (length(btrim(nombre)) between 1 and 120),
  atajo text check (atajo ~ '^[a-z0-9_]{1,30}$'),             -- typed as /atajo in the composer
  canal text not null check (canal in ('correo', 'whatsapp', 'los_dos')),
  asunto text,
  cuerpo text not null check (length(cuerpo) <= 20000),
  -- WhatsApp outside the 24 h window: the Meta-approved template and how our variables fill it
  meta_nombre text, meta_idioma text, meta_variables text[],   -- ['cliente.nombre','plazo.fecha']
  meta_estado text check (meta_estado in ('borrador', 'enviada', 'aprobada', 'rechazada')),
  compartida text not null default 'todos' check (compartida in ('todos', 'solo_yo', 'departamento')),
  departamento_id uuid,
  propietario uuid default auth.uid(),
  version_actual integer,
  usos integer not null default 0, ultimo_uso_at timestamptz,
  creado_at timestamptz not null default now(),
  archivado_at timestamptz,
  unique (account_id, nombre)
);
```

`conta_crm_mandar_mensaje` ya acepta `p_plantilla jsonb`. La bandeja le pasará
`{"respuesta_version_id": …}`, y el mensaje guardará con qué respuesta y versión salió.

### 4.5 · Documentos

```sql
create table public.conta_crm_documento_plantilla (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  nombre text not null check (length(btrim(nombre)) between 1 and 120),
  clase text not null check (clase in ('hoja_encargo', 'mandato', 'carta', 'otro')),
  cuerpo text not null,                 -- restricted HTML with {{variables}} and {{#si …}} blocks
  pide_firma boolean not null default false,
  requerido_id uuid,                    -- conta_crm_documento_requerido it satisfies once signed
  numeracion text,                      -- 'HE-{{anio}}-{{n}}'
  version_actual integer,
  creado_at timestamptz not null default now(),
  archivado_at timestamptz,
  unique (account_id, nombre)
);

create table public.conta_crm_documento_emitido (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  version_id uuid not null references public.conta_crm_plantilla_version(id),
  party_id uuid not null,
  numero text,
  valores jsonb not null,               -- the exact values used: evidence, not recomputed
  pdf_ruta text not null, pdf_sha256 text not null,
  peticion_id uuid,                     -- portal request when it goes to be signed
  firmado_at timestamptz,
  emitido_por uuid default auth.uid(),
  emitido_at timestamptz not null default now(),
  anulado_at timestamptz, anulado_motivo text,
  unique (account_id, numero)
);
```

El PDF va al almacenamiento con la ruta `<account_id>/crm/documentos/…`, en un bucket privado,
como los del portal. Se firma con `conta_portal_firma`, sin cambiarla.

### 4.6 · Variables y catálogo de serie (globales)

- **`conta_crm_variable`** es un catálogo **global**, sin `account_id`, y se lee entero: clave
  (`cliente.nombre`), nombre visible, de dónde sale (`party`, `responsable`, `periodo`,
  `plazo`, `despacho`, `yo`), tipo y `sensible`. Los campos propios de cada cuenta **no van
  aquí**: salen de `conta_crm_atributo` de la cuenta como `campo.<clave>`.
- **Las de serie son el mercado con un solo autor: Folvy** (§4.9). No hay una tabla
  `conta_crm_plantilla_serie` aparte. La biblioteca española de §3.2-8 son anuncios del
  mercado firmados por Folvy. Adoptar una copia su contenido a la cuenta (`origen =
  'serie'`). **Nunca se copia de la cuenta «Folvy Interno»** (regla 9).
- **El motor de variables** existe dos veces, con las **mismas pruebas**: en TypeScript
  (`crm/plantillas/variables.ts`, para la vista previa y la marca de lo que falta) y en SQL
  (`_conta_crm_variables_resolver(party, version)`, para lo que se crea solo). Se apoya en
  `pintarFirma`, que pasa a usarlo. `{nombre}` y `{cargo}` siguen valiendo en la firma.

### 4.7 · Medidas

Es una vista con `security_invoker`, sin tabla nueva: `conta_crm_plantilla_medidas`. Agrupa
por versión y paso las tareas con `plantilla_version_id` y saca la mediana de días de
apertura a cierre, el tiempo apuntado, el tiempo «esperando» (estado `esperando`) y el
porcentaje de retrasos. Si se queda lenta, se pasa a una materializada de noche.

### 4.8 · Sugerencias de la IA

```sql
create table public.conta_crm_plantilla_sugerencia (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  tipo text not null check (tipo in ('tarea', 'proceso', 'respuesta')),
  propuesta jsonb not null,             -- the draft template
  evidencia jsonb not null,             -- {"tareas":[ids…],"n":38,"desde":…,"patron":"días 1-5 de cada mes"}
  estado text not null default 'nueva' check (estado in ('nueva', 'adoptada', 'descartada')),
  creado_at timestamptz not null default now(),
  decidida_por uuid, decidida_at timestamptz
);
```

### 4.9 · Mercado de plantillas entre despachos (cambio de J7, 18/12)

**Qué se comparte: solo la estructura.** Pasos, orden, dependencias, anclas, condiciones,
textos con sus **claves** de variable (`{{cliente.nombre}}`, nunca su valor), listas, tiempos
estimados y respuestas o documentos del paquete. **Nunca** se comparten datos de clientes,
personas, `account_id`, `uuid` de la cuenta, departamentos ni adjuntos. Lo que en la plantilla
del autor apunta a algo suyo pasa a un **rol que se elige al instalar**:

| En la plantilla del autor | En el mercado | Al instalar |
|---|---|---|
| `responsable_id` de una persona | Área («fiscal») o rol libre («revisor») | Se elige persona o área de la cuenta |
| `departamento_id` | Rol «departamento: Laboral» | Se elige un departamento de la cuenta |
| `{{campo.prorrata}}` (campo propio) | Campo declarado: clave, tipo y nombre | Se empareja con un campo de la cuenta o se crea |
| Respuesta o documento enlazado | Va dentro del paquete | Se copia con él (lo que ya exista por nombre no se pisa) |
| Textos | Pasan por el **limpiador** | — |

**El limpiador** se ejecuta al publicar, en el servidor, y su resultado lo ve el autor antes de
enviar. Quita todo `uuid`. Busca DNI, NIE, NAF, IBAN, correos y teléfonos con los mismos
patrones de `scripts/ci/datos-personales.mjs`. Avisa de los nombres propios que coinciden
con clientes o personas de la cuenta del autor. Si encuentra algo, **no deja publicar** hasta
que se corrija. Después revisa una persona de Folvy (decisión J11).

```sql
-- Global (no account_id): the catalog every account can read once published.
create table public.conta_crm_mercado_anuncio (
  id uuid primary key default gen_random_uuid(),
  autor_account_id uuid not null references public.accounts(id),   -- never shown; only for the author's own screens
  autor_nombre text not null,            -- public name the author chose ('Folvy' for the built-in ones)
  verificado boolean not null default false,   -- Folvy's own
  tipo text not null check (tipo in ('tarea', 'proceso', 'respuesta', 'documento')),
  titulo text not null, resumen text not null, etiquetas text[] not null default '{}',
  pais text not null default 'ES',
  estado text not null default 'borrador'
    check (estado in ('borrador', 'en_revision', 'publicado', 'rechazado', 'retirado')),
  version_actual integer,
  -- future paid templates: null = free. Not used in M1 (J12)
  precio_centimos integer check (precio_centimos is null or precio_centimos > 0),
  creado_at timestamptz not null default now()
);

create table public.conta_crm_mercado_version (      -- global, immutable once published
  id uuid primary key default gen_random_uuid(),
  anuncio_id uuid not null references public.conta_crm_mercado_anuncio(id),
  numero integer not null,
  contenido jsonb not null,              -- cleaned structure + roles + declared fields + package
  notas text not null,                   -- what changed, shown to installers
  limpieza jsonb not null,               -- what the cleaner found and fixed
  revisado_por uuid, revisado_at timestamptz,
  unique (anuncio_id, numero)
);

-- Per account (account_id + RLS): what each account installed, and from which version.
create table public.conta_crm_mercado_instalacion (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  anuncio_id uuid not null references public.conta_crm_mercado_anuncio(id),
  version_numero integer not null,
  tipo text not null, plantilla_id uuid not null,       -- the local copy
  instalada_por uuid default auth.uid(), instalada_at timestamptz not null default now(),
  ofrecida_version integer,              -- newest author version offered and not yet taken
  unique (account_id, anuncio_id)
);

create table public.conta_crm_mercado_valoracion (    -- per account, one per listing
  account_id uuid not null references public.accounts(id) on delete cascade,
  anuncio_id uuid not null references public.conta_crm_mercado_anuncio(id),
  estrellas smallint not null check (estrellas between 1 and 5),
  comentario text check (length(comentario) <= 1000),
  creado_at timestamptz not null default now(),
  primary key (account_id, anuncio_id)
);

create table public.conta_crm_mercado_denuncia (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  anuncio_id uuid not null references public.conta_crm_mercado_anuncio(id),
  motivo text not null check (motivo in ('datos_personales', 'no_funciona', 'copia', 'otro')),
  detalle text, creado_at timestamptz not null default now(), resuelta_at timestamptz
);
```

**Publicar.** «Publicar en el mercado» sale de una plantilla con una versión publicada en la
cuenta. Con la función `conta_crm_mercado_publicar(tipo, plantilla, notas)`, `security definer`,
solo administradores: copia la versión local, la limpia y la deja `en_revision`. La
confirmación dice: «Enviada a revisión «Alta de sociedad limitada» v1. El limpiador quitó 2
nombres de persona y 1 correo; los roles son Fiscal y Laboral».

**Instalar.** `conta_crm_mercado_instalar(anuncio, mapeo)` copia el contenido como una
**plantilla propia** de la cuenta, con su propia historia de versiones (`origen = 'mercado'`
en `conta_crm_plantilla_version`). A partir de ahí es del despacho, que la cambia como
quiera.

**Actualizaciones del autor: se ofrecen, no se imponen.** Cuando el autor publica la v2, cada
cuenta que la instaló ve «Novedad v2 del autor», con sus notas y la diferencia paso a paso
**contra su copia**. Tiene tres salidas:
- «Adoptar», que crea una versión local nueva. Las reglas de J5 siguen valiendo.
- «Adoptar solo estos pasos» (M2).
- «Quedarme como estoy», que no vuelve a preguntar por esa versión.

**Uso y valoraciones.** Se ordena por **uso real**, no por estrellas:
- «Instalada en 38 despachos».
- «Lanzada 1.240 veces este año».
- **«A tiempo en el 92 %»**: los procesos cerrados antes de su plazo, sumados entre cuentas
  con las medidas de §4.7.

Las cifras entre cuentas salen **solo agregadas, y con un mínimo de 5 despachos**. Con menos,
se ve «Pocos datos todavía». Ninguna cifra deja adivinar a un despacho. Solo valora quien la
instaló **y la lanzó al menos 3 veces**. La valoración lleva el nombre público del despacho
o «Un despacho» (lo elige él).

**Moderación.** Toda publicación pasa por revisión humana en M1 (J11). Hay denuncias por
motivo. Una denuncia por datos personales **oculta el anuncio al momento** hasta revisarlo. Lo
retirado no se borra de las cuentas que lo instalaron, porque la copia es suya, pero ya no se
ofrece. Un autor con dos rechazos por datos personales pierde la publicación.

**Pago, más adelante.** El esquema deja sitio (`precio_centimos`), pero M1 es **solo
gratis**. Cobrar entre despachos pide decidir cosas que no son de software: Stripe Connect,
la comisión de Folvy, quién factura a quién y con qué IVA, la propiedad del contenido y las
devoluciones. Ver J12.

**Seguridad del mercado.** Las tablas del anuncio y su versión son globales, y se leen solo
las `publicado` (más las propias del autor). Se escriben **solo** con funciones `security
definer` que comprueban la cuenta y el rol del que llama. Las tablas por cuenta llevan
`account_id` y RLS como el resto. Instalar va **por id del anuncio, nunca por nombre**
(regla 9). Si el nombre choca con uno de la cuenta, se instala con el sufijo «(mercado)».
`autor_account_id` no sale nunca en lo que leen otras cuentas: se lee por una vista sin esa
columna.

---

## 5 · Seguridad

- **RLS** en todas las tablas de cuenta:
  `account_id = any ((select public.current_user_account_ids())::uuid[])`. Las leen todos los
  de la cuenta y las cambian los roles `administrador` y `encargado`, como
  `conta_crm_tarea_plantilla`. Una respuesta `solo_yo` la ven solo su propietario y los
  administradores.
- **Regla 9.** Toda consulta que ancle por nombre filtra antes por `account_id`. Por ejemplo,
  `_conta_crm_cobranza_plantilla` busca «Cobranza fin de mes» por cuenta, y así se mantiene.
  Una plantilla de serie o del mercado se instala **por el id de su anuncio**, nunca buscando
  su nombre en otra cuenta. Los catálogos globales (`conta_crm_variable`, `conta_crm_plazo_*`)
  se leen enteros. Del mercado se leen enteros los anuncios publicados, por una vista sin
  `autor_account_id` (§4.9).
- **Las funciones**, `security invoker` y `set search_path = public`. Las que crean por
  cuenta, como el calendario, comprueban que la cuenta es del usuario o que las llama el cron.
  `revoke ... from public, anon` y `grant` solo a `authenticated`.
- **Las variables se resuelven en el servidor** contra el `party_id` y la cuenta del registro
  abierto. Un `party_id` de otra cuenta da error, no un valor vacío.
- **Los datos sensibles** (`conta_crm_atributo.sensible`) no salen en la vista previa
  compartida ni en un WhatsApp libre, y piden confirmación en correo y documentos.
- **Lo emitido es prueba.** `conta_crm_documento_emitido` no se borra: se anula con motivo.
  El PDF va a un bucket privado, con enlace firmado de corta duración.
- **T11.** La maqueta y las pruebas solo usan datos inventados que se ven inventados. Las
  plantillas de serie no llevan nombres ni números reales.

---

## 6 · Pantallas y su camino

### 6.1 · Dónde vive

El CRM todavía no está en el mapa único. `mapa/leidas.ts:21-25` lo genera desde
`PAGINAS_CRM_EN_MENU` (`crm/menu.ts`), y pasa a `mapa/pantallas.ts` en **NAV3**, avisando
antes a la coordinadora del CRM. Por eso este PR **no añade entradas al mapa**: la pantalla
aún no existe y declararla rompería la prueba de navegabilidad. Lo que se propone:

- **Ahora (PR T1):** una entrada en `crm/menu.ts`: `{ id: 'plantillas', etiqueta:
  'Plantillas', ruta: 'crm/plantillas', prefijos: ['crm/plantillas'] }`, en un grupo nuevo,
  «Ajustes del CRM», al final de la cinta del CRM.
- **En NAV3 (mapa único):**

  ```ts
  { id: 'crm.plantillas', tipo: 'pantalla', nombre: 'Plantillas', icono: 'plantilla',
    ruta: 'crm/plantillas', prefijos: ['crm/plantillas'],
    en: [ { menu: 'cinta', modulo: 'crm', pestana: 'crm', grupo: 'Ajustes', orden: 10 } ] }
  ```

  Junto a ella irían los ajustes de correo y WhatsApp, que hoy están dentro de la bandeja.

**Caminos visibles desde el trabajo**, para no tener que saber que existe:

| Desde | Qué se ve |
|---|---|
| CRM › Tareas › Nueva tarea | El desplegable de hoy y, debajo, «Gestionar plantillas» |
| Ficha del cliente › botón «Lanzar proceso» | Los procesos que aplican a ese cliente, primero los que encajan con sus obligaciones |
| Ficha › Obligaciones | Junto a cada modelo, «Lo lleva «303 trimestral» v3», con enlace |
| Bandeja › escribir › «/» o el botón «Respuestas» | Las respuestas del canal, filtradas por lo que se teclea |
| Ficha › Documentos › «Generar» | Las plantillas de documento, con lo que falta marcado |
| CRM › Hoy | Las propuestas del calendario («Enero: 212 tareas del 303 4T») y las sugerencias de la IA |

### 6.2 · CRM › Ajustes › Plantillas (la biblioteca)

Tiene **siete pestañas**: Procesos, Tareas, Respuestas, Documentos, De serie, Sugerencias y
Medidas. Cada fila muestra nombre, versión, «En uso: 47 procesos», última vez y quién la tocó.
Se ordenan **por uso**, y nada se oculta por tener poco uso (regla 7). Un buscador arriba y
«Nueva». Las de serie con una versión nueva llevan la marca «Novedad v2».

### 6.3 · Editor de proceso (diseño PREMIUM)

- **A la izquierda**, los pasos en vertical, como una línea de metro, con su área, su ancla
  («−5 hábiles antes del plazo») y sus dependencias como ramas. Se reordenan arrastrando.
- **A la derecha**, el paso elegido: título con variables (el `{{` despliega el catálogo),
  lista de puntos, área, ancla, condición y estimado.
- **Abajo, la vista previa contra un cliente**. Se elige uno de la cuenta y se ve el proceso
  como le quedaría: fechas reales, responsables reales y los pasos que no aplican, tachados y
  con su motivo. Es lo que ningún líder tiene.
- **«Publicar v4»** abre un resumen: qué cambia, cuántos procesos siguen con la v3 y la opción
  de pasar los que no han empezado. Al confirmar: «Publicada la v4 de «Alta de cliente nuevo».
  3 procesos en curso siguen con la v3 y los nuevos usan la v4» (regla 8).
- **«Lanzar»** desde la ficha: «Lanzado «Alta de cliente nuevo» para Talleres Inventados SL:
  7 tareas para 3 personas. La primera vence el 22/12» (regla 8).

### 6.4 · Editor de respuesta y de documento

- **Respuesta:** el editor tiene a la izquierda el texto con variables marcadas en color y, a
  la derecha, el resultado con un cliente elegido. Las variables sin valor salen en rojo, con
  su campo. En WhatsApp se añade una sección «Fuera de las 24 h» con la plantilla de Meta, su
  estado de aprobación y el orden de sus variables.
- **Documento:** el mismo editor con formato (títulos, listas, tablas sencillas, logo de la
  firma `conta_envio_firma`) y bloques `{{#si cliente.es_sociedad}}…{{/si}}`. El PDF se genera
  **en el servidor**, en una edge function con un motor de HTML a PDF, para que sea igual en
  todos los navegadores y su huella sea la que se guarda. `jspdf` maqueta mal los textos largos
  (decisión técnica que se confirma en D1).
- **«Generar y mandar a firmar»**: «Hoja de encargo HE-2026-0142 generada y enviada a firmar a
  Ana Ejemplo por correo. Caduca en 7 días.»

### 6.5 · Medidas

Para cada proceso, sus pasos como barras horizontales, con la mediana de días partida en
«trabajo», «esperando al cliente» y «parado». El más atascado va arriba, pero se ven todos.
Al pulsar un paso salen sus tareas abiertas más viejas. Encima, una línea: «El 303 4T tardó
de mediana 6,1 días; el 3T, 7,4.»

### 6.6 · Mercado

Es una pestaña más de la biblioteca, «Mercado», que sustituye a «De serie»: las de Folvy salen
primero, con su marca de verificadas. Las tarjetas dicen tipo, autor, «Instalada en 38
despachos · a tiempo en el 92 %», cuántos pasos tiene y qué roles pide. Antes de instalar, una
vista previa contra un cliente de la cuenta, como en §6.3. La confirmación dice: «Instalada
«Alta de sociedad limitada» (v1, de Gestoría Ejemplo): 9 pasos para Fiscal y Laboral; 1 campo
nuevo creado: «Fecha de constitución»».

En «Mis publicaciones», el autor ve el estado de revisión, las instalaciones y las
valoraciones de lo suyo.

---

## 7 · Plan por PR pequeños

Cada PR lleva su tanda (si toca base) en su carpeta, con ensayo antes del real, y sus pruebas
de zona. El orden es el del encargo: tareas y procesos, luego correo y WhatsApp, luego
documentos.

| # | PR | Qué | Base | Modelo |
|---|---|---|---|---|
| 0 | `crm/plantillas-diseno` | Este documento y la maqueta | No | Opus |
| 1 | **T1 · Biblioteca y editor de tareas** | Pantalla `crm/plantillas` (pestaña Tareas), la entrada en `crm/menu.ts`, editar las de `conta_crm_tarea_plantilla` como están, «Gestionar plantillas» desde Nueva tarea | No | Sonnet |
| 2 | **T2 · Versiones, área y ancla** | `conta_crm_plantilla_version`, las columnas de §4.2, `conta_crm_tarea_lanzar`, `conta_crm_plantilla_publicar` y el aviso de la regla 8 | Sí, solo añade | Opus diseña la función; Sonnet construye |
| 3 | **P1 · Procesos a mano** | `conta_crm_proceso_plantilla` y `conta_crm_proceso`, el editor de §6.3, «Lanzar proceso» en la ficha y las dependencias | Sí | Sonnet; Opus revisa la vista previa |
| 4 | **P2 · Calendario fiscal** | El mercado de §4.9 con Folvy como único autor, y sus plantillas de serie: 303/111/115/130/200/390/347, cierre, alta, baja y renta; `se_activa`, `conta_crm_proceso_calendario`, las propuestas en Hoy y el cron | Sí | **Opus** (idempotencia, plazos y volumen); Sonnet la siembra |
| 5 | **P3 · Medidas** | La vista de §4.7 y la pestaña Medidas | Sí, una vista | Sonnet |
| 6 | **R1 · Variables y respuestas de correo** | `conta_crm_variable`, el motor TS + SQL con las mismas pruebas, `conta_crm_respuesta`, «/» en la bandeja, los mensajes de CRM02 como respuestas de serie y la firma con el motor nuevo | Sí | Opus el motor; Sonnet la pantalla |
| 7 | **R2 · WhatsApp** | Respuestas de WhatsApp y las plantillas de Meta fuera de las 24 h, desde la pantalla | Sí, columnas | Sonnet |
| 8 | **D1 · Documentos** | `conta_crm_documento_plantilla` y `_emitido`, el editor, el PDF en la edge, numeración y bucket | Sí + edge | Opus elige el motor de PDF; Sonnet construye |
| 9 | **D2 · Firma** | Mandar a firmar con el portal y, al firmar, el requerido «tenido» (FD14). Hoja de encargo, mandato y cartas de serie con **los textos que dé Julio** | Sí | Sonnet |
| 10 | **IA · Sugerencias** | `conta_crm_plantilla_sugerencia`, la detección de repetidas y la pestaña Sugerencias | Sí | Opus diseña la detección; Sonnet la pantalla |

| 11 | **M1 · Mercado: publicar e instalar, gratis** | Abre a los despachos el mercado que en P2 solo tenía a Folvy de autor: el limpiador, la revisión de Folvy, instalar con mapeo de roles y campos, ofrecer actualizaciones, contar instalaciones y lanzamientos | Sí | **Opus** el limpiador y la seguridad; Sonnet las pantallas |
| 12 | **M2 · Mercado: valoraciones y medidas entre despachos** | Estrellas de quien la usó, «a tiempo en el %» con mínimo de 5 despachos, denuncias y «adoptar solo estos pasos» | Sí | Opus la agregación anónima; Sonnet el resto |
| 13 | **M3 · Plantillas de pago** | Solo si Julio decide J12: Stripe Connect, comisión, facturas | Sí + edge | Opus |

**El mercado va detrás de las versiones (T2) y de las de serie (P2).** P2 crea ya las tablas
del mercado de §4.9 con Folvy como único autor. M1 solo abre la publicación a los despachos.

**Lo que entra de §2.5, por PR:** T2, el suplente si falta el titular (6). P1, el paso «Pedir al
cliente» (2). P2, reaplicar las fechas cuando cambia el plazo (1) y las plantillas de serie como
paquete (7). P3, los cambios en bloque (8). R1, el hueco que pregunta (4) y «Rellenar ahora» (5).
D2, los firmantes por rol (3) y el alta que nace al firmarse la hoja de encargo (9).

T1 no toca la base: así sale pronto lo que Julio echa en falta hoy, crear y editar plantillas.

---

## 8 · Riesgos

| Riesgo | Cómo se frena |
|---|---|
| **Avalancha de tareas.** 300 clientes por 4 modelos son miles de tareas en un día | Vista previa con números, `activacion = 'propone'` por defecto y el `unique` de `conta_crm_proceso` |
| **Duplicados al pasar dos veces** el calendario o al publicar a mitad de periodo | La llave única por versión, cliente y periodo, y la comprobación por plantilla del calendario |
| **Romper la cobranza.** Usa `conta_crm_tarea_desde_plantilla` y la plantilla «Cobranza fin de mes» | No se toca la función (regla 2). La biblioteca marca «La usa Cobranza» en esa plantilla |
| **Plazos que cambian.** La renta la fija cada año una orden ministerial | El ancla lee siempre `conta_crm_plazo()`. Sin plazo, la tarea nace con «Plazo sin publicar» y no con una fecha inventada |
| **Variables de otro cliente** (el fallo de HubSpot) | Se resuelven en el servidor contra el registro abierto, con prueba de una cuenta ajena |
| **Fugas de datos sensibles** por WhatsApp o en documentos | La marca `sensible`, la confirmación y los bloqueos de §5 |
| **Textos legales mal hechos** (hoja de encargo, mandato, RGPD, prevención de blanqueo) | Se usan los de Julio (J3). Folvy no redacta derecho |
| **Meta tarda en aprobar** o rechaza una plantilla de WhatsApp | El estado está a la vista y hay correo de reserva |
| **El PDF del servidor** pesa o falla en la edge | Se mide en D1. Si falla, `jspdf` solo para cartas cortas |
| **El mapa único (NAV3)** mueve los menús a la vez | La entrada va en `crm/menu.ts` hasta NAV3. Se avisa a la sesión «mapa único» con la entrada de §6.1 |
| **Una plantilla publicada con datos de un cliente** | El limpiador bloquea, Folvy revisa (J11), una denuncia oculta el anuncio al momento y las cifras van agregadas con un mínimo de 5 |
| **Una actualización del autor que rompe la copia adaptada** | Nunca se impone: se ofrece con la diferencia contra la copia, y adoptarla crea una versión local nueva |
| **Investigación incompleta.** No se leyeron las páginas de los líderes | Antes de P2 y D1 se repasa con los hosts permitidos (lista en el mensaje a la coordinadora) |

---

## 9 · Decisiones de Julio (con mi recomendación)

| # | Pregunta | Recomiendo |
|---|---|---|
| **J1** | El calendario fiscal, ¿crea las tareas solo o las propone con un botón? | **Propone** el primer trimestre: «Enero: 212 tareas del 303 4T para 4 personas · Crear». Después, cada plantilla puede pasar a «sola» |
| **J2** | ¿Firma propia del portal (código al correo o al móvil, gratis, firma simple) o un proveedor de firma avanzada (Signaturit, VIDsigner; de pago por firma)? | **Portal** para la hoja de encargo y las cartas. Valorar un proveedor solo si algún documento lo exige |
| **J3** | Los textos de la hoja de encargo, el mandato y las cartas, ¿quién los da? | **Julio**, los que usa hoy, sin datos de clientes. Se convierten a plantilla y él los aprueba |
| **J4** | Días hábiles: ¿qué festivos? | Los **nacionales y los de la comunidad** de cada cuenta, con sábados inhábiles, como cuenta la AEAT |
| **J5** | Al publicar una versión, ¿qué pasa con lo que está en curso? | **Sigue con su versión.** Botón opcional para pasar a la nueva los que no han empezado, con vista previa |
| **J6** | ¿Qué puede leer la IA para proponer plantillas? | **Solo tareas** (títulos, fechas, tiempos) en la primera versión. Los correos, más adelante y si él lo dice |
| **J7** | Mercado de plantillas entre despachos | **Decidido por Julio (18/12): sí.** Primera entrega recomendada: **M1**, solo gratis, con revisión de Folvy, con instalar como copia propia y actualizaciones que se ofrecen. Muestra instalaciones y lanzamientos, sin estrellas todavía. Las valoraciones y el «a tiempo en el %» van en M2, cuando haya al menos 5 despachos por plantilla. El pago, en M3 y solo si J12 dice que sí |
| **J8** | ¿Quién publica plantillas: administradores y encargados (como hoy) o solo administradores? | **Como hoy.** Las respuestas «solo yo» las crea cualquiera |
| **J9** | Si la AEAT prorroga un plazo, ¿se mueven solas las tareas ancladas a él? | **Sí, solas**, salvo las que alguien fijó a mano, con aviso en Hoy: «Prorrogado el 303 4T al 06/02: 212 tareas movidas, 7 no (fijadas a mano) · Ver». Nunca hacia atrás sin preguntar |
| **J10** | ¿El autor sale con el nombre de su despacho o anónimo? | **Lo elige el autor** al publicar. Por defecto, el nombre del despacho: es su escaparate |
| **J11** | ¿Quién revisa lo que se publica? | **Folvy** (Julio o alguien en quien delegue), cada publicación en M1. Cuando haya volumen y el limpiador lleve meses sin fallar, solo una muestra |
| **J12** | ¿Plantillas de pago? | **Más adelante (M3).** Antes, hay que hablar con la gestoría de Folvy de la facturación entre despachos, el IVA y la comisión. La comisión la fija Julio entonces. Recomiendo abrir el pago solo a autores verificados |
