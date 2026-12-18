# Plantillas del CRM: diseño (18/12/2026)

> Encargo de la coordinadora del CRM (cuenta B). Es **estudio y diseño**: no se construye
> nada. Producto: **Sumied**. Maqueta con datos inventados:
> [`plantillas_maqueta.html`](plantillas_maqueta.html).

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

### 2.1 · Fuentes y alcance

Desde esta sesión no se pudieron abrir las páginas. Los hosts de ayuda de TaxDome,
Karbon, Financial Cents, Bitrix24 y HubSpot no resolvieron (`ENOTFOUND`) y no se
rodearon. La lista va a la coordinadora para pedir permiso a Julio. Lo de abajo sale de los
**resúmenes del buscador**, contrastados entre sí. Lo que no se pudo confirmar va como «¿?».
Los enlaces están en §2.4. Este repositorio no guarda capturas ni textos copiados de ellos.

### 2.2 · Comparativa

| | Tipos | Variables | Condiciones | Repetición y fechas | Dependencias | Compartidas o mercado | Versiones | Firma |
|---|---|---|---|---|---|---|---|---|
| **Bitrix24** | Tareas (subtareas, listas), procesos de negocio, documentos CRM (.docx), respuestas rápidas | Códigos de campo del CRM en el documento; constantes del proceso | Sí, en el diseñador de procesos («y» y «o») | Tareas y elementos recurrentes; plazo desde la creación | Pasos del proceso; las subtareas no dependen entre sí | Apps del marketplace | Un cambio solo llega a las tareas nuevas; ¿los procesos en curso? | ¿? |
| **TaxDome** | Pipeline, job, task, correo, propuesta, firma, *organizer* | Corchetes: `[ACCOUNT_NAME]`, `[DUE_DATE]`; campos propios (no en *organizers*) | ¿? | Jobs programados y recurrentes por pipeline | *Automove*: el job avanza solo al cerrarse sus tareas | Marketplace de pipelines y plantillas | Un pipeline cambiado vale para lo que entre después | Sí, plantillas de solicitud de firma |
| **Karbon** | Work templates, listas, correo, tareas de correo | *Merge fields* de organización y fiscales por país | ¿? | Trabajos recurrentes; las fechas guardan sus desfases (+7 sigue siendo +7) | Automatizadores de lista: X días tras cerrar o cambiar de estado | ¿? | Solo duplicar y editar; cuesta llevar el cambio a lo recurrente ya creado | ¿? |
| **Canopy** | Workflow templates (proyecto, tareas, roles) | ¿? | Reglas por tarea, subtarea y solicitud | Recurrencias dentro de la plantilla | Reglas de automatización | Biblioteca de más de 100 | ¿? | Sí, firma y PDF rellenables |
| **Financial Cents** | Workflow templates (propias, de serie, por IA o subidas), proyectos recurrentes | Roles comodín que se asignan solos | ¿? | Recurrentes; una fecha fija (el 15) sigue siendo el 15 | Avisan al siguiente; las fechas dependientes se corren | Biblioteca pública | ¿? | ¿? |
| **HubSpot** | Plantillas de correo de ventas, *snippets*, secuencias | `{{contact.firstname}}` con **valor de reserva**; contacto, empresa, negocio, ticket y remitente | En marketing | Secuencias | Pasos de secuencia | Compartir con todos o con personas concretas | ¿? | No aplica |
| **Holded** | Más de 50 plantillas de documento; tareas | Contacto, producto, banco e impuestos se rellenan solos | ¿? | Facturas y tareas recurrentes | Al avanzar una oportunidad nace la siguiente tarea | ¿? | ¿? | ¿? |
| **Sage Despachos** | Expedientes, tareas y contratos; plantillas de asiento | ¿? | ¿? | ¿? (lo completa un tercero, Autodespro) | ¿? | Partners | ¿? | ¿? (VIDsigner) |
| **a3 (Wolters Kluwer)** | Procedimientos con ejemplos; más de 250 plantillas de documento (Word y CSV) | ¿? | ¿? | ¿? | ¿? | ¿? | ¿? | a3doc cloud (módulo aparte) |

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

