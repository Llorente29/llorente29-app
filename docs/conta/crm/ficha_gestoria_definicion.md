# Ficha de cliente de gestoría — definición completa (16/12/2026)

> Documento de DISEÑO para construir. Las sesiones Sonnet lo siguen al pie de la letra, un PR pequeño por área
> (orden en §6). Base: la maqueta v3 aprobada (`ficha_gestoria_v3.html`, fuera del repo, en la carpeta del proyecto)
> y el estado real de `src/modules/conta/crm/clientes/ficha/` en `main` a 16/12.
> Complementa, no sustituye, el contrato de PR del documento «Ficha de cliente de gestoría» y el plan F2–F10 del
> traspaso: cada PR de §6 dice a qué F corresponde.
>
> **Todos los ejemplos son inventados** (T11): «Inmuebles Ejemplo SL», NIF `B00000000`, personas «Ana Prueba»,
> «Luis Ejemplo». Ningún importe ni texto se ha copiado de la maqueta.
>
> «A COMPROBAR» = no se ha podido mirar `information_schema` desde la sesión de diseño. Quien construya lo comprueba
> contra `pg_class`/`pg_proc`/`information_schema` y pega el resultado en el PR (reglas 5 y 40).

---

## 0. Por qué hoy parece «muy básica» (captura real frente a la maqueta)

Comparando `ficha-ordenador.png` y `ficha-datos-secciones-ordenador.png` con la maqueta, lo que baja la sensación de
producto terminado, de más a menos peso:

| # | En la captura de hoy | En la maqueta | Arreglo (PR de §6) |
|---|---|---|---|
| 1 | Cada sección es un título de 16–17 px suelto y una tarjeta con una frase. No dice cuántos hay ni qué se puede hacer. | Cada sección tiene **barra de sección**: título 15 px, resumen en una línea («2 abiertos · 6 hechos»), chip discontinuo del módulo y las acciones a la derecha. | FD1 |
| 2 | Datos en **dos columnas de secciones**: Empresa al lado de Fiscal, con huecos enormes cuando una está vacía. | Datos **apilado a todo ancho** dentro de una caja; **dentro** de cada sección, los campos en dos columnas. | FD2 |
| 3 | Etiquetas de campo a 14–15 px en tinta oscura, filas de 32 px, lápiz visible en cada fila. | Etiqueta 12,5 px gris (`--muted`) en columna de 112 px, valor 13 px, fila de 24 px, el lápiz solo al pasar. | FD1/FD2 |
| 4 | Seis cifras con un «—» gigante y «Llega con Laboral». Parecen rotas. | Cifra con valor real; cuando no hay, frase corta en tenue y, si cabe, acción. | FD3 |
| 5 | Cabecera pobre: NIF, «company» (en inglés, sin traducir), ciudad. Sin servicios ni responsables. | Línea con NIF copiable · forma jurídica · actividad · ciudad · «cliente desde»; **chips de servicios**; **4 responsables** con cara y área. | FD3 |
| 6 | Índice sin números, sin «Ver como». | Índice pegajoso con el número de cada sección, sigue la lectura, «Ver como» a la derecha. | FD4 |
| 7 | Columna derecha con frases que prometen futuro («llegan con la ficha completa»). | Resumen, Siguiente paso con **tareas sugeridas**, Quién lo lleva con caras, Bitrix24 con cifras. | FD7 |
| 8 | El «guardado» sale como banda verde dentro de Datos y empuja todo hacia abajo. | Aviso flotante abajo, con el cambio dicho (««—» → «General»») y **Deshacer**. | FD1 |
| 9 | Banda de estado gris, sin las comprobaciones ni «Por qué». | Banda con «● Activo · estimado», tres comprobaciones con ✓ y botón «Por qué». | FD3 |
| 10 | Vacíos que solo dicen «no hay». | Vacío con la **acción** que lo llena («＋ Alta de trabajador», «Pedir al cliente»). | todas |

**Conclusión**: el 70 % de la diferencia es la **piel común de sección** (puntos 1, 3, 8, 10), no los datos. Por eso
FD1 va primero: cambia las seis secciones que ya existen sin traer un dato nuevo.

---

## 1. Las cinco decisiones que mandan

1. **Una sola columna de lectura + columna derecha de 320 px.** El cuerpo es `minmax(0,1fr) 320px`, separación 24 px.
   Las secciones se apilan a todo el ancho de la columna central; nunca dos secciones lado a lado.
2. **Toda sección usa el mismo marco** (`MarcoSeccion`): barra de sección + tarjetas. Un módulo nuevo solo pone el
   contenido; el marco, los estados (cargando, vacío, error) y la confirmación los pone la ficha.
3. **Se edita pulsando el dato**, en el sitio. Enter guarda, Esc cancela, el aviso flotante dice qué cambió y ofrece
   Deshacer 8 s. Lo que viene de fuera (Bitrix24, Cegid, GoCardless) no se edita aquí: lo dice el chip de origen y el
   título al pasar («Viene de Bitrix24; se cambia allí»).
4. **Nada vacío sin salida y nada que prometa futuro.** Un vacío lleva la acción que lo llena. Si la acción aún no
   existe, la sección del módulo no se registra (no se pinta una sección para decir «llegará»). Dentro de una sección
   que se abre a propósito no se esconden filas (regla 7): «Mostrar vacíos» y «Ver las 17» enseñan, no filtran.
5. **Cada botón importante confirma con contenido** (regla 8): «Enlace de pago enviado a facturas@… · 3 recibos,
   245,00 €», no «Hecho». Si falla, dice qué y por qué, en pantalla.

---

## 2. Sistema de diseño de la ficha

### 2.1 Tokens (de la maqueta a la piel del CRM)

La ficha usa **solo** variables de la piel (`src/modules/conta/crm/piel/piel.css`, `--crm-*` y `--s-*`). Se añaden a
`ficha.css` los alias `--fc-*` para lo que la piel no tiene. Equivalencias:

| Maqueta | Valor claro | Valor oscuro | Piel / alias a usar |
|---|---|---|---|
| `--bg` | #FFFFFF | #111113 | `--crm-fondo` |
| `--side` | #FAFAF9 | #0B0B0D | `--crm-lado` |
| `--soft` / `--soft2` | #F6F6F5 / #EDEDEB | #1A1A1D / #232327 | `--crm-suave` / `--crm-suave-2` |
| `--line` / `--line2` | #E7E7E4 / #D4D4D0 | #26262B / #3A3A40 | `--crm-linea` / `--crm-linea-2` |
| `--ink` / `--ink2` | #18181B / #45454C | #F2F2F3 / #C9C9CE | `--crm-tinta` / `--crm-tinta-2` |
| `--muted` / `--faint` | #6B6B73 / #9C9CA3 | #9A9AA2 / #6E6E76 | `--crm-apoyo` / `--crm-tenue` |
| `--acc`, `--accsoft`, `--accline` | #2457F5, #EEF3FF, #C7D5FD | #5B86FF, #1A2440, #2E3D73 | `--crm-accion`, `--crm-accion-suave`, `--crm-accion-borde` |
| `--warn*` (fondo, tinta, borde) | #FFF7E6, #8A5A00, #F3D08A | #2A2112, #F2C46B, #5C4620 | `--crm-aviso`, `--crm-aviso-tinta`, **`--fc-aviso-borde` (nuevo)** |
| `--bad*` | #FEF1F1, #B42318, #F8C9C4 | #2C1616, #FF8A80, #5A2424 | `--crm-mal`, `--crm-mal-tinta`, **`--fc-mal-borde` (nuevo)** |
| `--ok*` | #0F8A5F, #ECFDF5, #A7F3D0 | #4ADE9B, #0D261B, #1A4D36 | `--crm-bien` (la piel usa #047857: **se queda el de la piel**), `--crm-t-verde`, `--crm-t-verde-aro` |
| `--info*` | #EFF6FF, #1D4ED8, #BFDBFE | #111D3A, #93B1FF, #263A70 | `--crm-t-azul`, `--crm-t-azul-tx`, `--crm-t-azul-aro` |
| `--vio*` / `--turq*` | #F5F3FF/#6D28D9 · #F0FDFA/#0F766E | #1E1636/#BBA6FB · #0B2624/#6EE0CF | `--crm-t-violeta*` / `--crm-t-turquesa*` |
| `--sh` | 0 1px 2px rgba(16,24,40,.04) | 0 1px 2px rgba(0,0,0,.4) | `--crm-sombra` |
| `--sh2` | 0 8px 24px rgba(16,24,40,.12) | 0 8px 24px rgba(0,0,0,.5) | **`--fc-sombra-flotante` (nuevo)**; la piel tiene `--crm-sombra-alta` más suave, no sirve para el aviso flotante |

