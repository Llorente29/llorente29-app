# Renta · Primera pantalla (lista de declaraciones y ficha de solo lectura). Diseño para construir

Diseño de Opus del 16/12/2026, para que lo construyan sesiones de Sonnet. **Sin código todavía.**
Zona: `src/modules/conta/renta/pantalla/` (nueva), `src/modules/conta/renta/menu.ts` (nuevo), rutas en
`src/modules/conta/module.tsx`, entrada de menú en `src/modules/conta/esqueleto/productos.ts` y
`src/modules/conta/nucleo/mapa.ts`. Ramas de construcción: `renta/pantalla-1-ejemplos`, `renta/pantalla-2-lista`,
`renta/pantalla-3-ficha` (§7).

> **A COMPROBAR** = algo que no se pudo verificar contra la base de producción desde la sesión de diseño (solo contra
> las migraciones del repo). Quien construya lanza la consulta indicada **antes** de escribir el código y pega el
> resultado en el PR (regla 5). Si la base dice otra cosa, manda la base y se corrige este documento en el mismo PR.

---

## 0. Las decisiones, arriba

1. **Lo primero que ve el gestor es la lista «Declaraciones de la renta 2026»**: para qué sirve es decidir **cuál
   toca mover ahora**. No es una pantalla de inicio ni un panel de cifras: es la mesa de la campaña.
2. **Todo es de solo lectura.** Ningún botón escribe, calcula y guarda, cobra ni avisa. El motor puede **calcular en
   el navegador**, pero solo para los ejemplos inventados, y eso no se guarda nunca.
3. **Se ve avance desde el primer PR aunque la base esté vacía**: una pestaña **«Ejemplos inventados»** con 6
   declaraciones inventadas que el motor calcula al momento. Así Julio ve el motor funcionando en pantalla antes de
   que exista nada que cree declaraciones de verdad.
4. **Interruptor por persona, igual que el CRM** (`?renta=encendido` / `?renta=apagado`, guardado en el perfil
   `user_metadata.sumied_renta`). Las rutas quedan montadas siempre (las protege la RLS); el interruptor solo decide
   si sale en el menú.
5. **No hace falta tocar `App.tsx` ni `AppContext.tsx`.** Las rutas de contabilidad viven en
   `src/modules/conta/module.tsx` (allí están las del CRM, líneas 340–355) y el menú en `esqueleto/productos.ts` y
   `nucleo/mapa.ts`, que leen la condición en `esqueleto/useEsqueleto.ts`.
6. **Los datos reales se leen por dos funciones de solo lectura del módulo** (`conta_renta_lista`,
   `conta_renta_ficha`). La sección Renta de la ficha del cliente (§4.12) usará **la misma** `conta_renta_lista`
   filtrada por cliente: un solo sitio que lee las declaraciones.
7. **Un solo estado fiscal**: `conta_renta_declaracion.estado`. El embudo de Renta del CRM (futuro) llevará la
   **etapa de trabajo**; nunca un tercer estado (§4).

---

## 1. Qué ve primero el gestor y para qué

**Persona:** gestor de la campaña de renta (en QBO, 300–500 declaraciones en abril–junio).
**Tarea concreta de campaña:** «De las rentas de este año, ¿cuáles están paradas, cuáles puedo calcular ya, cuáles
tengo que revisar y cuáles están presentadas?». La respuesta es una lista ordenada por **lo que pide trabajo**, con el
resultado (a devolver / a ingresar) a la vista para hablar con el cliente sin abrir nada.

Lo que **no** es esta pantalla (va después, en otros PR): crear declaraciones, meter datos, calcular y guardar,
pedir datos al cliente, cobrar, presentar, el embudo por etapas.

Entrada: menú **«Renta»** (solo si está encendido) → `/conta/renta` (lista). Una fila → `/conta/renta/:declaracion`
(ficha). Pestaña «Ejemplos inventados» → `/conta/renta/ejemplos` y `/conta/renta/ejemplos/:ejemplo`.