Bitrix24: [plantillas de tarea](https://helpdesk.bitrix24.com/open/26109271/),
[API de procesos](https://apidocs.bitrix24.com/api-reference/bizproc/template/index.html),
[documentos](https://www.bitrix24.com/tools/crm/features/document-generation.php).
TaxDome: [pipelines](https://help.taxdome.com/article/1826-pipelines-overview),
[tipos de plantilla](https://help.taxdome.com/article/template-types-reference),
[shortcodes](https://help.taxdome.com/article/594-shortcodes-basic-applying-shortcodes),
[automove](https://blog.taxdome.com/scheduled-jobs-and-automove).
Karbon: [merge fields](https://help.karbonhq.com/en/articles/7157070-karbon-merge-fields-for-templates),
[fechas de tareas](https://help.karbonhq.com/en/articles/1524493-how-do-task-due-dates-work),
[guía de plantillas](https://help.karbonhq.com/en/articles/9467212-work-template-optimization-guide).
Financial Cents: [workflow templates](https://financial-cents.com/new-feature-workflow-templates/),
[ajustes](https://help.financial-cents.com/en/articles/8888118-default-settings-for-workflow-templates).
Canopy: [automatización](https://www.getcanopy.com/accounting-workflow-automation/).
HubSpot: [tokens](https://knowledge.hubspot.com/conversations/how-do-i-add-personalization-tokens-to-a-template-or-snippet),
[snippets privados](https://community.hubspot.com/t/enable-snippets-to-be-made-private-or-shared-with-team/21559).
Holded: [automatización](https://www.holded.com/es/automatizacion),
[plantillas PDF](https://www.holded.com/es/blog/plantillas-facturas-pdf).
Sage: [Sage Despachos](https://www.sage.com/es-es/productos/sage-despachos/).
a3: [a3ASESOR Ges](https://www.wolterskluwer.com/es-es/solutions/a3asesor-ges),
[a3innuva](https://www.wolterskluwer.com/es-es/solutions/a3innuva).
Reseñas: Capterra ([Bitrix24](https://www.capterra.com/p/113540/Bitrix24/reviews/),
[TaxDome](https://www.capterra.com/p/186749/TaxDome/reviews/),
[Karbon](https://www.capterra.com/p/156181/Karbon/reviews/),
[Financial Cents](https://www.capterra.com/p/186837/Financial-Cents/reviews/)) y G2
([Bitrix24](https://www.g2.com/products/bitrix24/reviews),
[Canopy](https://www.g2.com/products/canopy-tax/reviews)).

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
4. **Las versiones no rompen nada.** *(Contra Karbon y Bitrix24.)* Una plantilla publicada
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
8. **La biblioteca de serie es española y está viva.** Trae el 303, 111, 115, 130, 200, 202, 390,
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
`proceso_paso text`. `plantilla_id` ya existe.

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
- **`conta_crm_plantilla_serie`** es otro catálogo **global**, sin `account_id`: clave, tipo,
  versión y contenido. Es la biblioteca española de §3.2-8. Adoptar una plantilla copia su
  contenido a la cuenta (con `origen = 'serie'`). **Nunca la copia de la cuenta «Folvy
  Interno»** (regla 9).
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

---

## 5 · Seguridad

- **RLS** en todas las tablas de cuenta:
  `account_id = any ((select public.current_user_account_ids())::uuid[])`. Las leen todos los
  de la cuenta y las cambian los roles `administrador` y `encargado`, como
  `conta_crm_tarea_plantilla`. Una respuesta `solo_yo` la ven solo su propietario y los
  administradores.
- **Regla 9.** Toda consulta que ancle por nombre filtra antes por `account_id`. Por ejemplo,
  `_conta_crm_cobranza_plantilla` busca «Cobranza fin de mes» por cuenta, y así se mantiene.
  Una plantilla de serie se adopta **por su clave del catálogo global**, nunca buscando su
  nombre en otra cuenta. Los catálogos globales (`conta_crm_variable`,
  `conta_crm_plantilla_serie`, `conta_crm_plazo_*`) se leen enteros.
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
| 4 | **P2 · Calendario fiscal** | `conta_crm_plantilla_serie` con 303/111/115/130/200/390/347, cierre, alta, baja y renta; `se_activa`, `conta_crm_proceso_calendario`, las propuestas en Hoy y el cron | Sí | **Opus** (idempotencia, plazos y volumen); Sonnet la siembra |
| 5 | **P3 · Medidas** | La vista de §4.7 y la pestaña Medidas | Sí, una vista | Sonnet |
| 6 | **R1 · Variables y respuestas de correo** | `conta_crm_variable`, el motor TS + SQL con las mismas pruebas, `conta_crm_respuesta`, «/» en la bandeja, los mensajes de CRM02 como respuestas de serie y la firma con el motor nuevo | Sí | Opus el motor; Sonnet la pantalla |
| 7 | **R2 · WhatsApp** | Respuestas de WhatsApp y las plantillas de Meta fuera de las 24 h, desde la pantalla | Sí, columnas | Sonnet |
| 8 | **D1 · Documentos** | `conta_crm_documento_plantilla` y `_emitido`, el editor, el PDF en la edge, numeración y bucket | Sí + edge | Opus elige el motor de PDF; Sonnet construye |
| 9 | **D2 · Firma** | Mandar a firmar con el portal y, al firmar, el requerido «tenido» (FD14). Hoja de encargo, mandato y cartas de serie con **los textos que dé Julio** | Sí | Sonnet |
| 10 | **IA · Sugerencias** | `conta_crm_plantilla_sugerencia`, la detección de repetidas y la pestaña Sugerencias | Sí | Opus diseña la detección; Sonnet la pantalla |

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
| **J7** | Las plantillas de Julio, ¿se ofrecerán algún día a otros despachos de Folvy? | **Todavía no.** Primero la biblioteca de serie de Folvy. Un mercado, cuando haya varias cuentas |
| **J8** | ¿Quién publica plantillas: administradores y encargados (como hoy) o solo administradores? | **Como hoy.** Las respuestas «solo yo» las crea cualquiera |