Colores de **origen** (chip `orig`, 10 px, alto 16 px, radio 4): Sumied = verde (`--crm-t-verde`), Bitrix24 =
turquesa, Cegid = violeta, GoCardless = azul. Fijos en todo el CRM; nunca otro color para un origen.

### 2.2 Tipografía (Inter, 14 px base, interlínea 1,45, cifras tabulares)

| Uso | Tamaño | Peso | Color |
|---|---|---|---|
| Nombre del cliente (h1) | 22 px, `letter-spacing -.01em` | 600 | tinta |
| Línea bajo el nombre, migas, barra | 13 px | 400 (los datos clave 500 en `tinta-2`) | apoyo |
| Título de sección (h2 de la barra) | 15 px | 600 | tinta |
| Resumen de sección | 12,5 px | 400 | tenue |
| Título de tarjeta (h3) | 13,5 px | 600 | tinta |
| Subtítulo de tarjeta | 12 px | 400 | tenue |
| Cabecera de grupo en Datos («EMPRESA») | 12 px mayúsculas, `.03em` | 600 | tinta-2 |
| Etiqueta de campo | 12,5 px | 400 | apoyo |
| Valor de campo, celdas de tabla | 13 px | 400 | tinta |
| Cabecera de tabla | 11,5 px | 500 | tenue, fondo `suave` |
| Cifra (valor) | 19 px, `-.01em` | 600 | tinta / verde / rojo |
| Cifra (etiqueta y sub) | 12 px | 400 | apoyo / tenue |
| Chip | 12 px (mini 11 px) | 500 | según tono |
| Botón | 13 px (chico 12 px) | 400 | tinta |

Importes siempre con `font-variant-numeric: tabular-nums` y alineados a la derecha. Formato `1.234,50 €`.

### 2.3 Espacios, radios, alturas

- Rejilla base 4. Página: `20px 28px 0` la cabecera; `18px 28px 60px` el cuerpo; separación entre secciones 30 px;
  entre la barra de sección y su contenido 10 px; entre tarjetas 14 px.
- Radios: tarjeta, cifra, banda, caja de Datos = 10 px; botón = 7 px; chip = 6 px; aviso = 8 px; celda de campo = 5 px;
  chip de origen = 4 px; cara del cliente = 12 px; cara de persona = círculo.
- Alturas: botón 30 px (chico 26); chip 22 (mini 18); fila de campo 24 mínimo (3 px arriba y abajo); fila de tabla
  `8px 14px`; cabecera de tarjeta `11px 14px`; barra superior 46 px.
- Sombras: todo lo que es caja lleva `--crm-sombra` y borde `--crm-linea`; al pasar, borde `--crm-linea-2`. Solo el
  aviso flotante y el cajón de Personalizar llevan la sombra alta.

### 2.4 Densidad: cómodo (por defecto) y compacto

Ya existe el conmutador «Tu forma de verlo» (`data-densidad`). En la ficha solo cambian tokens:

| | Cómodo (= maqueta) | Compacto |
|---|---|---|
| Fila de campo | 24 px, padding 3 px | 22 px, padding 1 px |
| Fila de tabla | `8px 14px` | `5px 12px` |
| Cabecera de tarjeta | `11px 14px` | `8px 12px` |
| Cifra | padding `10px 12px`, valor 19 px | `8px 10px`, valor 17 px, sin barritas |
| Separación entre secciones | 30 px | 20 px |
| Momento de Actividad | `8px 0` | `5px 0`, sin segunda línea si cabe en una |

Compacto **no** quita información ni columnas; solo aire.

### 2.5 Claro y oscuro

Todo por variables; ningún color escrito a mano en los `.tsx`. Prueba de aceptación: con `data-tema=oscuro`, ninguna
superficie blanca, ningún texto por debajo de contraste 4,5:1 (los `tenue` sobre `suave` se comprueban a mano), los
chips de origen y los avisos con sus tonos oscuros de §2.1. Las barras de «Cobrado por mes» usan `--crm-t-verde-aro`
en ambos temas.

### 2.6 Anchos y móvil

- **≥ 1180 px**: menú 212 + cuerpo de dos columnas (central + 320).
- **900–1179 px**: la columna derecha **sube arriba del cuerpo** como rejilla de tarjetas (`auto-fit, minmax(260px,1fr)`);
  cifras en 3 columnas.
- **< 900 px (móvil)**: sin menú lateral; barra inferior fija de 56 px (Ficha · Hoy · Bandeja · Tareas); márgenes
  14 px; cifras en 2 columnas; campos de Datos en **una** columna; índice en carrusel horizontal sin «Ver como»;
  tablas anchas pasan a **filas-tarjeta** (cada fila = bloque con la primera columna en negrita y el resto en
  pares etiqueta/valor); botones de la barra de sección pasan a un menú «⋯» salvo el principal.
- Objetivos táctiles de 40 px en móvil (botones chicos crecen a 36 px de alto).

### 2.7 Piezas comunes (FD1 las crea; ninguna sección inventa las suyas)

| Pieza | Qué es | Contrato |
|---|---|---|
| `MarcoSeccion` | Barra de sección + contenido + estados | Props: `titulo`, `resumen` (string corto), `modulo` (chip discontinuo; se omite para núcleo), `acciones: AccionFicha[]` (la `principal` en azul), `estado: 'cargando' \| 'vacio' \| 'error' \| 'listo'`, `vacio: { texto, accion? }`, `error: { texto, reintentar }`. |
| `Tarjeta` | Caja con cabecera (h3 + sub + derecha), cuerpo y pie opcional | Igual que `.tarjeta` de la maqueta. |
| `TablaFicha` | Tabla densa | Columnas tipadas (`texto`, `importe`, `fecha`, `chip`); fila total; fila «baja» en tenue; «Ver las N» si hay más de `limite` (por defecto 8); en móvil, filas-tarjeta. |
| `Campo` | Fila etiqueta/valor editable en el sitio | §4.1. |
| `ChipOrigen` | Sumied · Bitrix24 · Cegid · GoCardless | Título al pasar: «Viene de X; se cambia allí» o «Pulsa para cambiarlo». |
| `Progreso` | Barra de pasos de un trámite | N segmentos de 4 px; hechos al 45 %, actual lleno; verde si cerrado bien; ámbar si parado. |
| `VacioConAccion` | Recuadro discontinuo 1 px `linea-2`, radio 8, texto 12,5 px apoyo + botón | Nunca icono grande ni ilustración: en una ficha densa, el vacío es una línea. |
| `Esqueleto` | Barras grises animadas con la forma final | Misma altura que el contenido real para que nada salte al cargar. |
| `AvisoFlotante` | Abajo al centro, fondo `tinta`, texto `fondo`, 13 px, radio 8 | 2,6 s para informar; **8 s con botón Deshacer** si deshace; `role=status`; uno a la vez. |
| `Cara` | Iniciales en círculo 20 px (lista) o cuadrado redondeado 28 px (relación) | Color estable por id de persona. |

---

## 3. Anatomía y comportamiento global

Orden vertical: barra superior → cabecera → banda de estado → 6 cifras → avisos → (índice + secciones | columna
derecha).

**Barra superior (46 px, pegajosa, fondo translúcido con desenfoque)**: migas «Clientes › Nombre», «8 de 190» de la
lista de la que vino (si vino de una lista), flechas ↑ ↓ para el anterior/siguiente de esa lista, «Buscar Ctrl K»,
«Personalizar ficha» (solo quien administra el CRM).

**Atajos de la ficha** (solo con el foco fuera de un campo; `?` los enseña en una capa):

| Tecla | Hace |
|---|---|
| `J` / `K` | Siguiente / anterior cliente de la lista de la que vino |
| `1`…`9`, `0` | Salta a la sección n.º del índice (`0` = Actividad) |
| `N` | Nota nueva en Actividad (foco en el cuadro) |
| `T` | Tarea nueva (en Siguiente paso) |
| `Enter` sobre un campo | Editar; `Enter` guarda; `Esc` cancela; `Tab` guarda y pasa al siguiente campo |
| `Ctrl+Z` | Deshace el último guardado mientras su aviso está visible |
| `C` | Copia el NIF |
| `?` | Lista de atajos |