---

## 2. Lista de declaraciones y ficha de solo lectura

### 2.1 Cabecera de la lista

- Título «Renta» · subtítulo «Declaraciones del ejercicio 2026 · campaña de abril de 2027».
- **Selector de ejercicio** (chips): el de la campaña en curso primero y marcado; después, los ejercicios que tengan
  alguna declaración en esta cuenta, con su número entre paréntesis («2025 (3)»).
  Ejercicio de campaña = `año de hoy` si el mes es ≥ julio; si no, `año de hoy − 1` (hoy, 16/12/2026 → **2026**).
  Función pura `ejercicioDeCampana(hoy)` con su prueba.
- **Pestañas:** «Declaraciones» · «Ejemplos inventados».
- **Seis cifras** (pieza `Total` de la piel del CRM), cada una aplica su filtro al pulsarla:
  Total · Faltan datos · Por calcular · Por revisar · Presentadas · Resultado neto («a devolver 12.340,00 € ·
  a ingresar 3.210,00 €», dos líneas).

### 2.2 Columnas (escritorio, ≥ 1180 px)

| # | Columna | Qué enseña | De dónde |
|---|---|---|---|
| 1 | **Quién** | Nombre del declarante; en conjunta, «Ana Prueba y Luis Ejemplo». Pulsar abre la ficha. | `conta_renta_persona` (`papel = 'declarante'`, luego `'conyuge'`, por `orden`) |
| 2 | **Modalidad** | «Individual» / «Conjunta» | `conta_renta_declaracion.modalidad` |
| 3 | **Estado** | Chip (§2.3) | `.estado` |
| 4 | **Datos** | «14 datos · 9 de datos fiscales» o «Sin datos» (ámbar) | `conta_renta_dato` (cuenta y origen mayoritario) |
| 5 | **Resultado** | «A devolver 412,37 €» (verde) · «A ingresar 1.208,00 €» · «Sin calcular» (gris). Cifras tabulares, a la derecha. | último `conta_renta_calculo` (casilla del resultado, A COMPROBAR §3.3) |
| 6 | **Cálculo** | «12/04, 10:31» + chip ámbar «Desfasado» si hay datos cambiados después | `max(calculo.calculado_at)` frente a `max(dato.cambiado_at)` |
| 7 | **Cliente** | Enlace «Abrir cliente» a la ficha del CRM si hay `crm_registro_id`; si no, «Sin ficha» gris | `.crm_registro_id` |
| 8 | **Cambiado** | Fecha relativa («hace 3 días») | `.cambiado_at` |

Sin columna «Ejercicio» (lo fija el selector). Sin columnas de honorarios ni de cobro: eso es de la facturación y de
la ficha del cliente (§4).

**Nombre que falta (regla 30).** Si no hay persona declarante con nombre, la celda dice «Sin declarante» en ámbar y
nada más: **ningún** literal de reserva que parezca un nombre. Tampoco se toma el nombre de la ficha del CRM a
escondidas: si se quiere ese respaldo, se decide aquí (§8, decisión D4).

### 2.3 Estados (los seis del `check` de la tabla, con su etiqueta visible)

| `estado` | Etiqueta | Tono | Orden |
|---|---|---|---|
| `borrador` | Faltan datos | ámbar | 1 |
| `datos_completos` | Por calcular | cielo | 2 |
| `calculada` | Por revisar | violeta | 3 |
| `revisada` | Revisada | azul | 4 |
| `presentada` | Presentada | verde | 5 |
| `rectificada` | Rectificada | gris | 6 |

Además, dos **marcas derivadas** (no son estados; no se guardan): «Desfasado» (ámbar: algún dato cambió después del
último cálculo) y «Sin calcular» (gris: `calculada` o posterior sin ningún cálculo, que sería una incoherencia; se
enseña para que se vea, no se corrige).

### 2.4 Filtros, búsqueda y orden

