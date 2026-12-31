# Navegabilidad de Sumied · auditoría (18/12/2026)

Norma de Julio: **ninguna pantalla sin camino visible**. Esta auditoría mira solo
Sumied (`/conta/…`). Folvy no entra.

## Cómo se ha hecho

- **Rutas:** las que monta `src/modules/conta/module.tsx` (126 entradas, con
  `CONTA.rutas` de `src/config/navegacion.ts`). Solo se han leído; no se tocan.
- **Los cuatro caminos**, cruzados con un script (`casa(patrón, ruta)`, `:param` = un tramo):
  1. **Barra lateral** (esqueleto): `PRODUCTOS` de `src/modules/conta/esqueleto/productos.ts`.
  2. **Cinta del núcleo**: `MODULOS` y `MENU_PERSONA` de `src/modules/conta/nucleo/mapa.ts`.
  3. **Menú del CRM**: `PAGINAS_CRM` de `src/modules/conta/crm/menu.ts`.
  4. **Ctrl K** («Buscar o hacer algo»): `opciones()` de `src/modules/conta/marco/nuevo/buscar.ts`,
     que lee productos, `ORDENES` (`esqueleto/ordenes.ts`), `INDICE_AJUSTES`, Libros y Bancos.
     **No lee la cinta del núcleo (`mapa.ts`).** Dentro del CRM, Ctrl K es otro buscador:
     `crm/buscar/modelo.ts`.
- **Enlaces desde pantallas:** barrido de `rutaXxx()`, `CONTA.rutas.x`, `R.x` y literales (subagente).

## 1 · Inventario

Las rutas de detalle (`:id`) se abren desde su lista y no necesitan menú: asiento,
factura emitida o recibida, tercero, proveedor, persona, cierre, día de TPV, remesa,
liquidación, lote de Catcher, IVA/trimestre/anual, cliente de gestoría, ficha de cliente
del CRM. Las redirecciones (`Llevar…`, `Navigate`) tampoco: `planCuenta`, `liquidaciones`,
`elMesGestoria`, `recibidasEnAsientos`, `recibidaEnAsientos`, `emitidaAsiento`,
`facturasEmitidas`, `nuevaEmitida` y `muestraPiezas`.

Rutas de pantalla (sin parámetro), con sus caminos. B = barra lateral, C = cinta, K = Ctrl K.