**Carga**: la cabecera, la banda y las cifras se pintan con lo que trae `conta_crm_ficha_*`/`ContextoFicha` (una
llamada). Cada sección carga lo suyo por separado (React Query, clave por `party_id` y sección), con su `Esqueleto`.
Una sección que falla no tumba la ficha: su `MarcoSeccion` pinta el error con «Reintentar».

**Enlace profundo**: `?s=<seccion>` abre la ficha posada en esa sección (lo usan avisos, cifras y la bandeja).

---

## 4. Área por área

Formato fijo: **(1)** para qué · **(2)** contenido · **(3)** estados · **(4)** interacciones · **(5)** datos y lo que
falta · **(6)** líderes · **(7)** aceptación.

### 4.0 Cabecera

1. **Para qué.** En 3 segundos: quién es, qué le llevamos y quién del despacho lo lleva. La pregunta típica: «me
   llama este cliente, ¿qué tiene contratado y a quién se lo paso?».
2. **Contenido.**
   - Izquierda: cara 48×48 radio 12 con iniciales (degradado de acción a violeta para empresas; tono de la persona
     para autónomos/particulares).
   - h1 22 px con el nombre; a su lado, si procede, chip `bad` «Suspendido» o chip `warn` «Baja en curso».
   - Línea 13 px: **NIF copiable** (subrayado discontinuo, cursor copiar) · forma jurídica **en español**
     («Sociedad limitada», nunca `company`) · actividad y CNAE · ciudad · «Cliente desde mar 2021 (5 años)».
   - Chips de servicios (azul `info`): uno por servicio contratado, con el detalle útil dentro
     («Laboral · 3 trabajadores»). Al final, chip neutro del grupo de empresas si lo hay («Grupo Ejemplo · 2 empresas»).
   - Responsables: hasta 4 píldoras 26 px (cara 20 px + nombre + área en tenue: gestor, contable, laboral, renta).
   - Derecha: «WhatsApp» · «Correo» · «Llamar» (solo los que tengan dato), «＋ Nuevo ▾» (nota, tarea, trámite, cobro
     suelto, documento, trabajador) y «⋯» (unir con otra ficha, ver en Bitrix24, historial de cambios, suspender).
3. **Estados.** Cargando: esqueleto de h1 y línea. Sin NIF: «Sin NIF · Añadir» (pulsa y edita). Sin servicios: chip
   neutro «Sin servicios contratados · ＋ Servicio». Sin responsables: píldora discontinua «＋ Asignar responsable».
4. **Interacciones.** Pulsar el NIF copia y avisa «NIF B00000000 copiado». Pulsar un chip de servicio lleva a
   Contratado. Pulsar una persona abre su ficha de Equipo en un panel. «Asignar responsable» abre el mismo selector
   que «Quién lo lleva» (§4.15).
5. **Datos.** Nombre/NIF/forma/ciudad: `FiscalCliente` de `ficha/api.ts` (la tabla fiscal de party, **zona de la
   otra cuenta: solo leer**). Actividad/CNAE/alta: campos de sector `conta_crm_atributo`+`conta_crm_cliente_dato` o
   Bitrix (`conta_crm_bitrix_crudo`). Servicios: suscripciones activas `conta_gc_suscripcion` + líneas `conta_linea`
   (ya lo calcula `useLoQuePaga`; no se duplica). Responsables: **falta `conta_crm_cliente_responsable`** (no está en
   las migraciones del repo; es el F3) — hasta entonces, el responsable de Bitrix como una sola píldora con origen.
   Traducción de `entity_kind`: tabla de textos en el cliente (A COMPROBAR los valores posibles en la base).
6. **Líderes.** Attio y HubSpot ponen arriba «highlights» elegidos por el administrador; Karbon enseña el equipo
   asignado del cliente con su función; TaxDome pone etiquetas de servicio como chips de color. **Copiamos**: chips de
   servicio con detalle, equipo con área, NIF copiable de un toque.
7. **Aceptación.** [ ] h1 22 px/600 · [ ] forma jurídica en español · [ ] NIF copia y confirma con el NIF ·
   [ ] chips de servicios con su detalle · [ ] responsables con cara y área · [ ] botones solo si hay dato ·
   [ ] «Nuevo ▾» con 6 entradas · [ ] en móvil, botones bajo el nombre y sin salirse.

### 4.1 Banda de estado

1. **Para qué.** Saber si es cliente vivo y si el sistema se fía de ello. Evita cobrar o trabajar para quien se fue.
2. **Contenido.** Una banda 9×14 px radio 10, a todo el ancho: «● Activo» (14 px, color del estado) + chip mini
   «estimado» si lo calcula la máquina + hasta 3 comprobaciones con ✓ o ✗ («Cobro activo en GoCardless (6 cuotas)»,
   «Sin recibos devueltos», «Responsables asignados») + a la derecha «Calculado hace 10 min» en tenue y botón chico
   «Por qué». Tonos: activo verde; inactivo gris; revisar ámbar; suspendido rojo (lo pinta `BandaSuspendido`).
3. **Estados.** Sin cálculo aún: «Sin calcular · Calcular ahora». Error: la banda no sale y no tapa nada más.
4. **Interacciones.** «Por qué» abre un desplegable con el porqué completo, la hora y «Marcar a mano: Activo /
   Inactivo», que pide motivo y confirma «Marcado Inactivo a mano por Ana Prueba. Deja de estimarse».
5. **Datos.** `conta_crm_cliente_estado` (estado, estimado, revisar, porque, cobro_al_mes, calculado_at): ya existe.
   **Falta** guardar las comprobaciones sueltas para pintarlas con ✓/✗ (hoy es un texto `porque`): columna
   `comprobaciones jsonb` (A COMPROBAR) o derivarlas en el cliente de `ContextoFicha` (decisión: **derivarlas en el
   cliente**, sin migración).
6. **Líderes.** HubSpot «lifecycle stage» con historial; Karbon «client status». **Copiamos** el porqué visible y el
   «a mano manda», que ninguno de los dos explica tan claro.
7. **Aceptación.** [ ] banda de un solo renglón a 1440 px · [ ] 3 comprobaciones con ✓/✗ · [ ] «Por qué» confirma con
   el motivo y la hora · [ ] marcar a mano deja rastro en Actividad.

### 4.2 Las 6 cifras

1. **Para qué.** Lo esencial en 5 segundos sin bajar: cuánto paga, cuándo cobra, si debe, cuántos trabajadores, qué
   plazo viene y cuándo hablamos por última vez.
2. **Contenido.** Rejilla de 6 columnas, separación 10 px. Cada cifra: etiqueta 12 px (con su icono de 13 px **con
   nombre**, nunca icono solo), valor 19 px/600, sub 12 px tenue en una línea con puntos suspensivos. Orden:
   Paga al mes (verde) · Próximo cobro («4 ene · 310,00 €», sub «y 120,00 € el 8 ene · GoCardless») · Debe (0 € en
   tinta; >0 en rojo; barritas de 8 meses debajo) · Trabajadores («3 en alta», sub «1 baja en 2026») · Próximo plazo
   («20 ene · 111 y 115», sub «5 modelos en enero») · Último contacto («hace 1 mes», sub «2 nov · WhatsApp»).
3. **Estados.** Cargando: esqueleto del valor. **Sin dato: nunca un «—» grande.** El valor pasa a 14 px tenue con la
   frase («Sin cobro activo», «Sin trabajadores», «Sin plazos») y, si el módulo existe, un enlace 12 px con la
   acción («＋ Servicio», «＋ Alta»). Si el módulo no existe aún (Laboral, Obligaciones), la cifra **no se registra**
   y la rejilla toma 4 o 5 columnas; el hueco lo ocupa la siguiente cifra configurada en Personalizar.
4. **Interacciones.** Toda la cifra es botón: lleva a su sección (`irA`) y la resalta 1,6 s con borde de acción.
5. **Datos.** Paga/Próximo/Debe: `modeloCobros` + `useLoQuePaga` (GoCardless `conta_gc_cobro`, `conta_gc_suscripcion`,
   `conta_gc_devolucion`). Trabajadores: F4. Próximo plazo: F5. Último contacto: `ultimoContacto` del contexto, que
   hoy solo mira conversaciones de Sumied; **debe mirar también la actividad copiada de Bitrix** (F7) y decir el canal.