- **Filtros** (chips con su número, de la persona, nunca por defecto): estado (los seis), «Desfasado», «Sin
  declarante», modalidad. Por defecto: **todas**. Un filtro activo se ve en la barra con «Quitar».
- **Búsqueda** por nombre (sin tildes ni mayúsculas).
- **Orden por defecto: lo que pide trabajo.** Primero por el orden del estado (§2.3), y dentro de cada estado, **lo
  más parado primero** (`cambiado_at` ascendente). Las «Desfasado» suben al principio de su estado.
  Ordenable además por Quién, Resultado y Cambiado. Un umbral ordena, no esconde (regla 7): **nunca** se ocultan
  filas por importe, antigüedad ni estado sin que la persona lo pida.
- El filtro, la búsqueda y el orden van en la dirección (`?estado=borrador&q=ana&orden=resultado`) para poder pasar
  un enlace.

### 2.5 Vacíos (cada uno con su acción; nada que prometa futuro)

| Caso | Texto | Acción |
|---|---|---|
| Ninguna declaración en el ejercicio, y ninguna en otros | «Aún no hay declaraciones de la renta 2026 en este despacho.» | «Ver los ejemplos inventados» (pestaña). |
| Ninguna en el ejercicio, pero sí en otros | «Ninguna declaración de 2026. Hay 3 de 2025.» | «Ver 2025». |
| El filtro no deja ninguna | «Ninguna declaración «Por revisar» en 2026.» | «Quitar el filtro». |
| La búsqueda no encuentra | «Nadie se llama «ana p» en las declaraciones de 2026.» | «Borrar la búsqueda». |

No se escribe «llegará», «próximamente» ni «cuando exista la sección…» (decisión 4 de la ficha de gestoría).

### 2.6 Pestaña «Ejemplos inventados» (PR 1; se queda para siempre como demostración y prueba)

- **Banda fija arriba, en ámbar:** «Ejemplos inventados para ver el motor. No son clientes ni se guardan.»
- Seis declaraciones del ejercicio **2025** (el único con parámetros, `parametros2025.ts`), cada una con chip
  «Ejemplo» y nombres que **se ven inventados** (T11), sin documento de identidad:

| Ejemplo | Quién | Qué enseña del motor |
|---|---|---|
| E1 | Ana Prueba Uno | Asalariada en Madrid, a devolver. Trabajo + escala + mínimos. |
| E2 | Bruno Ejemplo Dos | Autónomo en directa simplificada, a ingresar. Difícil justificación 5 %. |
| E3 | Carla Prueba y Dani Prueba | Matrimonio: conjunta frente a individual, con la propuesta (#1193). |
| E4 | Elena Ejemplo Cuatro | Alquiler con reducción + imputación de un segundo inmueble. |
| E5 | Fran Prueba Cinco | Ganancia por venta de un fondo y de acciones (base del ahorro). |
| E6 | Gema Ejemplo Seis | Dos descendientes, guardería y maternidad (Madrid). |

- Las entradas viven en **un solo fichero** `src/modules/conta/renta/pantalla/ejemplos.ts` (casillas de entrada y
  `Datos`), y la pantalla llama a `calcular()` / `compararTributacion()` con `PARAMETROS_2025`. Una prueba unitaria
  fija el resultado de cada ejemplo **al céntimo** (si el motor cambia, la prueba lo dice).
- Si un ejemplo pide algo que el motor aún no calcula, el ejemplo **no se pone** (decisión 4 de la ficha: no se
  enseña lo que no existe).

### 2.7 Ficha de declaración (solo lectura)

Mismo componente para una declaración real (`/conta/renta/:declaracion`) y para un ejemplo
(`/conta/renta/ejemplos/:ejemplo`): recibe un modelo puro `VistaDeclaracion` que se arma o desde la función
`conta_renta_ficha` o desde el ejemplo calculado en el navegador. Una columna de lectura (como la ficha del cliente,
decisión 1), sin columna derecha en la v1.

**Cabecera.** «Renta 2025 · Ana Prueba Uno» · chips Modalidad, Estado (y «Ejemplo» si lo es) · a la derecha el
resultado en grande («A devolver 412,37 €») o «Sin calcular». Botón «Volver a la lista» (conserva filtros). Enlace
«Abrir cliente» si hay ficha del CRM.

**Banda del cálculo.** «Calculada el 12/04/2027 a las 10:31 · motor `version_motor` · parámetros 2025 (huella
`abc123`)». En ámbar, si toca: «3 datos cambiaron después de este cálculo» o «Calculada con el motor 1a; el de hoy
es 1d». En un ejemplo: «Calculada ahora en tu navegador; no se guarda».

**Secciones** (índice arriba, en este orden):

1. **Resumen** — seis cifras: Base liquidable general · Base liquidable del ahorro · Cuota íntegra · Cuota líquida ·
   Retenciones y pagos a cuenta · Resultado. (Casillas exactas: A COMPROBAR §3.3.)
2. **Tributación** (solo si hay cálculo conjunto e individuales) — tabla Conjunta frente a Individual (cada miembro
   y suma), con la propuesta del motor marcada «Más favorable» y la diferencia en euros.
3. **Personas** — tabla Quién es (Declarante, Cónyuge, Descendiente, Ascendiente) · Nombre · Edad a 31/12 ·
   Discapacidad. Etiqueta visible **«Quién es»**, nunca la palabra prohibida de la prueba de textos.
4. **Datos de partida** — `conta_renta_dato` agrupados por `fuente` (Trabajo, Actividad, Capital mobiliario,
   Inmueble, Imputación, Ganancia, Reducción, Mínimo, Deducción, Pago a cuenta, Otro): Casilla · Qué es · Importe ·
   chip de origen (Datos fiscales / Sumied / Documento / A mano / Renta WEB) · Cambiado. Pulsar una fila abre su
   historial (`conta_renta_dato_cambio`) en un panel, solo lectura.
5. **Casillas calculadas** — la tabla grande: Casilla · Descripción · Importe · «Cómo» (la línea de la traza,
   desplegable). Agrupadas por bloque del modelo 100 (rangos: A COMPROBAR §3.3). **Se enseñan todas**, también las
   que valen cero, en gris (regla 7). Búsqueda por número («0435») o texto («mínimo»). Casilla sin descripción en el
   diccionario: «0435 · sin descripción en el diccionario 2025» en ámbar (ni se inventa ni se oculta).
6. **Cálculos anteriores** — lista de `conta_renta_calculo` (inmutable), del más nuevo al más viejo: fecha, quién,
   motor, modalidad, resultado. Pulsar uno enseña sus casillas en la sección 5 con una banda «Viendo el cálculo del
   02/04; el último es del 12/04 · Ver el último».

Sin botones de acción (calcular, presentar, pedir datos…): no existen todavía y no se pintan.

---

## 3. De dónde salen los datos

### 3.1 Tablas (verificado contra `supabase/migrations/20261210T2150_r02_renta_tablas.sql`, la única migración que crea o cambia `conta_renta_*`)

| Tabla | Lo que usa la pantalla | RLS |
|---|---|---|
| `conta_renta_declaracion` | id, account_id, ejercicio, crm_registro_id, titular_party_id, modalidad, estado, resultado_cents, presentada_at, cambiado_at | por cuenta (`current_user_account_ids()`) |
| `conta_renta_persona` | declaracion_id, papel, nombre, fecha_nacimiento, discapacidad, orden | por cuenta |
| `conta_renta_dato` | declaracion_id, persona_id, fuente, casilla, importe_cents, origen, cambiado_at | por cuenta |
| `conta_renta_dato_cambio` | historial de un dato (antes/después, quién, cuándo) | solo lectura, por cuenta |
| `conta_renta_calculo` | declaracion_id, modalidad, persona_id, version_motor, huella_parametros, casillas, traza, calculado_por, calculado_at | por cuenta; **inmutable** (disparador) |
| `conta_renta_casilla` | ejercicio, casilla, descripcion | global, lectura para todos |
| `conta_renta_parametro` | (no la usa la v1) | global |
| `conta_renta_inmueble`, `_valor_operacion`, `_arrastre` | (no las usa la v1: van por `titular_party_id`, no por declaración) | por cuenta |
| `conta_renta_caso_prueba` | (no la usa la v1; ver §8, D5) | por cuenta |

Regla 9: las dos funciones filtran **siempre** por `account_id` antes que nada; la pantalla pasa la cuenta activa.

### 3.2 Las dos funciones nuevas (PR 2; solo `select`, `security invoker`, `stable`; «añadir» en `analizar.mjs`)

- `conta_renta_lista(p_cuenta uuid, p_ejercicio int, p_crm_registro uuid default null) returns table (...)` — una
  fila por declaración con: id, ejercicio, modalidad, estado, nombres (declarante y cónyuge), datos (cuenta y
  origen mayoritario), último cálculo (fecha y resultado en céntimos), desfasado (bool), crm_registro_id,
  cambiado_at. Con `p_crm_registro` la usa la sección Renta de la ficha del cliente (§4). Más
  `conta_renta_ejercicios(p_cuenta)` (ejercicio, número) para el selector, o como segunda salida: lo decide el PR 2.
- `conta_renta_ficha(p_cuenta uuid, p_declaracion uuid) returns jsonb` — la declaración, sus personas, sus datos, el
  último cálculo entero (casillas y traza) y la lista de cálculos anteriores (sin casillas). Las casillas de un
  cálculo anterior se piden aparte al pulsarlo.

Ambas con `plan_cache_mode = force_custom_plan` y RLS en sus tablas (no `security definer`). Nombre de función
nuevo, no sobrecarga (regla 2 no aplica, pero se comprueba en `pg_proc` que no exista ya, regla 40).

**PR 1 no lleva SQL**: solo ejemplos en el navegador. Así no hay tanda y se ve antes.

### 3.3 A COMPROBAR contra la base (consultas para pegar en el PR que lo necesite)

| # | Qué | Consulta | Por qué importa |
|---|---|---|---|
| A1 | ¿Hay declaraciones en producción? | `select account_id, ejercicio, estado, count(*) from conta_renta_declaracion group by 1,2,3;` | Si está vacía (lo esperado: nada las crea todavía), la lista real del PR 2 solo se verá con datos de staging o de la cuenta de pruebas. |
| A2 | ¿Está cargado el diccionario de casillas? | `select ejercicio, count(*) from conta_renta_casilla group by 1;` | Ninguna migración lo rellena. Si está vacío, el PR 1 necesita las descripciones de las casillas que calcula el motor (§8, D3). |
| A3 | ¿Quién guarda cálculos? | `select count(*), min(calculado_at), max(calculado_at) from conta_renta_calculo;` | Hoy nada escribe en esta tabla desde la aplicación; la ficha real solo tendrá cálculo cuando exista «Calcular» (fuera de este diseño). |
| A4 | Casilla del resultado final y de las seis cifras del Resumen | Manual práctico y diseño de registro del modelo 100 de 2025 | El motor calcula hasta `0670`/`0671`/`0675` (`muestra.ts`, `CALCULADAS_AUTONOMICAS`); hay que confirmar cuál es «a ingresar / a devolver» antes de pintarla. |
| A5 | Rangos de casillas por bloque del modelo 100 (para agrupar la sección 5) | Diseño de registro 2025 | Agrupar mal es enseñar mal. |
| A6 | Columna con el nombre del cliente en `conta_crm_registro` y qué id lleva la ruta `crm/clientes/:cliente` | `information_schema.columns` + `module.tsx:353` | Para el enlace «Abrir cliente» y para D4. |
| A7 | ¿Rellena alguien `conta_renta_declaracion.resultado_cents`? | `select count(*) filter (where resultado_cents is not null) from conta_renta_declaracion;` | Decide si la lista lee el resultado de ahí o del último cálculo. **Propuesta: del último cálculo** (una sola verdad); `resultado_cents` queda para cuando se presente. |

---

## 4. Cómo encaja con el embudo, la ficha del cliente y el portal (sin duplicar)

| Pieza (futura) | Qué pone ella | Qué toma de Renta | Qué **no** hace |
|---|---|---|---|
| **Embudo de Renta sobre el CRM** | La **etapa de trabajo** (p. ej. «Pedidos los datos», «Esperando al cliente», «En revisión», «Cobrada») con responsable y tareas, sobre el registro del CRM de la declaración. | Lee el estado fiscal y el resultado con `conta_renta_lista`. | No guarda un estado fiscal propio. La lista de Renta y el tablero del embudo son **dos vistas de las mismas filas**; cuando exista el embudo, la lista gana una columna «Etapa» leída del CRM. |
| **Ficha del cliente, §4.12 (F8)** | Su marco (`MarcoSeccion`), la columna «Honorarios» (de la facturación) y los botones «Hacer la renta», «Pedir datos fiscales», «Cobrar». | Las filas Quién · Ejercicio · Estado con `conta_renta_lista(p_crm_registro := …)`, y la fila abre `/conta/renta/:declaracion`. | No calcula ni lee casillas. Sin permiso de Renta, sin resultado (lo dice §4.12). |
| **Portal «Le hemos pedido»** | El enlace sin contraseña, la lista de lo que falta y los recordatorios. | Escribe datos con `origen = 'documento'` o `'datos_fiscales'` en `conta_renta_dato` (otro PR, con su diseño). | Esta pantalla solo verá el resultado: más datos y el chip de origen. |
| **Cobro** | La facturación existente (sin facturas sueltas). | Nada de esta pantalla. | Esta pantalla no enseña honorarios ni cobros. |

Consecuencia para hoy: la ficha de declaración es **la** vista detallada de una renta. La ficha del cliente enlaza a
ella; no la copia.

---

## 5. Estados de pantalla, temas, densidad y móvil

Piel: las piezas de `src/modules/conta/crm/piel/Piel.tsx` (`Cabecera`, `Total`, `Chip`, `Vacio`, `Ayuda`) y las
variables de `piel.css`. **No** se usa `MarcoCrm` (pinta el menú del CRM): Renta va en el marco de Sumied. Si las
variables de la piel solo cuelgan de la raíz de `MarcoCrm`, el PR 1 crea un `MarcoRenta` mínimo que pone esa raíz y
la forma (tema y densidad) sin el menú (A COMPROBAR leyendo `Piel.tsx:52`).

- **Cargando:** cabecera y cifras con su hueco; 8 filas esqueleto de la altura real; nada salta al llegar los datos.
  Nunca un aviso que tape la pantalla.
- **Error:** «No he podido leer las declaraciones de 2026: <mensaje de la base>.» + «Reintentar». En la ficha: «No
  he podido leer esta declaración: <mensaje>.» + «Reintentar» + «Volver a la lista».
- **No existe o es de otra cuenta:** «Esta declaración no existe o no es de este despacho.» + «Volver a la lista».
- **Claro y oscuro:** todo por variables, ningún color escrito en los `.tsx`. Con `data-tema=oscuro`: ninguna
  superficie blanca, contraste ≥ 4,5:1, el verde de «a devolver» y el ámbar de «desfasado» con sus tonos oscuros.
- **Cómodo / compacto** (`data-densidad`): solo cambia el aire (filas `8px 14px` → `5px 12px`, cifras 19 → 17 px).
  Compacto no quita columnas.
- **Anchos:** ≥ 1180 px, tabla completa. 900–1179 px: se pliegan «Cliente» y «Cambiado» dentro de «Quién» (segunda
  línea). **< 900 px (móvil):** cifras en dos columnas; selector de ejercicio y filtros en carrusel horizontal; cada
  declaración es una **fila-tarjeta** (nombre en negrita + estado + resultado en la primera línea; datos y cálculo en
  la segunda); la ficha apila secciones y la tabla de casillas pasa a tarjetas «0435 · Base liquidable general ·
  23.410,00 €» con «Cómo» desplegable. Objetivos táctiles de 40 px.
- **Teclado:** la tabla se recorre con flechas, Intro abre la ficha, Esc vuelve. `/` enfoca la búsqueda.

---

## 6. Reglas de esta pantalla

1. **Nada escribe.** Ni `insert`, ni `update`, ni `rpc` que cambie algo. Las funciones del PR 2 son `stable` y solo
   `select`. Una prueba unitaria recorre `src/modules/conta/renta/pantalla/` y falla si aparece `.insert(`,
   `.update(`, `.upsert(`, `.delete(` o un `.rpc(` que no esté en la lista blanca (`conta_renta_lista`,
   `conta_renta_ficha`, `conta_renta_ejercicios`).
2. **Nada cobra** (no se importa nada de facturación, cobros ni `party`).
3. **Nada avisa a clientes** (ni correo, ni WhatsApp, ni push). Tampoco a nadie de Bitrix24.
4. **Ningún dato real** (T11): ejemplos con nombres que se ven inventados y sin documento de identidad; capturas solo
   de los ejemplos o de la cuenta de pruebas, miradas a mano antes de subirlas.
5. **El motor no se toca** en estos PR. Si un ejemplo descubre un fallo del motor, va a su paso del plan del motor.
6. Ninguna cifra fiscal escrita en la pantalla: todo sale del motor o de la base.

---

## 7. Aceptación y orden de construcción

### 7.1 Lista de comprobación (captura a 1440 px y a 390 px, claro y oscuro, cómodo y compacto)

- [ ] Sin `?renta=encendido` no hay «Renta» en ningún menú; con él, sale en los dos marcos y se guarda en el perfil;
      `?renta=apagado` lo quita. La ruta `/conta/renta` abre igual sin el interruptor.
- [ ] La lista abre en el ejercicio de campaña (2026 hoy) y el selector enseña los demás con su número.
- [ ] Orden por defecto: por estado y, dentro, lo más parado primero; «Desfasado» arriba de su estado.
- [ ] Ninguna fila escondida sin que la persona lo pida (regla 7); cada filtro activo se ve y se quita.
- [ ] Cada vacío dice qué pasa y lleva su acción; ningún texto promete futuro.
- [ ] Sin declarante: «Sin declarante» en ámbar, sin nombre de reserva (regla 30).
- [ ] La ficha enseña las seis secciones; las casillas a cero se ven en gris; casilla sin descripción, en ámbar.
- [ ] Los seis ejemplos cuadran al céntimo con su prueba; la banda ámbar «inventados, no se guardan» siempre visible.
- [ ] La prueba «nada escribe» (§6.1) en verde.
- [ ] Carga, error y «no existe» probados (e2e con la red cortada para el error).
- [ ] Oscuro sin superficies blancas; compacto sin perder columnas; móvil en filas-tarjeta, sin scroll horizontal.
- [ ] Nombres de función entre comillas comprobados en `pg_proc` y pegados (regla 40).
- [ ] Ningún cambio en `App.tsx`, `AppContext.tsx`, facturación, cobros, `party`, el motor ni los ficheros del CRM.

### 7.2 PR propuestos (pequeños, uno por sesión)

| PR | Rama | Qué | Modelo | Tamaño | SQL |
|---|---|---|---|---|---|
| **P1** | `renta/pantalla-1-ejemplos` | Interruptor `renta/menu.ts` + `useRentaEnElMenu.ts` (copia del patrón del CRM, §8 D2), condición `renta` en `productos.ts` y `mapa.ts`, lectura en `useEsqueleto.ts`, rutas en `module.tsx`, pestaña «Ejemplos inventados» (lista + ficha con los 6 ejemplos calculados en el navegador), prueba «nada escribe», prueba de los ejemplos al céntimo, e2e corta de pantallas. | Sonnet | S–M (~600 líneas) | No |
| **P2** | `renta/pantalla-2-lista` | `conta_renta_lista` + `conta_renta_ejercicios` (añadir), lista real con cifras, filtros, orden, vacíos y error; declaraciones inventadas solo en staging para la e2e. Tanda de base. | Sonnet, revisión Opus de la función | M | Sí (añadir) |
| **P3** | `renta/pantalla-3-ficha` | `conta_renta_ficha` (añadir) y la ficha real: datos con origen e historial, casillas del último cálculo con traza, cálculos anteriores, desfasado. | Sonnet | M | Sí (añadir) |
| P4 (opcional) | `renta/pantalla-4-motor` | Panel «Estado del motor»: ejercicios con parámetros, versión, casos de prueba cuadrados (`conta_renta_caso_prueba`). Solo si Julio lo quiere (D5). | Sonnet | S | No (o lectura) |
| — | (hilo del CRM, F8) | Sección Renta de la ficha del cliente leyendo `conta_renta_lista(p_crm_registro)`. | Sonnet con el doc de la ficha | S | No |

P1 es el que deja a Julio ver el avance; P2 y P3 solo tienen sentido con declaraciones de verdad (A1).

---

## 8. Riesgos y lo que decide Julio

### Riesgos

1. **Lista vacía en producción** (A1, A3): nada crea declaraciones ni guarda cálculos todavía. P2 y P3 se verán con
   datos de staging o de la cuenta de pruebas. Por eso P1 enseña ejemplos.
2. **Ejercicio 2026 sin parámetros**: el motor solo tiene 2025. La lista de 2026 enseñará declaraciones, pero
   **ningún** cálculo de 2026 se hará con parámetros de 2025 (ni siquiera de ensayo). Los ejemplos son de 2025.
3. **Diccionario de casillas** (A2) posiblemente vacío; las descripciones deben salir de la fuente de la AEAT, no
   escritas a mano de memoria.
4. **Permiso de Renta**: hoy la RLS es por cuenta; cualquiera de la cuenta lee resultados si encuentra la ruta. Con
   el interruptor solo lo ve quien lo enciende, pero **la ruta no está cerrada**. Antes de encenderlo a un gestor
   que no sea Julio, hace falta el permiso «ver el resultado de la renta» (Roles y permisos, #1161).
5. **Interruptor copiado**: dos copias del mismo patrón (CRM y Renta). Aceptable para no tocar ficheros del hilo del
   CRM; unificar luego en `nucleo/` es un PR aparte.
6. **Dos estados** si el embudo nace guardando el suyo: el contrato del §4 lo prohíbe; el diseño del embudo debe
   citarlo.

### Decisiones de Julio

- **D1 — Nombre en el menú:** «Renta» (propuesta) o «Renta 2026». Y si va como producto propio (propuesta) o como
  pestaña dentro de «Impuestos».
- **D2 — Interruptor:** copia del patrón del CRM dentro de `renta/` (propuesta, no toca el CRM) o sacar ya un
  interruptor común a `nucleo/` y pasar el CRM a usarlo (toca un fichero del hilo del CRM).
- **D3 — Descripciones de casillas para P1** (si A2 sale vacío): un fichero en el código con solo las casillas que
  calcula el motor, con su cita (propuesta), o una migración que cargue `conta_renta_casilla` entera desde los
  ficheros de la AEAT (más trabajo, pero es la tabla prevista).
- **D4 — Nombre del declarante:** solo de `conta_renta_persona` (propuesta, «Sin declarante» si falta) o, si falta,
  el de la ficha del CRM marcado «de la ficha del cliente».
- **D5 — ¿Panel «Estado del motor» (P4)?** Útil para ver el avance del motor (50/50 al céntimo) en pantalla; enseña
  cifras de validación, nunca casos.
- **D6 — Resultado en la lista:** del último cálculo (propuesta) o de `resultado_cents` de la declaración (A7).