| Ruta | B | C | K | Se llega también desde |
|---|---|---|---|---|
| inicio, inicio/documentos | sí | sí | sí | — |
| inicio/documentos/que-esperas | — | Importaciones | **no** | Documentos («Qué esperas cada mes») |
| ajustes (índice) y ajustes/:entrada | sí | menú persona | sí | — |
| ajustes/plan, plan/que-va-a-cada-sitio, tablas, tablas/:tabla | Definiciones | sí | sí | varias |
| ajustes/analitica | prefijo de Definiciones | sí | sí | ningún botón |
| ajustes/parametros | prefijo | Definiciones › Parámetros | **no** | Tu empresa, Analítica |
| ajustes/series | prefijo | Definiciones › Series | **no** | ningún botón |
| listados/analitica/analisis | prefijo | Listados › Análisis | **no** | ningún botón |
| clientes-y-proveedores | sí | sí | sí | — |
| libros (raíz) | — | — | **no** | Analítica (lleva al mayor) |
| libros/diario, libros/:area/:accion | sí | sí | sí | — |
| libros/diario/nuevo, documentos/nueva, ventas/facturas/nueva | — | sí | sí (orden) | — |
| bancos, bancos/:pestana | sí | sí | sí | — |
| bancos/conciliar | — | Asientos › Tesorería | **no** | Banco sin justificante |
| bancos/sin-justificante | — | Utilidades › Sin justificante | **no** | ningún botón |
| laboral, laboral/:pagina, laboral/llega/:que | sí [conta_laboral] | sí | sí | — |
| impuestos, impuestos/:pestana | sí [conta_impuestos] | sí | sí | — |
| asesoria (aceptar invitación) | — | — | — | **solo el correo de invitación** |
| compras | prefijo | Compras › Qué tienes que mirar | **no** | Inicio, Bancos, Documentos |
| ventas | prefijo de Cierres | — | **no** | Traspaso a Diez |
| documentos | sí | sí | sí | — |
| compras/pagos, compras/repartidores | sí | sí | sí | — |
| compras/pagos/remesas | — | — | **no** | Pagos («Remesas») |
| compras/liquidacion/nueva | — | — | **no** | Compras, Liquidaciones, Socios de marca |
| ventas/cobros | sí | sí | sí | — |
| ventas/clientes-y-cuotas/{inicio,·,facturar,facturas,tarifas}, ventas/recibos-y-cobros | sí [gestoria] | sí | sí | — |
| ventas/clientes-y-cuotas/cobro | — | — | **no** | CRM › Cobros, ficha CRM, factura (cuenta A) |
| ventas/clientes-y-cuotas/datos-de-los-clientes | — | — | **no** | Clientes de gestoría (cuenta A) |
| ventas/facturas | sí | sí | sí | — |
| ventas/facturas/a-mano | — | Asientos › Expedidas | **no** | F8 |
| ventas/facturas/revisar | — | — | **no** | **ninguno** (cuenta A) |
| ventas/cierres, ventas/liquidaciones | sí | sí | sí | — |
| ayuda/novedades | — | menú persona | **no** | Cabecera («Novedades»), aviso de versión |
| administracion/{usuarios,permisos,permisos-modulo,informe-accesos,configuracion} | prefijo de Ajustes › Usuarios | Administración | **no** | Inicio de Administración (3 de 5) |
| administracion/{importacion-empresa,eliminar-empresa} | — | Administración | **no** | — |
| despacho/empresas | prefijo | Despacho › Empresas | **no** | ningún botón |
| estimacion/* (10 pantallas) | solo libro-ingresos | Ingresos / Gastos, Listados, Ficheros, Modelos | **solo 1 de 10** | entre ellas |
| ajustes/sistema-diseno | — | — | — | nada (solo fuera de producción) |
| alta | — | — | **no** | Cabecera, Selección de empresa, Inicio |
| crm y sus 9 páginas de menú | Nexo [crm] | sí | sí (de fábrica en un despacho; en las demás, si la persona lo enciende) | — |
| crm/clientes/duplicados | — | — | **no** | Clientes del CRM, ficha («Unir con…») |
| crm/clientes/importar | — | — | **no** | Clientes del CRM («Importar») |
| crm/clientes/campos | — | — | **no** | **ninguno** |
| despacho/notificaciones (NOT1) | Despacho › Certificados › Notificaciones | sí | sí | Inicio › Avisos, Fiscal › Hacienda, ficha del cliente y sus avisos |
| despacho/simulacro (SIM2) | Despacho › Certificados › Simulacro de inspección | sí | sí | cada notificación («¿Se lo preguntan a más clientes?») y Subvenciones |
| despacho/subvenciones (SUB2) | Despacho › Certificados › Subvenciones | sí | sí | Simulacro de inspección, y el panel de cada cliente en él |
| despacho/grupos (GRE1) | Clientes › Grupos › Grupos de empresas; Despacho › Empresas | sí | sí | — |
| despacho/grupos/informes (GRE1) | Clientes › Grupos › Informes del grupo; Despacho › Empresas | sí | sí | «Ver informes» de cada grupo |
| informe-del-grupo (GRE1) | Contabilidad › Consultar › Informes del grupo | sí | sí (solo en un despacho) | — |
| despacho/certificados | — | — | **no** | Notificaciones («Certificados y apoderamientos») y ficha del cliente |
| renta (la mesa, REN3) | Renta › Declaraciones [renta] | sí | sí | Ficha del cliente › Renta; un aviso del CRM sobre una renta |
| renta/ejemplos | Renta › Ejemplos inventados [renta] | sí | sí | La mesa, para quien no lleva Renta |

## 2 · Huérfanas (sin menú ni Ctrl K)

| Ruta | Qué hacer |
|---|---|
| **crm/clientes/campos** (Campos de la ficha) | Al menú del CRM, en Clientes: botón «Campos de la ficha» junto a «Duplicados» e «Importar», y al Ctrl K del CRM. |
| **despacho/certificados** (Certificados y apoderamientos) | Desde NOT1 se llega por el botón de «Notificaciones», que sí está en el menú, y por la ficha del cliente. |
| **ventas/facturas/revisar** (Emitidas por revisar) | Cuenta A (Facturación): propuesta, entrada en Ventas › Facturas o en la cinta de Facturación. |
| ventas/clientes-y-cuotas/cobro (Cuadre del cobro) | Cuenta A: se llega por enlaces; propuesta, una página en Clientes y cuotas. |
| ventas/clientes-y-cuotas/datos-de-los-clientes | Cuenta A: se llega desde Clientes; propuesta, al Ctrl K. |
| compras/pagos/remesas | Botón en Pagos. Va al Ctrl K («Remesas de pagos»). |
| compras/liquidacion/nueva | Acción («Subir liquidación»). Va al Ctrl K como orden. |
| crm/clientes/duplicados, crm/clientes/importar | Tienen botón en Clientes. Van al Ctrl K del CRM. |
| libros (raíz) | Excepción: abre el primer libro; se entra por libros/:area. |
| ventas | Excepción: pantalla vieja de cierres, prefijo de «Cierres del día». |
| asesoria | Excepción: la abre el correo de invitación, también sin sesión. |
| alta | Excepción: conversación a pantalla completa; enlaces en Cabecera y Selección de empresa. |
| ajustes/sistema-diseno | Excepción: muestra para el equipo, no existe en producción. |
| ajustes/empresa/:apartado | Excepción: dirección vieja del móvil; lleva a su entrada de Ajustes. |
| crm?vista=motor | Excepción ya marcada (`enMenu: false`): prueba del motor. |

## 3 · Ajustes: dónde está cada uno hoy

| Ajuste | Dónde | Ruta |
|---|---|---|
| Empresa, impuestos, socios, ejercicio | Ajustes › Empresa | ajustes/:entrada |
| Plan, tablas, numeración, apuntar solo | Ajustes › Contabilidad, y Definiciones en la cinta | ajustes/… |
| Parámetros, series, analítica | **solo** Definiciones (cinta); no en el índice de Ajustes | ajustes/parametros, series, analitica |
| Correo de facturas | Ajustes › Compras | ajustes/correo-facturas |
| Verifactu, cobros y recordatorios | Ajustes › Facturación | ajustes/verifactu, ajustes/cobros |
| Avisos al instante (cobros) | dentro de Ajustes › Cobros (tarjetas) | — |
| Avisos (general) | Ajustes › Acceso y avisos: **hueco «aún no»** | ajustes/avisos |
| Formas de pago y TPV, ventas por día | Ajustes › Pagos y TPV, Ventas | ajustes/pagos, ventas-por-dia |
| Usuarios | Ajustes › Usuarios **y** Administración (cinta): dos sitios | ajustes/personas, administracion/* |
| Configuración del despacho | solo Administración (cinta) | administracion/configuracion |
| CRM · correo, WhatsApp, buzones, número inteligente | **diálogo dentro de la Bandeja**, sin ruta | crm (botón «Ajustes del correo») |
| CRM · cobranza de fin de mes | dentro de CRM › Embudos › Cobros › Ajustes | crm/embudos?embudo=cobros&ajustes=1 |
| CRM · campos de la ficha | **sin camino** | crm/clientes/campos |
| Bitrix24 · copia y reparto | CRM › Copia de Bitrix24, Reparto y usuarios | crm/copia-bitrix, crm/responsables-bitrix |
| Laboral, Renta | no tienen ajustes | — |

**Propuesta: un índice de ajustes único.** Ajustes ya es un índice (`INDICE_AJUSTES`) y
Ctrl K lo lee entero. Se le añaden grupos que **enlazan** a donde vive cada ajuste, sin
mover pantallas:
- «Contabilidad»: Parámetros, Series y Analítica.
- «Administración»: Configuración del despacho y Permisos.
- «CRM» (solo con el CRM encendido): Correo y WhatsApp (abre la Bandeja con el diálogo
  abierto), Cobranza, Campos de la ficha, Bitrix24 y Reparto.

Así, todo ajuste sale en Ajustes y en Ctrl K.

## 4 · Rutas rotas

- **`nucleo/recibida/FichaRecibida.tsx:1093`**: «Ficha proveedor» lleva a
  `/conta/proveedores/:id`, que no existe. Cae en la Portada. Debe ir a
  `rutaFichaTercero(id)` o a la ficha de proveedor, según el id que lleve (`proveedorId`).
- El resto de literales, menús, órdenes, índice de Ajustes y CRM resuelven a una ruta
  montada. *Límite:* los `navigate(variable)` montados en tiempo de ejecución no se ven
  por texto.

## 5 · Ctrl K: lo que falta

- **Todo lo que solo está en la cinta del núcleo** (unas 30 pantallas): Parámetros, Series,
  Análisis, Conciliar, Banco sin justificante, Qué esperas, Compras › Qué tienes que mirar,
  Expedida a mano, Administración (7), Despacho › Empresas, Novedades y 9 de las 10 de
  estimación. Arreglo: que `opciones()` lea también `TODOS_LOS_BOTONES` y `MENU_PERSONA`
  de `mapa.ts`, con `botonVisible()`.
- Órdenes: «Remesas de pagos», «Subir liquidación».
- **Ctrl K del CRM** (`crm/buscar/modelo.ts`) solo va a Hoy, Bandeja, Tareas, Informes,
  Equipo y Copia. Le faltan Clientes, Chat, Embudos, Reparto y usuarios,
  Duplicados, Importar clientes, Campos de la ficha y «Ajustes del correo». Lo mejor es que
  salga de `PAGINAS_CRM`, como el menú, para que no se vuelva a quedar atrás.

## 6 · Arreglos en PR pequeños (lo que más ayuda primero)

| PR | Qué | Modelo |
|---|---|---|
| **1 · navegabilidad-1** | Ctrl K de Sumied lee la cinta (`mapa.ts`) y el menú de persona. Ctrl K del CRM sale de `PAGINAS_CRM`, más Duplicados, Importar y Campos. Botón «Campos de la ficha» en Clientes del CRM. Arreglo del enlace roto de «Ficha proveedor». Unitaria «toda ruta tiene camino» con su lista de excepciones. | Sonnet |
| 2 · Índice de ajustes único | Grupos «Contabilidad», «Administración» y «CRM» en `INDICE_AJUSTES`, que enlazan. Diálogo del correo abrible por dirección (`crm?ajustes=correo`). | Opus diseña la forma de las entradas que enlazan; Sonnet lo construye |
| 3 · Certificados del despacho | A la cinta de Despacho y a la barra, si Julio dice que sale. | Sonnet |
| 4 · Cuenta A (propuesta) | Emitidas por revisar, Cuadre del cobro y Datos de los clientes: con entrada de menú. | Sonnet, en la sesión de la cuenta A |
| 5 · Barra y cinta, una sola verdad | La barra y la cinta son dos mapas que se desalinean (Parámetros, Series y Administración están en uno y no en el otro). Unificar. | Opus (arquitectura) |

## 7 · Hecho en el PR 1 (`sumied/navegabilidad-1`)

Ahora se llega por…

| Pantalla | Antes | Ahora |
|---|---|---|
| Parámetros, Series, Análisis, Conciliar, Banco sin justificante, Qué esperas, Expedida a mano, Administración (7), Despacho › Empresas, Novedades y las 10 de estimación | solo la cinta | la cinta **y Ctrl K**: busca por el nombre del botón o el de su pantalla (`marco/nuevo/buscar.ts` lee `nucleo/mapa.ts` y el menú de la persona) |
| Remesas de pagos | botón «Remesas» de Pagos | también Ctrl K («remesa», «sepa») |
| Certificados y notificaciones del despacho | escribiendo la dirección | **Despacho › Despacho › Certificados** (cinta) y Ctrl K |
| CRM: Clientes, Chat, Embudos, Reparto y usuarios | solo el menú del CRM | también el Ctrl K del CRM, que sale del menú (`PAGINAS_CRM_EN_MENU`) |
| CRM: Duplicados e Importar clientes | botones de Clientes | también el Ctrl K del CRM |
| CRM: Campos de la ficha | escribiendo la dirección | **botón «Campos de la ficha» en CRM › Clientes** y Ctrl K del CRM |
| «Ficha proveedor» de una factura recibida | llevaba a `/conta/proveedores/:id` (no existe; caía en la portada) | `rutaFichaProveedor(id)`: la ficha del proveedor |

La regla queda en una prueba: `tests/unit/modules/conta/navegabilidad.test.ts`. Falla si una ruta de
`module.tsx` no tiene camino (menú, cinta, menú de la persona, CRM, Ctrl K o Ajustes) ni está en
`EXCEPCIONES` con su motivo. Falla también si una excepción sobra, si un menú lleva a una ruta que no
existe o si un enlace escrito a mano (`'/conta/…'`) no resuelve.

### Excepciones (las mismas del test, con su motivo)

- **Fichas y detalles** (se abren desde la fila de su lista): proveedor y sus apartados, tercero y sus
  apartados, mayor (`plan/:codigo`), persona, IVA, trimestre, anual, cliente del despacho, factura
  recibida, factura emitida, lote de Catcher, remesas, cliente de gestoría, liquidación, cierre, día de
  TPV, liquidaciones de plataforma, asiento desde el diario, ficha de cliente del CRM y área de Libros.
- **Redirecciones de direcciones viejas**: `ajustes/plan/cuenta/:codigo`, `compras/liquidaciones`,
  `ventas/clientes-y-cuotas/el-mes`, `libros/diario/recibidas(/:id)`, `ventas/facturas/asiento/:id`,
  `facturacion/emitidas(/nueva)`, `ajustes/muestra-piezas` y `ajustes/empresa/:apartado`.
- **Otro camino a propósito**:
  - `libros`: raíz; se entra por cada libro.
  - `ventas`: pantalla vieja de cierres.
  - `asesoria`: correo de invitación.
  - `alta`: pantalla completa, desde Cabecera y Selección de empresa.
  - `ajustes/sistema-diseno`: no existe en producción.
  - `compras/liquidacion/nueva`: necesita proveedor y mes; se abre con «Subir sus documentos».
- **Cuenta A, pendiente** (abajo): `ventas/facturas/revisar`, `ventas/clientes-y-cuotas/cobro` y
  `ventas/clientes-y-cuotas/datos-de-los-clientes`.

## 8 · Encargo para la cuenta A (para pegar)

> **Navegabilidad · Facturación y Cobros.** Norma de Julio: ninguna pantalla sin camino visible.
> La prueba `tests/unit/modules/conta/navegabilidad.test.ts` tiene tres rutas tuyas en `EXCEPCIONES`
> como «cuenta A, pendiente». Hay que darles camino y quitarlas de la lista:
> 1. **Emitidas por revisar** (`ventas/facturas/revisar`): hoy no la enlaza nada. Botón o página en
>    Ventas › Facturas y en la cinta (Facturación).
> 2. **Cuadre del cobro** (`ventas/clientes-y-cuotas/cobro`): hoy solo por enlaces («Revisar el cobro»
>    en CRM › Cobros, ficha del CRM, factura). Una página en Clientes y cuotas (barra `productos.ts` y
>    cinta `nucleo/mapa.ts`).
> 3. **Datos de los clientes** (`ventas/clientes-y-cuotas/datos-de-los-clientes`): hoy solo desde
>    Clientes. Al menos un botón de la cinta, para que salga en Ctrl K.
> Al terminar, la prueba sigue en verde y esas tres líneas ya no están en `EXCEPCIONES`.

## 9 · NAV0 · El cerrojo (18/12)

Plan único de navegación (NAV0–NAV9). NAV0 no toca pantallas ni menús: solo endurece `navegabilidad.test.ts` y el PR.

- **Entrada con botón, no solo camino.** Cada ruta sin parámetros que no es excepción tiene un botón en `PRODUCTOS`, `MODULOS`, `MENU_PERSONA`, `PAGINAS_CRM_EN_MENU` o `INDICE_AJUSTES`. Ctrl K, `ORDENES` y los enlaces ya no cuentan.
- **`SOLO_POR_BUSCADOR`** (medida del código, tope 6, solo puede encoger; la resuelve NAV4, salvo las del CRM, NAV3): `ajustes/analitica`, `compras/pagos/remesas`, `ventas/facturas/nueva`, `crm/clientes/duplicados`, `crm/clientes/campos`, `crm/clientes/importar`. Las tres de «cuenta A» siguen en `EXCEPCIONES` (NAV4).
- **Ctrl K encuentra cada botón por su nombre**, en 4 contextos (sociedad, autónomo, gestoría, CRM): tiene que salir en las 3 primeras opciones. Congelada en `FUERA_DE_LAS_TRES` (tope 6, la resuelve NAV3): Recibidas (`documentos/nueva`) y, en autónomo, Gastos (`estimacion/grupos-gastos`, `estimacion/libro-gastos`) y Facturas recibidas (`estimacion/facturas-recibidas`).
- **«## Dónde vive»** obligatorio en el PR si el diff añade un `path:` en `module.tsx` o una entrada nueva en `mapa/pantallas.ts` (el mapa único, NAV1): `scripts/pr/dondeVive.mjs`, enganchado en `revisar-pr.mjs` (pr-a-main.yml), con `tests/conta/dondeVive.test.ts`.
- Regla 50 de CLAUDE.md.