6. **Líderes.** Attio «highlights» configurables; HubSpot «data highlights» con 4 propiedades. **Copiamos** que se
   eligen en Personalizar y que cada cifra lleva a su detalle.
7. **Aceptación.** [ ] ningún «—» de 19 px en pantalla · [ ] cada cifra navega y resalta · [ ] Debe en rojo solo si
   >0 · [ ] a 1180 px, 3 columnas; en móvil, 2.

### 4.3 Avisos

1. **Para qué.** Lo que está mal o en riesgo **en este cliente** y qué hacer, sin buscarlo: certificado caducado,
   factura que saldrá mal, trámite parado, cuota desfasada, duplicado.
2. **Contenido.** Lista bajo las cifras, separación 6 px. Cada aviso: icono con nombre (⚠ rojo, ! ámbar, i azul),
   **título en negrita** + una frase de consecuencia («Paga la vigilancia y sin certificado no se puede vigilar»),
   origen en pequeño («Dato de Bitrix24»), botón principal y, si aplica, secundario («Ya está renovado»). Se ven los 3
   más graves (rojo > ámbar > azul, y dentro por fecha); el resto tras «Ver N avisos más ▾». Un aviso nunca ocupa
   más de 2 renglones a 1440 px.
3. **Estados.** Sin avisos: la zona no ocupa sitio (no es una pantalla abierta a propósito; regla 7 lo permite).
   Error leyendo una fuente: un aviso gris «No se ha podido comprobar Cegid · Reintentar».
4. **Interacciones.** Botón principal = acción real (crea tarea, abre trámite, abre sección) con confirmación con
   contenido. «Descartar»/«Ya está» pide motivo corto, oculta el aviso **para todos** y queda en Actividad; se puede
   deshacer 8 s. Un aviso descartado vuelve si cambia el dato que lo produjo.
5. **Datos.** Los avisos se registran con `registrarAviso` (cada módulo los suyos) y se calculan con `ContextoFicha`.
   **Falta** dónde guardar el descarte: tabla nueva `conta_crm_ficha_aviso_descarte (account_id, party_id, aviso_id,
   huella, motivo, por, at)` — `huella` = hash del dato que lo disparó (A COMPROBAR que no existe; `conta_crm_aviso`
   es otra cosa: avisos a personas del motor de reglas).
   Avisos de la primera tanda (F6): certificado caducado o a <30 días; retención distinta entre Cegid y Sumied;
   trámite parado más de `dias_max` de su paso (`conta_crm_paso.dias_max`); cuota de Bitrix distinta de lo cobrado;
   ficha duplicada en Cegid; recibo devuelto sin resolver; sin hoja de encargo firmada.
6. **Líderes.** Pipedrive «rotting» de tratos parados; TaxDome alertas de documento pendiente. **Copiamos** el aviso
   accionable con consecuencia escrita y el descarte con motivo (ninguno lo deja trazado).
7. **Aceptación.** [ ] máximo 3 visibles + «Ver N más» · [ ] cada aviso con consecuencia y origen · [ ] el botón
   confirma con contenido · [ ] descartar pide motivo y sale en Actividad · [ ] oscuro legible.

### 4.4 Índice y «Ver como»

1. **Para qué.** Saltar a la sección sin desplazarse y que cada área (laboral, renta…) vea primero lo suyo.
2. **Contenido.** Fila pegajosa bajo la barra (`top: 46px`), borde inferior; pestañas 13 px con número en píldora
   11 px (Contratado 5, Laboral 3, Obligaciones 10, Trámites 8, Personas 2, Renta 3, Actividad 14); la activa en tinta
   500 con subrayado de acción 2 px. A la derecha, «Ver como [Todo ▾]» (Fiscal y contable, Laboral, Cobros, Renta).
3. **Estados.** Sección sin datos: sin número, no se esconde. En «Ver como», las secciones de otras áreas se ocultan
   del cuerpo y sus pestañas quedan al 45 % de opacidad, **pulsables** (al pulsar se muestra esa sección).
4. **Interacciones.** Sigue la lectura (IntersectionObserver con margen superior de 110 px). `1`…`0` saltan. «Ver
   como» se recuerda por persona y arranca con el área de su rol de Equipo.
5. **Datos.** `seccionesDe(ctx)` + `cuenta()` de cada sección; rol de Equipo (`conta_crm_rol`/`conta_crm_persona`,
   A COMPROBAR la columna de área). Preferencia por persona: `conta_crm_ajuste` o `conta_crm_vista` (A COMPROBAR cuál
   sirve; no crear tabla si una de las dos vale).
6. **Líderes.** HubSpot «tabs» por equipo; Attio vistas de registro. **Copiamos** la vista por rol sin esconder nada
   del todo.
7. **Aceptación.** [ ] pegajoso al bajar · [ ] números correctos · [ ] la activa cambia al desplazarse · [ ] «Ver
   como Laboral» deja Laboral, Trámites, Personas, Documentos, Actividad y Datos.

### 4.5 Datos

1. **Para qué.** La hoja de datos del cliente para trabajar con él: régimen, modelos que presenta, correo de facturas,
   IBAN, administrador. Tarea típica: «voy a presentar el 303, ¿qué régimen de IVA tiene y a qué correo mando?».
2. **Contenido.**
   - Barra de sección: «Datos» · resumen «pulsa un dato para cambiarlo» · derecha «Mostrar vacíos» (fantasma) y
     «＋ Añadir campo».
   - Leyenda de una línea: «De dónde sale cada dato: [Sumied] [Bitrix24] [Cegid] [GoCardless] · lo de Bitrix24 se lee
     aquí y se cambia allí mientras convivan».
   - **Una caja** (radio 10, padding `8px 16px 12px`) con las secciones **apiladas**, separadas por una línea; cada una
     con su cabecera de grupo plegable (mayúsculas 12 px + ▾) y **sus campos en 2 columnas** (separación 32 px).
   - Orden y campos de serie (configurables por despacho en Personalizar):
     - **Empresa**: Razón social · Nombre comercial · NIF (con «sin comprobar en la AEAT» en tenue si no se comprobó) ·
       Forma jurídica · Actividad · IAE · CNAE · Alta de la actividad · Web.
     - **Fiscal**: Estimación/Régimen · Régimen de IVA · Presenta (mensual/trimestral) · Modelos · Retención en
       nuestras facturas (ámbar si discrepa de Cegid) · Operaciones (nacionales/intracomunitarias) · Certificado
       digital (rojo si caducado).
     - **Contacto**: Teléfono (con «· WhatsApp» si lo tiene) · Correo de facturas · Otros correos · Dirección fiscal.
     - **Cobro y banco**: Forma · Emisor · Día de cargo · Banco · IBAN (delicado) · Código en Cegid.
     - **Socios y administradores**: Administrador/a (enlace a su ficha) · DNI (delicado) · Alta en RETA · Escritura de
       poderes. Si hay varias personas, un renglón por persona con su relación y %; el detalle vive en §4.11.
     - **Laboral**: Trabajadores · Convenio · Centro de trabajo · Código de cuenta de cotización.
     - **Alta y origen**: Cliente desde · Tipo de cliente · En Bitrix24 desde · Entró por.
     - **Otros datos**: los campos del sector sin sección (solo si hay alguno).
   - Cada campo: etiqueta 112 px · valor · a la derecha, lápiz (solo al pasar) y chip de origen.
   - Vacíos: ocultos por defecto; al pie de cada grupo «＋ 3 vacíos» (12 px acción) que los despliega **en ese grupo**.
3. **Estados.** Cargando: esqueleto de 7 grupos × 4 filas. Grupo sin ningún dato: se ve su cabecera y «＋ 4 vacíos»
   (nunca se esconde el grupo). Error al guardar: el campo vuelve al valor anterior, borde rojo 1,6 s y aviso «No se
   ha guardado el Régimen de IVA: <motivo>. Tu texto sigue en el campo» (el texto escrito no se pierde). Muchos
   campos (>40 del sector): «Otros datos» plegado por defecto con su número.
4. **Interacciones.**
   - **Pulsar el valor edita** (no hay lápiz por fila visible). Tipos: texto, fecha (selector), lista (desplegable en
     el sitio), importe, sí/no (conmutador inmediato, sin Enter). Enter/Tab guarda; Esc cancela.
   - Aviso flotante: «Guardado: Régimen de IVA «—» → «General». Deshacer» (8 s). Queda en Actividad como «Cambio de
     dato» y en el historial del campo.
   - Al pasar por un valor de fuera: cursor normal y título «Viene de Bitrix24; se cambia allí».
   - Delicados (IBAN, DNI): «•••• ver». Ver pide el permiso y queda apuntado (`conta_crm_dato_ver_apunte`); confirma
     «IBAN visible 30 s. Queda apuntado que lo has visto».
   - «Añadir campo»: cajón con sección (obligatoria), nombre y tipo; el campo aparece en su sección, nunca en una
     pestaña aparte.
   - Historial de un campo: clic derecho o «⋯» al pasar → «Ver cambios» (quién, cuándo, de qué a qué, desde dónde).
5. **Datos.** Filas: `modeloDatos.ts` (`seccionesDatos`). Fiscales: `FiscalCliente` (party, otra cuenta: escribe por
   la función que ya usa `Escribir`). Sector: `conta_crm_atributo` (con `seccion`, F2 #1207) + `conta_crm_cliente_dato`.
   Defectos por tipo: `conta_crm_cliente_seccion_defecto` (F2). Historial: `conta_cliente_dato_cambio` (existe;
   A COMPROBAR que guarda origen y autor). Bitrix: `conta_crm_bitrix_crudo` vía el mapa de campos del F3. Cegid:
   código y dirección (A COMPROBAR la tabla de clientes de Cegid). **Falta**: «comprobado en la AEAT» del NIF
   (columna o rastro; A COMPROBAR si Verifactu ya lo guarda); campos de Fiscal y Laboral de serie como atributos del
   sector «asesoría» (sembrar en la plantilla del sector, no a medida de un despacho).
6. **Líderes.** Attio: atributos editables en el sitio con historial por atributo y «show empty». HubSpot: «About»
   con propiedades agrupadas y «View all properties». **Copiamos** las dos cosas y añadimos el origen por fila, que
   ninguno tiene y aquí es imprescindible mientras convivan Bitrix y Cegid.
7. **Aceptación.** [ ] grupos apilados a todo ancho, campos en 2 columnas dentro · [ ] etiqueta 12,5 px gris en
   112 px, valor 13 px · [ ] fila 24 px · [ ] lápiz solo al pasar · [ ] pulsar edita, Enter guarda, Esc cancela ·
   [ ] aviso con «antes → después» y Deshacer · [ ] Socios presente · [ ] «＋ N vacíos» por grupo · [ ] IBAN y DNI
   tapados con «ver» que deja rastro · [ ] móvil: una columna.

### 4.6 Contratado

1. **Para qué.** Qué paga cada mes y por qué, y qué trabajos sueltos se le han facturado este año. Tarea típica:
   «quiere bajar de cuota: ¿qué tiene y desde cuándo?».
2. **Contenido.** Barra: «Contratado» · «5 cuotas · 480,00 €/mes» · chip «Cobros» · «＋ Servicio», «＋ Cobro suelto».
   - Tarjeta **Cuotas** («se cobran solas cada mes»): tabla Servicio (nombre + detalle en tenue: «3 trabajadores ×
     20,00 €») · Cómo se cobra («mensual · día 4») · Desde · Al mes (derecha) · fila Total. Pie: estado de la tarifa
     («Sin tarifa enlazada · Enlazar tarifa») y diferencia con Bitrix si la hay («Bitrix24 dice 100 €/mes; manda lo
     cobrado»).
   - Tarjeta **Trabajos sueltos de 2026** («facturados aparte»): Trabajo · Factura (nº · fecha) · Importe; notas en
     tenue («sin IVA», «empresa del grupo, facturado aquí»).
3. **Estados.** Sin cuotas: `VacioConAccion` «No tiene cuotas · ＋ Añadir servicio». Sin sueltos: una línea tenue
   «Ningún trabajo suelto en 2026». Muchos sueltos: 8 y «Ver los 23».
4. **Interacciones.** «＋ Servicio» abre el catálogo del despacho y **llama a las funciones de cobros que ya existen**
   (no se duplica lógica; es zona de la otra cuenta: coordinar antes). Confirma «Alta de Laboral · 20,00 €/mes desde
   el 4 feb. Primer cargo: 4 feb». Pulsar una cuota abre su detalle (historial de importes).
5. **Datos.** `LoQuePaga`/`useLoQuePaga` (GoCardless `conta_gc_suscripcion`, `conta_linea`), facturas sueltas de
   Cegid (A COMPROBAR la tabla: `conta_factura_*`). Tarifa: A COMPROBAR. Bitrix: campo de cuota en el crudo (F3).
6. **Líderes.** HubSpot «line items» y suscripciones en la ficha; TaxDome «recurring invoices». **Copiamos** cuotas con
   total y la diferencia contra el sistema viejo explicada.
7. **Aceptación.** [ ] dos tarjetas con cabecera h3 13,5 px · [ ] importes tabulares a la derecha · [ ] fila Total ·
   [ ] vacío con acción · [ ] ningún botón escribe en GoCardless sin la función de cobros.

### 4.7 Cobros y facturas

1. **Para qué.** Si va al día, cómo paga, qué se le va a cobrar y qué se le ha facturado. Tarea típica: «llama
   diciendo que le hemos cobrado dos veces».
2. **Contenido.** Barra: «Cobros y facturas» · resumen de estado («al día» en verde / «debe 120,00 €» en rojo) · chip
   «Cobros» · principal «Enviar enlace de pago».
   - Fila de dos tarjetas (`.dos`): **Cómo paga** (lista etiqueta/valor: forma y mandato, emisor, días de cargo,
     banco e IBAN tapado, avisos de impagado; pie con «Enviar enlace de pago · Cambiar forma») y **Próximos cargos**
     (Día · Qué · Importe; total del mes).
   - **Cobrado por mes**: barras de 8–12 meses, importe encima, mes debajo; devuelto/cancelado con rayado ámbar y
     título explicativo; pie «36 recibos · 0 devueltos».
   - **Facturas** («emitidas en Cegid · leído el 10/12»): Factura · Fecha · Conceptos · Total; 8 y «Ver las 17».
3. **Estados.** Sin GoCardless: «No paga por domiciliación · Enviar enlace de pago». Sin facturas: «Sin facturas en
   Cegid este año». Cegid sin leer >48 h: sub en ámbar «leído hace 3 días».
4. **Interacciones.** Pulsar una barra filtra Facturas a ese mes. Pulsar un recibo abre su detalle de GoCardless.
   «Enviar enlace de pago» usa lo existente y confirma «Enlace enviado a facturas@inmueblesejemplo.test · 245,00 €».
5. **Datos.** `modeloCobros.ts` (`conta_gc_cobro`, `conta_gc_mandato`, `conta_gc_devolucion`, `conta_gc_cobro_factura`);
   facturas: A COMPROBAR (`conta_factura_sumied_emitida` para Sumied; Cegid en otra tabla). **No tocar** emisión ni
   cobros (otra cuenta).
6. **Líderes.** TaxDome «Billing» con facturas y pagos en la ficha; HubSpot «payments». **Copiamos** cómo paga +
   próximos cargos juntos, que es lo que se pregunta al teléfono.
7. **Aceptación.** [ ] dos tarjetas lado a lado a ≥1180 px · [ ] barras con importe y rayado de devueltos · [ ] «Ver
   las N» · [ ] el estado de la barra de sección cuadra con la cifra Debe.

### 4.8 Laboral (F4/F4b; sale si tiene servicio laboral o trabajadores)

1. **Para qué.** La plantilla del cliente y sus movimientos: altas, bajas, vencimientos de contrato. Tarea típica:
   «el cliente pide dar de alta a una persona el lunes».
2. **Contenido.** Barra: «Laboral» · «3 en alta · 1 baja en 2026» · chip «Laboral» · «＋ Alta de trabajador», «Dar
   de baja».
   - Tarjeta **Trabajadores**: Nombre · Estado (chip verde «en alta» / neutro «baja 2026») · Desde · DNI (tapado) ·
     Contrato · Jornada · Vence · Cuota (derecha). Bajas al final en tenue.
   - Tarjeta **Próximos vencimientos** (solo si hay): contratos que vencen en 60 días con «Preparar prórroga».
3. **Estados.** Solo nombres (hoy): las columnas sin dato salen «—» tenue y un pie de una línea «DNI, contrato y
   jornada se completan al importar la plantilla de Cegid Laboral · Importar» (acción real, F4b). Sin trabajadores:
   «Sin trabajadores · ＋ Alta de trabajador».
4. **Interacciones.** Alta: cajón con nombre, DNI, alta, contrato, jornada; confirma «Alta de Luis Ejemplo el 12 ene.
   Avisado Laboral (Ana Prueba). Cuota de 20,00 € desde feb». Baja: fecha y motivo; confirma igual. Deshacer 8 s.
5. **Datos.** Hoy: `conta_linea.empleado_nombre` + suscripciones canceladas. **Falta** `conta_cliente_trabajador` (no
   está en las migraciones del repo: A COMPROBAR en la base) con DNI cifrado, contrato, jornada, convenio, alta, baja,
   vencimiento, origen (`cegid`/`sumied`).
6. **Líderes.** Ninguno de los CRM generales lo tiene; Karbon y TaxDome tampoco a este nivel. **Ventaja propia**:
   plantilla con cuota enlazada.
7. **Aceptación.** [ ] bajas en tenue al final · [ ] DNI tapado · [ ] alta confirma con persona avisada y cuota ·
   [ ] la cifra Trabajadores cuadra.

### 4.9 Obligaciones (F5/F5b; ficha fiscal)

1. **Para qué.** Qué modelos presenta, cuáles están hechos este año y qué viene. Tarea típica: «¿se presentó el 111
   del 3T?».
2. **Contenido.** Barra: «Obligaciones» · «Contabilidad general · trimestral» · chip «Fiscal» · «Abrir el 4T».
   - **Calendario fiscal 2026** (cabecera con 2025 · **2026** · 2027): rejilla 110 px + 12 meses; filas por modelo
     («303 · IVA», «111 · retenciones», «200 · sociedades», «Cuentas anuales»…); en cada mes de plazo un punto 18 px:
     ✓ verde hecho · azul con borde próximo · discontinuo plazo sin seguimiento · ámbar «!» parado. Columna del mes
     actual con fondo `accion-suave`. Leyenda al pie.
   - **Ciclo anual de la sociedad**: lista mes · punto · paso · resultado («Exitoso»).
3. **Estados.** Sin modelos: «No hay modelos apuntados · Elegir modelos» (abre el campo Modelos de Datos). Año futuro:
   todo «plazo».
4. **Interacciones.** Pulsar un punto abre el trámite de ese modelo y periodo (o «Crear trámite» si no hay). «Abrir el
   4T» crea los trámites del trimestre con responsable y plazo y confirma «Abiertos 303, 111 y 115 del 4T para Ana
   Prueba · vencen el 30 ene».
5. **Datos.** Modelos: campo de Datos (sector) o Bitrix. Estado: trámites `conta_crm_registro` por embudo/paso.
   **Falta** `conta_crm_cliente_modelo (party_id, modelo, periodicidad, desde, hasta, origen)` y un calendario de
   plazos AEAT por año (tabla global sin `account_id`, como `vat_rate`; A COMPROBAR que no existe ya en `impuestos/`).
6. **Líderes.** Karbon y TaxDome: trabajo recurrente por cliente con plazos. **Copiamos** el trabajo recurrente que se
   abre solo (F5b, apagado de serie por despacho) y le ganamos con el calendario de un vistazo.
7. **Aceptación.** [ ] rejilla de 12 meses legible a 1180 px · [ ] mes actual marcado · [ ] leyenda · [ ] en móvil,
   lista por mes en vez de rejilla.

### 4.10 Trámites

1. **Para qué.** El trabajo abierto y cerrado del cliente por embudo: cierre, 347, cuentas anuales, renta. Tarea:
   «¿en qué paso está su impuesto de sociedades?».
2. **Contenido.** Barra: «Trámites» · «2 abiertos · 6 hechos en 2026» · chip «Embudos» · «＋ Trámite». Una tarjeta con
   filtros píldora «Abiertos 2 · Hechos 6 · Todos». Cada trámite: nombre en 500 · chip del embudo · fecha a la
   derecha; barra `Progreso`; línea «Paso 2 de 8 · Preparar modelo · parado desde ene 2025» (ámbar si parado) y
   responsable con cara. Abiertos primero, luego por fecha.
3. **Estados.** Ninguno: «Sin trámites · ＋ Trámite». Más de 10 hechos: 5 y «Ver los 14».
4. **Interacciones.** Pulsar abre el trámite en su embudo (panel lateral, sin salir de la ficha). Mover de paso desde
   el panel; confirma «Movido a Presentado. Avisado el cliente: no» (o «sí, por correo»). Los copiados de Bitrix: solo
   lectura, con chip de origen.
5. **Datos.** `conta_crm_registro` + `conta_crm_embudo` + `conta_crm_paso` (`dias_max` para «parado», `cierre`).
   Origen: `externo_crm`. Responsable: A COMPROBAR la columna en `conta_crm_registro`.
6. **Líderes.** Pipedrive: tratos con barra de etapas; Karbon: work items con estado. **Copiamos** la barra de pasos
   y «parado desde» con el umbral del paso.
7. **Aceptación.** [ ] barra de pasos por trámite · [ ] parados en ámbar con fecha · [ ] filtros con números · [ ] abre
   en panel.

### 4.11 Personas y empresas

1. **Para qué.** Socios, administradores, empresas del grupo y contactos. Tarea: «el administrador también es cliente
   de renta: ¿qué le debemos cobrar?».
2. **Contenido.** Barra: «Personas y empresas» · «socios, administradores, grupo y contactos» · «＋ Relacionar». Una
   tarjeta con filas `rel`: cara 28 px cuadrada · nombre en 500 · relación y % («Administradora y socia · 100 % · alta
   en RETA») · línea de contexto («También cliente: 2 rentas hechas · 120,00 € sin cobrar»). Propuestas (de Bitrix o
   del motor) con chip «propuesta de Bitrix24» y botones «Confirmar» / «Descartar». Al final, fila «@ 3 correos» con
   para qué sirve cada uno.
3. **Estados.** Ninguna: «Sin personas relacionadas · ＋ Relacionar». Propuestas: arriba, con fondo `accion-suave`.
4. **Interacciones.** Pulsar abre su ficha. Confirmar/Descartar confirma con contenido y se puede deshacer. Relacionar:
   buscador de fichas + relación + %.
5. **Datos.** `conta_crm_relacion` (relación, porcentaje, estado propuesta/confirmada/descartada, origen) y
   `PanelRelaciones` de hoy. Contexto «también cliente»: estado y deuda de la otra ficha (`conta_crm_cliente_estado`,
   cobros). Correos: Bitrix + fiscal.
6. **Líderes.** HubSpot «associations» con etiquetas; Attio relaciones bidireccionales. **Copiamos** la relación con
   etiqueta y el contexto de la otra ficha en la misma fila.
7. **Aceptación.** [ ] propuestas con Confirmar/Descartar · [ ] contexto de la otra ficha · [ ] en la UI la columna
   se llama «Relación».

### 4.12 Renta (F8; módulo Renta registra la sección)

1. **Para qué.** En una empresa: la renta de sus socios y administradores. En una persona: la suya. Tarea: «¿le
   hacemos la renta 2026 y está cobrada la de 2025?».
2. **Contenido.** Barra: «Renta» · «de sus socios y administradores» · chip «Renta» · principal «Hacer la renta 2026»,
   «Pedir datos fiscales», «Cobrar 120,00 €» (solo si hay pendiente). Tabla Quién · Ejercicio · Estado (chip) ·
   Honorarios (+ «enlace enviado, sin cobrar» en ámbar).
3. **Estados.** Sin rentas: «Sin rentas hechas por el despacho · Hacer la renta 2026». Sin permiso de Renta: la tabla
   sin resultado ni casillas, solo estado.
4. **Interacciones.** «Hacer la renta» abre el módulo con los datos ya puestos. «Pedir datos fiscales» envía el enlace
   sin contraseña y confirma «Pedido a ana.prueba@correo.test · recordatorio en 3 días».
5. **Datos.** Módulo `src/modules/conta/renta/` (A COMPROBAR sus tablas/RPC; en la ficha solo se lee por una RPC del
   módulo).
6. **Líderes.** TaxDome «organizers» y peticiones al cliente. **Copiamos** la petición con recordatorio.
7. **Aceptación.** [ ] una fila por persona y ejercicio · [ ] honorarios sin cobrar en ámbar · [ ] botones solo si
   aplican.

### 4.13 Certificados y notificaciones (F8; módulo Despacho/Certificados)

1. **Para qué.** Si el despacho puede actuar por el cliente y si se vigilan sus buzones. Tarea: «¿por qué no nos
   llegan sus notificaciones?».
2. **Contenido.** Barra: «Certificados y notificaciones» · resumen («1 caducado» en rojo) · chip «Despacho» ·
   «Pedir renovación» (principal si caducado), «Subir certificado». Tabla Qué · Estado (chip) · Dato: Certificado de
   la sociedad · Vigilancia (AEAT y DEHú) · Apoderamiento al despacho · Notificaciones recibidas (últimas 5, con
   plazo).
3. **Estados.** Sin datos: cada fila «sin dato» con su acción. Certificado a <30 días: ámbar.
4. **Interacciones.** «Pedir renovación» crea tarea para el responsable y confirma con nombre y fecha. Subir `.pfx`:
   se guarda cifrado; confirma «Certificado guardado · caduca el 3 mar 2028».
5. **Datos.** RPC `conta_cyn_ficha(p_cuenta, p_party)` del módulo `certificados/` (existe en el cliente; A COMPROBAR en
   `pg_proc`). Bitrix: fecha de caducidad en el crudo.
6. **Líderes.** Ninguno de los generales; propio de España. **Ventaja propia.**
7. **Aceptación.** [ ] caducado en rojo arriba · [ ] acción por fila · [ ] coherente con el aviso de §4.3.

### 4.14 Documentos

1. **Para qué.** Lo que el despacho debe tener del cliente y si lo tiene. Tarea: «¿tenemos la hoja de encargo
   firmada?».
2. **Contenido.** Barra: «Documentos» · «3 de 6 requeridos» · «＋ Subir», «Pedir al cliente».
   - Tarjeta **Requeridos** (lista que define el despacho por tipo de cliente): Documento · Estado (chip: «tiene» verde,
     «falta» ámbar, «caducado» rojo, «sin archivo» neutro) · Fecha/origen.
   - Tarjeta **Archivos**: Nombre · Tipo · Subido por · Fecha · tamaño; arrastrar y soltar sobre la tarjeta.
3. **Estados.** Ninguno: requeridos todos en «falta» (nunca una tarjeta vacía sola) y «Pedir al cliente». Subiendo:
   barra de progreso en la fila.
4. **Interacciones.** «Pedir al cliente» elige los que faltan y envía enlace sin contraseña con recordatorio; confirma
   «Pedidos 3 documentos a facturas@… · recordatorio el lunes». Subir a un requerido lo marca «tiene».
5. **Datos.** `conta_crm_archivo` existe pero su `objeto` solo admite `tarea`, `conversacion`, `registro`: **falta**
   `cliente` (o colgar del registro de la ficha; A COMPROBAR qué casa mejor con la identidad party↔ficha). **Falta**
   `conta_crm_documento_requerido (account_id, tipo_cliente, nombre, caduca)` configurable por despacho y su estado
   por cliente.
6. **Líderes.** TaxDome: carpetas por plantilla, peticiones al cliente y portal. Karbon: requests. **Copiamos** la
   lista de requeridos con petición y recordatorio.
7. **Aceptación.** [ ] requeridos siempre visibles · [ ] petición confirma con lo pedido y a quién · [ ] arrastrar y
   soltar.

### 4.15 Actividad

1. **Para qué.** Todo lo que ha pasado con el cliente, en orden, y escribir. Tarea: «¿qué hablamos la última vez?».
2. **Contenido.** Barra: «Actividad» · «14 momentos» · «＋ Nota».
   - Cuadro de escribir: pestañas Nota · Llamada · WhatsApp · Correo · Tarea; área de 64 px; pie «Adjuntar» y botón
     principal según pestaña («Guardar nota», «Enviar WhatsApp»).
   - Filtros píldora con número: Todo 14 · Conversaciones · Notas · Cobros · Facturas · Trámites · Cambios de datos.
   - Fijadas arriba (fondo ámbar suave, «📌 Fijada»).
   - Por mes («DICIEMBRE 2026», 12 px mayúsculas tenue); cada momento: icono 24 px de color por tipo (con nombre en
     el título) · texto · línea de origen y autor en tenue · hora/fecha a la derecha.
3. **Estados.** Cargando: 5 momentos esqueleto. Vacío: «Aún no hay actividad · Escribe la primera nota» con foco en el
   cuadro. Muchos: 30 y carga al bajar. Sin historia de Bitrix aún: **no se pinta el texto de «lo que falta»** (regla
   4 de §1); cuando F7 llegue, sale sola.
4. **Interacciones.** `N` enfoca la nota. Fijar/desfijar desde «⋯». Editar/borrar nota propia con deshacer. Pulsar un
   momento de cobro/trámite/dato abre su sitio.
5. **Datos.** `conta_crm_cliente_nota` (nota/llamada/sistema, fijada), conversaciones `conta_crm_canal_*`, cobros GC,
   trámites `conta_crm_registro`, cambios `conta_cliente_dato_cambio`, actividad del motor `conta_crm_actividad`,
   Bitrix (F7). Una RPC que una todo por fecha con paginación (A COMPROBAR si `SeccionActividad` ya lo hace en el
   cliente; si sí, pasarlo a RPC cuando pase de 200 momentos).
6. **Líderes.** Pipedrive y HubSpot: línea de tiempo con filtros y notas fijadas; Attio: actividad por tipo. **Copiamos**
   filtros con número, fijadas y escribir arriba.
7. **Aceptación.** [ ] filtros con números · [ ] agrupado por mes · [ ] iconos de color por tipo · [ ] fijadas arriba ·
   [ ] ningún texto de «lo que falta».

### 4.16 Columna derecha (320 px, pegajosa, se desplaza aparte)

**Resumen (IA, F10).**
1. Para qué: leer el cliente en 10 segundos. 2. Caja con borde `accion-borde` y degradado `accion-suave`→fondo:
«✦ Resumen» (13 px acción), 3–4 frases 13,5 px, pie 11,5 px «Hecho con los datos de la ficha · hace 2 h · Corregir»
y campo «Pregunta sobre este cliente». 3. Hasta que exista F10, **no se pinta** (§1.4). Generando: esqueleto de 3
líneas. 4. «Corregir» guarda la versión de la persona, que manda. 5. Datos: `ContextoFicha` resumido + Haiku (como el
resumen del chat, #1185); guardar en tabla nueva `conta_crm_ficha_resumen` (A COMPROBAR). 6. HubSpot «record summary»
de Breeze; Attio «AI attributes». Copiamos el resumen con fuente y corrección. 7. [ ] nunca inventa cifras: cada cifra
del resumen sale de una cifra de la ficha.

**Siguiente paso.**
1. Para qué: qué toca hacer con este cliente. 2. «Siguiente paso» · «＋ Tarea»; tareas abiertas (casilla, título,
vence en tenue, rojo si vencida, responsable); debajo, «Sugeridas por lo que pasa en la ficha» con hasta 3 sugerencias
en recuadro discontinuo de acción y botón «Crear» (salen de los avisos y del calendario). 3. Sin tareas: «Sin tareas
abiertas» + sugeridas; sin sugeridas: «＋ Tarea» solo. 4. Marcar hecha con deshacer; «Crear» confirma «Tarea creada
para Ana Prueba · vence el 20 ene». 5. `conta_crm_tarea`; sugeridas = avisos y plazos (sin tabla). 6. Pipedrive «next
activity» siempre visible; HubSpot «upcoming». 7. [ ] siempre hay una acción visible.

**Quién lo lleva.**
1. Para qué: a quién paso al cliente. 2. «Quién lo lleva» · «Cambiar»; filas cara 20 px · nombre · área. 3. Sin
responsables: «＋ Asignar». 4. Cambiar confirma «Laboral pasa de Ana Prueba a Luis Ejemplo. Avisados los dos».
5. **Falta** `conta_crm_cliente_responsable (party_id, area, persona_id, origen)` (F3; lo cambiado en Sumied manda
sobre Bitrix). 6. Karbon «client team». 7. [ ] 4 áreas, sin frases de futuro.

**En Bitrix24 (solo lectura).**
1. Para qué: saber qué hay allí mientras convivan. 2. «En Bitrix24» + chip turquesa «solo lectura» + «Abrir»;
«Empresa 412 · 6 trámites · 1 negociación», «Último cambio allí: 3 sep», nota «Sumied lo lee cada 10 minutos y nunca
escribe en él». 3. Sin ficha allí: una línea. 5. `conta_crm_fuente`, `conta_crm_bitrix_copia`. 7. [ ] fecha del último
cambio.

### 4.17 Personalizar la ficha (F9)

Cajón derecho de 440 px: seis cifras (arrastrar para ordenar, la 7.ª opcional), grupos de Datos y secciones del índice
(con su módulo; «Datos» y «Actividad» fijas). Por despacho y tipo de cliente; cada persona solo pliega. Una sección
oculta no borra nada. Datos: `conta_crm_cliente_seccion_defecto` + `conta_crm_ajuste` (A COMPROBAR).

---

## 5. Lista de comprobación general (captura frente a maqueta, a 1440 px, claro y oscuro)

- [ ] Ritmo vertical: cabecera, banda, cifras y avisos caben en el primer pantallazo de 900 px de alto.
- [ ] Ninguna sección sin barra de sección con resumen.
- [ ] Ningún «—» grande; ningún texto que prometa «llegará».
- [ ] Ningún icono sin nombre.
- [ ] Toda acción probada confirma con contenido en el aviso flotante.
- [ ] Datos apilado; campos en 2 columnas dentro.
- [ ] Índice pegajoso con números y «Ver como».
- [ ] Columna derecha de 320 px pegajosa.
- [ ] Oscuro sin superficies blancas; compacto sin perder columnas.
- [ ] Móvil (390 px): barra inferior, una columna, tablas en filas-tarjeta, nada se sale horizontalmente.
- [ ] Capturas con datos inventados (T11), comparadas lado a lado con la maqueta en el PR.

---

## 6. Orden de construcción (un PR pequeño por paso; «Sonnet» construye, «Opus» diseña o revisa)

Ordenado por lo que más sube la sensación de producto terminado por línea de código. Tamaño = líneas cambiadas
aproximadas (código + pruebas).

| PR | Qué | F del plan | Tamaño | Modelo | Depende de |
|---|---|---|---|---|---|
| **FD1** | Piel común: `MarcoSeccion`, `Tarjeta`, `TablaFicha`, `VacioConAccion`, `Esqueleto`, `AvisoFlotante` con Deshacer, tokens `--fc-*`, escala tipográfica de §2.2, densidad §2.4. Aplicado a las 6 secciones de hoy **sin datos nuevos**. | — | 400 | Sonnet | nada |
| **FD2** | Datos a la maqueta: grupos apilados, campos 2 columnas, editar pulsando, lápiz al pasar, «＋ N vacíos» por grupo, delicados, historial del campo. | F2 | 300 | Sonnet | FD1 (#1207 ya fusionado). Absorbe la rama `crm/ficha-secciones-vacias` (las siete secciones siempre), que no lleva PR propio |
| **FD3** | Cabecera (forma jurídica en español, chips de servicios, línea completa, responsable de Bitrix como píldora), banda con comprobaciones y «Por qué», cifras sin «—» y registro condicional. | — | 350 | Sonnet | FD1 |
| **FD4** | Índice pegajoso con números, sigue la lectura, «Ver como» recordado, atajos de §3, `?s=`. | F9 (parte) | 220 | Sonnet | FD1 |
| **FD5** | Contratado + Cobros y facturas completos, **solo lectura**: ningún botón que cobre o envíe enlaces de pago hasta que la cuenta A cierre el riesgo «cobro suelto desde la ficha». | — | 400 | Sonnet; **revisión Opus** (cobros) | FD1; coordinar con la otra cuenta |
| **FD6** | Columna derecha: Siguiente paso con sugeridas, Quién lo lleva, Bitrix con fechas. | F3 (parte) | 250 | Sonnet | FD3 |
| **FD7** | Actividad: filtros con número, por mes, fijadas, tipos al escribir. | — | 300 | Sonnet | FD1 |
| **FD8** | Personas y empresas en filas `rel` con propuestas y contexto. | — | 250 | Sonnet | FD1 |
| **FD9** | Avisos: tabla de descartes, 7 avisos de serie, «Ver N más». | F6 | 400 + migración | **Opus diseña la regla de huella**, Sonnet construye; revisión Opus | FD3 |
| **FD10** | Responsables por área (`conta_crm_cliente_responsable`) + mapa de campos de Bitrix. | F3 | 450 + migración | Opus (migración) + Sonnet | FD6 |
| **FD11** | Trámites con barra de pasos y panel lateral. | F5 (parte) | 300 | Sonnet | FD1 |
| **FD12a/b** | Obligaciones: modelo de datos y calendario de plazos (a), rejilla y ciclo (b). | F5/F5b | 250 + 350 | Opus (a), Sonnet (b) | FD11 |
| **FD13** | Laboral con plantilla (`conta_cliente_trabajador`) + importar Cegid. | F4/F4b | 450 | Sonnet; Opus si hay migración con riesgo | fichero de ejemplo de Julio |
| **FD14** | Documentos con requeridos y petición al cliente. | — | 450 + migración | Opus (datos) + Sonnet | FD1 |
| **FD15** | Renta y Certificados como secciones de sus módulos. | F8 | 300 | Sonnet | RPC de cada módulo |
| **FD16** | Personalizar la ficha (cajón) por despacho y tipo. | F9 | 350 | Sonnet | FD4 |
| **FD17** | Resumen IA. | F10 | 300 | Opus (prompt y guardas) + Sonnet | todo lo anterior |

**Después de FD1–FD4** (unas 1.300 líneas, 4 PR) la ficha ya debería parecer la maqueta en todo lo que hoy existe.
**Ojo con la expectativa:** la maqueta enseña 11 secciones; hasta F4, F5 y F8 la ficha real tendrá 6, porque una sección
sin su módulo no se pinta (decisión 4). Las tablas `conta_crm_cliente_responsable` y `conta_cliente_trabajador` **no
existen** (ni en migraciones ni en `src`, comprobado el 16/12): las crean FD10 y FD13.
Cada PR: captura de ordenador y móvil, claro y oscuro, con la lista de §4.x pegada y marcada.

---

## 7. Riesgos

1. **F2 (#1207) ya está fusionado** (16/12). FD1 no toca la lógica de Datos, solo su marco; FD2 la cambia. Merge, nunca rebase.
2. **Zona de la otra cuenta** (party, cobros GoCardless, facturación): las secciones de cobro solo leen y llaman a
   funciones que ya existen. Cualquier escritura nueva se coordina antes y lleva revisión Opus.
3. **Avisos falsos** (p. ej. retención distinta por un dato mal leído de Cegid) gastan la confianza en toda la ficha.
   Cada aviso nace con su prueba contra la población real (regla 31) y con descarte trazado.
4. **Rendimiento**: 11 secciones con su consulta cada una. Lazy por sección, React Query con `staleTime`, y ninguna
   consulta en cascada; objetivo: primer pintado < 1 s con 50.000 fichas (RLS con `current_user_account_ids`).
5. **Promesas en pantalla**: la tentación de pintar secciones de módulos que no existen. Regla: no se registran hasta
   tener la acción.
6. **Nombres entre comillas** (`.rpc('conta_cyn_ficha')`, tablas nuevas): `tsc` no los ve; se comprueban contra
   `pg_proc`/`pg_class` y se pegan (regla 40).
7. **Datos personales en capturas**: la cuenta de la gestoría es real. Capturas solo con datos inventados de staging;
   revisión a mano de nombres antes de subir (T11).
8. **«Nada a medida de QBO»**: los campos de serie de Fiscal/Laboral y los documentos requeridos van a la plantilla del
   sector «asesoría», configurables por despacho, nunca escritos para una gestoría.
9. **Bitrix solo lectura**: un campo que en Bitrix se edita no puede parecer editable aquí; el chip de origen y el
   cursor lo dicen. Ningún botón escribe en Bitrix.
