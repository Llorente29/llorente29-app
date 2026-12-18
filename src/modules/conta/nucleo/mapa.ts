// src/modules/conta/nucleo/mapa.ts
//
// K02 · El mapa del núcleo, como DATO (encargo K02; inventario K01 y
// decisiones 4 a 7 de Julio, 17/11). De aquí salen los módulos de la
// izquierda, las pestañas de la cinta y sus botones en grupos, el nombre de la
// pestaña de trabajo y dónde está cada dirección. Núcleo puro: se prueba sin
// React, y una prueba (tests/unit/modules/conta/k02/mapa.test.ts) comprueba que
// TODA pantalla de CONTA.rutas tiene sitio (regla 7).
//
//   · A la izquierda, los módulos: Contabilidad, Facturación, Impuestos,
//     Personal y Despacho (la maqueta, con su orden).
//   · Contabilidad lleva la cinta de la maqueta: Definiciones, Asientos,
//     Importaciones, Listados, Utilidades, Impuestos. Los demás módulos, su
//     propia cinta con sus páginas de hoy como grupos (decisión 6).
//   · Inicio es la primera pestaña de trabajo, fija (decisión 4): no va en la
//     cinta.
//   · Ajustes, Novedades y Favoritos, en el menú de la persona; «Tu empresa» y
//     «Ejercicio», además, en Definiciones › Empresa (decisión 5).
//   · Un botón sin pantalla detrás no sale (decisión 7): Amortización,
//     Duplicadas y Borrado no están; «Apertura» lleva a donde está hoy.
//
// Un botón puede salir en más de un sitio (`atajo`): Recibidas está en
// Contabilidad › Asientos (donde la pone la maqueta) y en Facturación ›
// Compras. Su sitio de verdad —el que se marca al entrar por la dirección— es
// el que no es atajo; un atajo se marca solo si la persona está en ese módulo.

import { CONTA, INDICE_AJUSTES } from '@/config/navegacion'
import { PRODUCTOS, cumple, type Condicion, type Contexto, type Interruptor } from '@/modules/conta/esqueleto/productos'
import { MARCA_CRM, PAGINAS_CRM_EN_MENU } from '@/modules/conta/crm/menu'
import { MARCA_RENTA, PAGINAS_RENTA } from '@/modules/conta/renta/menu'
import type { IconoNucleo } from './iconos'
import type { IconoMacizo } from './iconosMacizos'

export type IdModulo = 'contabilidad' | 'facturacion' | 'impuestos' | 'personal' | 'despacho' | 'administracion' | 'crm' | 'renta'

export interface Boton {
  id: string
  etiqueta: string
  icono: IconoNucleo
  /** A dónde lleva, relativa al módulo (con su consulta); o qué hace. */
  ruta: string | null
  accion?: 'buscar'
  /** Las direcciones que son suyas (gana la más larga). */
  prefijos: string[]
  solo?: Condicion
  /** Sale si la empresa o la cuenta cumple ALGUNA (Importación empresa: asesoría o gestoría). */
  soloAlguna?: Condicion[]
  interruptor?: Interruptor
  /** La clave de su contador (esqueleto/contadoresPestanas.ts), si lo lleva. */
  contador?: string
  /** El nombre de la pestaña de trabajo cuando está abierta su pantalla. */
  pestana?: string
  /** Solo fuera de producción (la muestra del diseño). */
  pruebas?: boolean
  /** Sale aquí, pero su sitio de verdad es otro. */
  atajo?: boolean
  /** Con `?ver=`: solo es suyo si la dirección lo pide (Contactos). */
  ver?: string
  /** «Llega en …» (Laboral): lo que aún no existe y dice cuándo. */
  llega?: string
  /** K13r · Pequeño, como los de ERP10 que van de dos en dos en una columna (icono y nombre al lado); si no, grande (el icono y el nombre debajo). */
  chico?: boolean
  /** K13r · Lo que ERP10 tiene y Sumied aún no (Julio, 05/12): sale en su sitio, apagado; no lleva a ninguna parte. */
  apagado?: boolean
  /** Permisos (05/12): apagado porque quien entra no tiene acceso (no porque falte en Sumied). */
  sinPermiso?: boolean
  /** 19s · Su icono macizo (iconosMacizos.tsx), en las pestañas que ya lo tienen (Asientos y Definiciones); si no, el de línea. */
  macizo?: IconoMacizo
  /** E4 · El nombre en dos líneas debajo del icono, como ERP10 («Balance / oficial», «E-Facturas / expedidas»). */
  dosLineas?: boolean
  /** E4 · Solo es suyo su prefijo tal cual (la lista), no lo que cuelga de él (las fichas, de otro botón). */
  exacto?: boolean
  /** E6p (Julio, 08/12) · Si la fila no cabe, este botón pasa a «Más ▾» ANTES que los demás: lo de menos uso. El 1, el primero.
   *  Los que no lo llevan pasan después, del último al primero, como siempre. */
  aMasAntes?: number
  /** E6p (Julio, 08/12) · Nunca pasa a «Más ▾»: lo que vende Sumied («Análisis») se ve siempre en su pestaña. */
  siempreALaVista?: boolean
}

export interface Grupo { titulo: string; botones: Boton[] }

/**
 * E6p (Julio, 08/12) · El orden en que los botones pasan a «Más ▾» cuando la fila no cabe: primero lo de menos uso
 * (`aMasAntes`, el 1 el primero); luego los demás, del último al primero. Lo que va siempre a la vista no sale.
 */
export function ordenDeSalida(grupos: readonly { botones: readonly Boton[] }[]): Boton[] {
  const todos = grupos.flatMap((g) => g.botones)
  const antes = todos.filter((b) => b.aMasAntes !== undefined).sort((a, b) => (a.aMasAntes ?? 0) - (b.aMasAntes ?? 0))
  const resto = todos.filter((b) => b.aMasAntes === undefined && !b.siempreALaVista).reverse()
  return [...antes, ...resto]
}

export interface PestanaCinta {
  id: string
  etiqueta: string
  grupos: Grupo[]
  interruptor?: Interruptor
  /** AUT1 · Sale solo si la empresa cumple esto: «plan_general» (sociedades) o «estimacion» (autónomos, como ERP10). */
  solo?: Condicion
}

export interface Modulo {
  id: IdModulo
  etiqueta: string
  /** K13r · Su letra y su nombre en la barra de la izquierda, como ERP10 (maqueta 17d). */
  letra: string
  nombreErp10: string
  icono: IconoNucleo
  pestanas: PestanaCinta[]
  interruptor?: Interruptor
  /** M130 · Sale también sin su interruptor si la empresa cumple esto (Obligaciones con estimación: el 130). */
  oSi?: Condicion
  /** Sale si la empresa o la cuenta cumple ALGUNA (Despacho: asesoría o gestoría). */
  soloAlguna?: Condicion[]
}

const R = CONTA.rutas
const b = (id: string, etiqueta: string, icono: IconoNucleo, ruta: string, prefijos: string[] = [ruta.split('?')[0]], extra: Partial<Boton> = {}): Boton =>
  ({ id, etiqueta, icono, ruta, prefijos, ...extra })

// ── Los botones, una vez cada uno ───────────────────────────────────────

// N08: «Asientos», como en ERP10, abre la introducción de asientos (la ficha del asiento); se marca también en el diario y en cada asiento.
const ASIENTOS = b('asientos', 'Asientos', 'asientos', R.nuevoAsiento, [R.nuevoAsiento, R.libroDiario], { contador: 'contabilidad.asientos', pestana: 'Asiento' })
// K05 · En la cinta de Asientos, «Emitidas» es la ficha (ERP10, «Introducción de facturas expedidas»): la primera por revisar o una a mano.
// E1 · La lista de emitidas sale de C y de F (maqueta 18e1).
// E3 (maqueta 18e3) · Como «Recibidas» en el E1: «Expedidas» abre «Introducción de facturas expedidas» con una nueva (ERP10); se
// marca también en la de cada asiento. Las por revisar siguen en su ruta (emitidasPorRevisar).
const EMITIDAS_ASIENTOS = b('emitidas', 'Emitidas', 'emitidas', R.emitidaAMano, [R.facturasVenta], { pestana: 'Introducción de facturas expedidas' })
// «Ventas» a secas (lo de antes) lleva aquí, como en la barra de hoy.
// R05 (decisión 9): con hostelería o con «ventas por día» encendido, como Cierres del día en la barra de hoy.
const VENTAS_DIA = b('ventasDia', 'Ventas del día', 'ventasDia', R.cierres, [R.cierres, R.ventas], { solo: 'ventas_por_dia', pestana: 'Ventas del día' })
// E1 (maqueta 18e1) · «Recibidas», como en ERP10, abre «Introducción de facturas recibidas» con una nueva (no la lista); se
// marca también en la ficha de cada recibida. La lista de recibidas sale de C (y de F).
const RECIBIDAS = b('recibidas', 'Recibidas', 'recibidas', R.recibidaAMano, [R.recibidaAMano, 'documentos/recibidas'], { contador: 'compras.recibidas', pestana: 'Introducción de facturas recibidas' })
// X29 · Julio (23/11): «Conciliar» (la Gestión de extractos bancarios de ERP10), la primera; la Introducción de asientos
// por tesorería del X28 se llama «Asiento manual».
const CONCILIAR = b('conciliar', 'Conciliar', 'bancos', `${R.bancos}/conciliar`, [`${R.bancos}/conciliar`], { contador: 'bancos.movimientos', pestana: 'Conciliar' })
const BANCOS = b('bancos', 'Asiento manual', 'asientos', R.bancos, [R.bancos], { pestana: 'Asiento manual' })
// A22 · «Banco sin justificante»: cada movimiento con su factura o su documento, y la tarea de Bitrix24.
const SIN_JUSTIFICANTE = b('sinJustificante', 'Sin justificante', 'recibidas', R.sinJustificante, [R.sinJustificante], { pestana: 'Banco sin justificante' })
// Decisión 8: sin número hasta que haya una marca de verdad de lo hecho solo.
const HECHO = b('hecho', 'Hecho por Sumied', 'hecho', `${R.bancos}/hecho`, [`${R.bancos}/hecho`], { pestana: 'Hecho por Sumied' })
const CIERRE = b('cierre', 'Cierre', 'cierre', `${R.libros}/cierre/cierre-ejercicio`, [`${R.libros}/cierre/cierre-ejercicio`], { pestana: 'Cierre y apertura' })
// Decisión 7: «Apertura» lleva a donde está hoy (Regularización, cierre y apertura).
const APERTURA = b('apertura', 'Apertura', 'apertura', `${R.libros}/cierre/cierre-ejercicio`, [], { pestana: 'Cierre y apertura' })

const TU_EMPRESA = b('empresa', 'Tu empresa', 'empresa', 'ajustes/empresa', [R.empresa, 'ajustes/empresa'], { pestana: 'Tu empresa' })
const EJERCICIO = b('ejercicio', 'Ejercicio', 'ejercicio', 'ajustes/ejercicio', ['ajustes/ejercicio'], { pestana: 'Ejercicio' })
const PLAN = b('plan', 'Plan contable', 'plan', R.plan, [R.plan], { pestana: 'Plan contable' })
const SITIO = b('sitio', 'Qué va a cada sitio', 'plan', R.planSitio, [R.planSitio], { pestana: 'Qué va a cada sitio' })
const TABLAS = b('tablas', 'Tablas generales', 'tablas', R.tablas, [R.tablas], { pestana: 'Tablas generales' })
const TERCEROS = b('terceros', 'Clientes y proveedores', 'terceros', R.terceros, [R.terceros], { contador: 'contactos.todos', pestana: 'Clientes y proveedores' })
const CLIENTES = b('clientes', 'Clientes', 'clientes', `${R.terceros}?ver=clientes`, [R.terceros], { ver: 'clientes', pestana: 'Clientes' })
const PROVEEDORES = b('proveedores', 'Proveedores', 'proveedores', `${R.terceros}?ver=proveedores`, [R.terceros], { ver: 'proveedores', pestana: 'Proveedores' })
const PLATAFORMAS = b('plataformas', 'Plataformas', 'plataformas', `${R.terceros}?ver=plataformas`, [R.terceros], { ver: 'plataformas', solo: 'hosteleria', pestana: 'Plataformas' })
const SOCIOS = b('socios', 'Socios de marca', 'clientes', `${R.terceros}?ver=socios`, [R.terceros], { ver: 'socios', solo: 'hosteleria', pestana: 'Socios de marca' })

const DOCUMENTOS = b('documentos', 'Documentos', 'documentos', R.puerta, [R.puerta], { pestana: 'Documentos' })
// E1 · La lista de las recibidas leídas por revisar sale de C › Asientos (allí, «Recibidas» abre la ficha nueva, como ERP10):
// queda en Importaciones, con lo que llega (regla 7: toda pantalla tiene su sitio). Por decidir con la K13r-b.
// E4 · Es la lista «Facturas recibidas» (DocumentosPage), con su «por revisar»: pasa a Listados › Generales, junto a la de
// emitidas (el listado de Facturación de ERP10). Mismo id: las ventanas guardadas siguen siendo la suya.
const POR_REVISAR = b('porRevisar', 'Facturas recibidas', 'recibidas', R.documentos, [R.documentos], { pestana: 'Facturas recibidas' })
const ESPERAS = b('esperas', 'Qué esperas cada mes', 'esperas', R.queEsperas, [R.queEsperas], { pestana: 'Qué esperas cada mes' })
const EXTRACTO = b('extracto', 'Traer el extracto', 'extracto', `${R.bancos}/subir`, [`${R.bancos}/subir`], { pestana: 'Traer el extracto' })
// N09a · ERP10, como su «Importación desde fichero»: traer de ERP10 (N07) y la salida a ERP10 (X04). Las
// dos direcciones son de estos botones, no del Diario ni del Cierre: al entrar por la dirección se marca
// su botón. La salida, solo con la salida encendida en la empresa (la misma condición que en Libros).
const TRAER_ERP10 = b('traerErp10', 'Traer de ERP10', 'traerErp10', R.traerErp10, [R.traerErp10], { pestana: 'Traer de ERP10' })
const SALIDA_ERP10 = b('salidaErp10', 'Salida a ERP10', 'salidaErp10', `${R.libros}/cierre/salida-erp10`, [`${R.libros}/cierre/salida-erp10`], { solo: 'erp10', pestana: 'Salida a ERP10' })
const DIEZ = b('diez', 'Pendientes de Diez', 'diez', R.pendientesDiez, [R.pendientesDiez], { solo: 'diez', pestana: 'Pendientes de Diez' })

const lib = (area: string, accion: string) => `${R.libros}/${area}/${accion}`
// Q06 · Los nombres de la cinta de Listados, los de la maqueta nucleo_7 y ERP10: Diario, Mayor, Sumas y saldos,
// Libro de emitidas, Libro de recibidas, Retenciones, Balance y Pérdidas y ganancias. El diario, en su pestaña de
// trabajo, sigue llamándose «Diario resumido» (Julio, 20/11: el botón dice «Diario» y la pestaña lo que es).
// E4 · Con el «Detallado» de ERP10 al lado (apagado), el botón se llama como en ERP10: «Resumido», en el grupo Diario.
const RESUMIDO = b('resumido', 'Resumido', 'diario', R.diarioResumido, [R.diarioResumido, lib('diario', 'diario-resumido')], { pestana: 'Diario resumido' })
// E4 (06/12) · El «Detallado» de ERP10: el diario asiento por asiento, con todos sus apuntes (listado del núcleo).
const DETALLADO = b('detallado', 'Detallado', 'diario', lib('diario', 'diario-detallado'), undefined, { pestana: 'Diario detallado' })
// El índice de Libros (libros a secas) y la cuenta del plan (plan/:codigo) son del Mayor.
const MAYOR = b('mayor', 'Mayor', 'mayor', lib('mayor', 'libro-mayor'), [R.libros, `${R.libros}/mayor`, lib('mayor', 'libro-mayor'), 'plan'], { pestana: 'Mayor' })
const SUMAS = b('sumas', 'Sumas y saldos', 'sumas', lib('mayor', 'sumas-saldos'), undefined, { pestana: 'Sumas y saldos' })
const ACUMULADOS = b('acumulados', 'Acumulados', 'acumulados', lib('mayor', 'acumulados'), undefined, { pestana: 'Acumulados' })
// E4 (06/12) · Estados contables abreviados, como ERP10: el balance y la PyG del modelo oficial, cada uno en su vista
// (Oficial o Detallado: ?ver=detallado) y el ECPN (el estado de cambios en el patrimonio neto). Mismos ids que antes
// para el balance y la PyG oficiales: las ventanas guardadas siguen siendo las suyas.
const BALANCE_OFICIAL = b('balance', 'Balance oficial', 'estados', lib('balances', 'balance'), [`${R.libros}/balances`, lib('balances', 'balance')], { pestana: 'Balance oficial' })
const BALANCE_DETALLADO = b('balanceDetallado', 'Balance detallado', 'estados', `${lib('balances', 'balance')}?ver=detallado`, [lib('balances', 'balance')], { ver: 'detallado', pestana: 'Balance detallado' })
const PYG_OFICIAL = b('pyg', 'P. y G. oficial', 'pyg', lib('balances', 'pyg'), undefined, { pestana: 'P. y G. oficial' })
const PYG_DETALLADO = b('pygDetallado', 'P. y G. detallado', 'pyg', `${lib('balances', 'pyg')}?ver=detallado`, [lib('balances', 'pyg')], { ver: 'detallado', pestana: 'P. y G. detallado' })
const ECPN = b('ecpn', 'ECPN', 'estados', lib('balances', 'ecpn'), undefined, { pestana: 'Estado de cambios en el patrimonio neto' })
// E4 (06/12) · Generales › Balance y P. y G.: los listados del núcleo con comparativas (?ver=listado), lo que Julio pidió
// («en P y G comparativa mensual y/o anual, que nadie se quede sin opciones de configuración»).
const BALANCE_LISTADO = b('balanceListado', 'Balance', 'estados', `${lib('balances', 'balance')}?ver=listado`, [lib('balances', 'balance')], { ver: 'listado', pestana: 'Balance' })
const PYG_LISTADO = b('pygListado', 'P. y G.', 'pyg', `${lib('balances', 'pyg')}?ver=listado`, [lib('balances', 'pyg')], { ver: 'listado', pestana: 'P. y G.' })
// E4 (06/12) · Generales › I.V.A., como ERP10 («Libro de I.V.A.»): el libro registro con «Tipo de facturas» (Expedidas o
// Recibidas) en sus datos del informe.
const IVA_LISTADO = b('ivaListado', 'I.V.A.', 'iva', lib('registro', 'libro-iva'), undefined, { pestana: 'Libro de I.V.A.' })
// Q06 · El libro de IVA en dos botones, como la maqueta (y ERP10: E-Facturas expedidas, R-Facturas recibidas).
// Lo demás del registro (intracomunitarias, bienes de inversión, suplidos), del de emitidas, como antes del de IVA.
// E4 (06/12) · Con los nombres de ERP10: «E-Facturas expedidas» y «R-Facturas recibidas».
const IVA = b('iva', 'E-Facturas expedidas', 'emitidas', lib('registro', 'expedidas'), [`${R.libros}/registro`], { pestana: 'E-Facturas expedidas' })
const IVA_RECIBIDAS = b('ivaRecibidas', 'R-Facturas recibidas', 'recibidas', lib('registro', 'recibidas'), undefined, { pestana: 'R-Facturas recibidas' })
const RETENCIONES = b('retenciones', 'Retenciones', 'retenciones', lib('registro', 'retenciones'), undefined, { pestana: 'Retenciones' })
const AEAT = b('aeat', 'Formato AEAT', 'aeat', lib('registro', 'formato-aeat'), undefined, { pestana: 'Formato AEAT' })
// E4 · Suplidos ya estaba en Sumied (Libros › Suplidos: el mayor de cada cuenta de suplidos) pero sin botón: entraba por la
// dirección del libro de emitidas. Su botón, en Libros registro, como ERP10.
const SUPLIDOS = b('suplidos', 'Suplidos', 'documentos', lib('registro', 'suplidos'), undefined, { pestana: 'Suplidos' })
// E4 · Las listas de facturas (la de emitidas, sin botón desde el E1; la de recibidas, «Leídas por revisar» en
// Importaciones) son el listado de «Facturación» de ERP10: una entrada cada una, en Listados › Generales. La de emitidas
// es solo la lista (exacto): la ficha de cada una sigue siendo de Asientos › Expedidas.
// E4 (06/12) · Con el nombre de ERP10: «Facturación» (la lista de facturas emitidas).
const FACTURAS_EMITIDAS = b('facturasEmitidas', 'Facturación', 'emitidas', R.facturasVenta, [R.facturasVenta], { exacto: true, pestana: 'Facturación' })
// E6p (maqueta E6, estado 7, aprobada el 07/12) · Listados › Analítica › «Análisis»: Resumen y Cuenta de resultados de la
// empresa, con lo que se le dará al cliente. Lo de Sumied que no está en ERP10, detrás de lo de ERP10.
// Julio (08/12): «Análisis» es lo que vende Sumied y nunca acaba escondido en «Más ▾»; si a 1366 algo no cabe, pasa lo de
// menos uso (Formato AEAT y, si hace falta, Facturas recibidas: ver Libros registro).
const ANALISIS = b('analisis', 'Análisis', 'analitica', R.analisis, [R.analisis], { pestana: 'Análisis', siempreALaVista: true })
const ANUALES = b('anuales', 'Cuentas anuales', 'anuales', lib('anuales', 'cuentas-anuales'), [`${R.libros}/anuales`], { pestana: 'Cuentas anuales' })

const BUSCAR: Boton = { id: 'buscar', etiqueta: 'Búsqueda', icono: 'buscar', ruta: null, accion: 'buscar', prefijos: [] }
const EJERCICIOS = b('ejercicios', 'Ejercicios', 'ejercicio', lib('cierre', 'ejercicios'), [`${R.libros}/cierre`], { pestana: 'Ejercicios' })
// El cierre del mes del banco (bancos/cierre) lleva al de la contabilidad, como hoy.
const CERRAR_MES = b('cerrarMes', 'Cerrar el mes', 'cierre', lib('cierre', 'cerrar-mes'), [lib('cierre', 'cerrar-mes'), `${R.bancos}/cierre`], { pestana: 'Cerrar el mes' })
const CUENTAS_BANCO = b('cuentasBanco', 'Cuentas y extractos', 'bancos', `${R.bancos}/cuentas`, undefined, { pestana: 'Cuentas y extractos' })
const PRESTAMOS = b('prestamos', 'Préstamos', 'bancos', `${R.bancos}/prestamos`, undefined, { pestana: 'Préstamos y aplazamientos' })
const REGLAS = b('reglas', 'Reglas del banco', 'utilidades', `${R.bancos}/reglas`, undefined, { pestana: 'Reglas del banco' })
// E05 · La pestaña Tesorería de la maqueta nueva (respuesta E05 · 1): lo que hoy tiene Bancos y no
// cabe en la pantalla nueva abre la pantalla de hoy, cada uno en su pestaña. «Conciliados» es la
// lista de movimientos de hoy en «Ya casados» (bancos/movimientos: Bancos a secas es la nueva);
// «Conexión del banco» está hoy en Cuentas y extractos.
const CONCILIADOS = b('conciliados', 'Conciliados', 'hecho', `${R.bancos}/movimientos?ver=casados`, [`${R.bancos}/movimientos`], { pestana: 'Conciliados' })
const CONEXION: Boton = { ...CUENTAS_BANCO, id: 'conexion', etiqueta: 'Conexión del banco', atajo: true }

const CALENDARIO = b('calendario', 'Calendario', 'calendario', R.impuestos, [R.impuestos], { contador: 'impuestos.calendario', pestana: 'Impuestos' })
const TRIMESTRE = b('trimestre', 'Trimestre', 'trimestre', `${R.impuestos}/trimestre`, [`${R.impuestos}/trimestre`, `${R.impuestos}/empresa`, `${R.impuestos}/iva`], { pestana: 'Trimestre' })
const PRESENTADOS = b('presentados', 'Presentados', 'presentados', `${R.impuestos}/presentados`, [`${R.impuestos}/presentados`, `${R.impuestos}/anual`], { contador: 'impuestos.presentados', pestana: 'Presentados' })
const SOCIEDADES = b('sociedades', 'Impuesto de sociedades', 'empresa', `${R.impuestos}/sociedades`, undefined, { pestana: 'Impuesto de sociedades' })
const CERTIFICADOS = b('certificados', 'Certificados', 'certificados', `${R.impuestos}/certificados`, undefined, { contador: 'impuestos.certificados', pestana: 'Certificados' })

const COBROS = b('cobros', 'Cobros', 'cobros', R.cobros, [R.cobros], { pestana: 'Cobros' })
const LIQUIDACIONES = b('liquidaciones', 'Liquidaciones', 'liquidaciones', R.liquidacionesVentas, [R.liquidacionesVentas, `${R.compras}/liquidacion`], { pestana: 'Liquidaciones' })
const MIRAR = b('mirar', 'Qué tienes que mirar', 'mirar', R.compras, [R.compras], { pestana: 'Compras' })
const PAGOS = b('pagos', 'Pagos', 'pagos', R.pagos, [R.pagos], { pestana: 'Pagos' })
const REPARTIDORES = b('repartidores', 'Repartidores', 'liquidaciones', R.repartidores, [R.repartidores, `${R.documentos}/catcher`], { solo: 'hosteleria', pestana: 'Repartidores' })

// Usuarios y entrada (05/12) · Administración › Usuarios, como «Mantenimiento de usuarios» de ERP10.
const USUARIOS = b('usuarios', 'Usuarios', 'personas', R.adminUsuarios, [R.adminUsuarios], { pestana: 'Mantenimiento de usuarios' })
// Permisos (05/12) · «Control de accesos del usuario» (una sola ventana), la misma tabla vista desde el módulo y el informe.
const INFORME_ACCESOS = b('informeAccesos', 'Informe accesos', 'mirar', R.adminInformeAccesos, [R.adminInformeAccesos], { pestana: 'Informe de accesos' })
const PERMISOS_USUARIO = b('permisosUsuario', 'Permisos por usuario', 'personas', R.adminPermisos, [R.adminPermisos], { pestana: 'Permisos por usuario' })
const PERMISOS_MODULO = b('permisosModulo', 'Permisos por módulo', 'conceptos', R.adminPermisosModulo, [R.adminPermisosModulo], { pestana: 'Permisos por módulo' })
// Usuarios y entrada (06/12) · Administración › Configuración: la dirección del despacho (sale de «Mantenimiento de usuarios»).
// E6 (07/12): la ventana «Configuración», con el menú a la izquierda (maqueta aprobada); antes, el calco de ERP10.
const CONFIGURACION_APP = b('configuracion', 'Configuración', 'parametros', R.adminConfiguracion, [R.adminConfiguracion], { pestana: 'Configuración' })
// E7a · Despacho › Empresas (maqueta E7, estado 3): la lista de las empresas del despacho con su ficha.
const EMPRESAS_DESPACHO = b('empresasDespacho', 'Empresas', 'empresa', R.despachoEmpresas, [R.despachoEmpresas], { pestana: 'Empresas' })
// NAV1 (navegabilidad, 18/12) · CRT02 · Despacho › Certificados y notificaciones: hasta hoy sin menú (solo escribiendo la dirección).
const CERTIFICADOS_DESPACHO = b('certificadosDespacho', 'Certificados y notificaciones', 'certificados', 'despacho/certificados', ['despacho/certificados'], { pestana: 'Certificados y notificaciones' })
const DESPACHO = b('despacho', 'Clientes del despacho', 'despacho', `${R.impuestos}/clientes`, [`${R.impuestos}/clientes`], { solo: 'asesoria', pestana: 'Clientes del despacho' })
// X35 · El Inicio de «Clientes y cuotas»: el mes de un vistazo.
const INICIO_GESTORIA = b('inicioGestoria', 'El mes de un vistazo', 'clientes', R.inicioGestoria, [R.inicioGestoria], { solo: 'gestoria', pestana: 'Inicio' })
const CUOTAS = b('cuotas', 'Clientes y cuotas', 'clientes', R.clientesCuotas, [R.clientesCuotas], { solo: 'gestoria', pestana: 'Clientes y cuotas' })
const TARIFAS = b('tarifas', 'Tarifa y paquetes', 'liquidaciones', R.tarifasGestoria, [R.tarifasGestoria], { solo: 'gestoria', pestana: 'Tarifa y paquetes' })
// Q10 (25/11) · «Facturas del mes»: lo cobrado por GoCardless frente a la facturación de Cegid (antes, sin enlace aquí).
const FACTURAS_MES = b('facturasMes', 'Facturas del mes', 'facturacion', R.facturasCuotas, [R.facturasCuotas], { solo: 'gestoria', pestana: 'Facturas del mes' })

// R21 (27/11) · «Facturar el mes»: el asistente de cinco pasos.
const FACTURAR_MES = b('facturarMes', 'Facturar el mes', 'facturacion', R.facturarMes, [R.facturarMes], { solo: 'gestoria', pestana: 'Facturar el mes' })
// E9b (maqueta E9, aprobada el 10/12) · Facturación › «Recibos y cobros»: el recibo del mes de cada cliente y su cobro.
const RECIBOS_COBROS = b('recibosCobros', 'Recibos y cobros', 'cobros', R.recibosCobros, [R.recibosCobros], { solo: 'gestoria', pestana: 'Recibos y cobros' })

const atajo = (x: Boton): Boton => ({ ...x, atajo: true })
// A01 · Administración › «Importación empresa» (Julio, 05/12: de ERP10 a Sumied los ~200 clientes de QBO, inactivos).
const IMPORTACION_EMPRESA = b('importacionEmpresa', 'Importación empresa', 'documentos', R.importarEmpresa, [R.importarEmpresa], { soloAlguna: ['asesoria', 'gestoria'], pestana: 'Importación empresa' })
// A02 · «Eliminar empresa» (Julio, 05/12 21:52): no está en ERP10; va junto a «Importación empresa», en Utilidades empresas.
// Como ella, solo de un despacho (asesoría o gestoría): el módulo A sale para toda cuenta, por «Usuarios».
const ELIMINAR_EMPRESA = b('eliminarEmpresa', 'Eliminar empresa', 'borrado', R.eliminarEmpresa, [R.eliminarEmpresa], { soloAlguna: ['asesoria', 'gestoria'], pestana: 'Eliminar empresa' })
// K13r · La cinta de ERP10 (maqueta 17d, la tabla de dónde va cada botón aprobada por Julio el 05/12).
const chico = (x: Boton): Boton => ({ ...x, chico: true })
/** E6p · Lo de menos uso de una pestaña: si no cabe, a «Más ▾» antes que lo demás (el 1, el primero). */
const antesAMas = (x: Boton, orden: number): Boton => ({ ...x, aMasAntes: orden })
/** E4 · Con el nombre en dos líneas, como ERP10 (solo en la cinta de Listados). */
const dos = (x: Boton): Boton => ({ ...x, dosLineas: true })
/** 19s · Con su icono macizo (maqueta 19s): solo en la pestaña donde se pone, sin tocar el botón de las demás. */
const mz = (x: Boton, macizo: IconoMacizo): Boton => ({ ...x, macizo })
/** Lo que ERP10 tiene y Sumied aún no: en su sitio, apagado. */
const apagado = (id: string, etiqueta: string, icono: IconoNucleo, extra: Partial<Boton> = {}): Boton => ({ id: `erp10.${id}`, etiqueta, icono, ruta: null, prefijos: [], apagado: true, ...extra })
const TESORERIA: Boton = { ...CONCILIAR, etiqueta: 'Tesorería', icono: 'tesoreria' }
const EXPEDIDAS: Boton = { ...EMITIDAS_ASIENTOS, etiqueta: 'Expedidas' }
// E5b · «Parámetros» abre la ventana «Parámetros de empresa» de ERP10 (antes abría Analítica). La página «Analítica» es
// suya: sus niveles se encienden y se nombran en Parámetros › Parametrización; al entrar por su dirección, se marca aquí.
const PARAMETROS = b('parametros', 'Parámetros', 'parametros', R.parametros, [R.parametros, R.analitica], { pestana: 'Parámetros de empresa' })
const PERIODOS: Boton = { ...EJERCICIO, etiqueta: 'Periodos contables' }
const SUBCUENTAS: Boton = { ...PLAN, etiqueta: 'Subcuentas' }
const IVA_RETENCION: Boton = { ...TABLAS, etiqueta: 'I.V.A. / retención' }
const TESORERIA_DEF: Boton = { ...CUENTAS_BANCO, id: 'tesoreriaDef', etiqueta: 'Tesorería', atajo: true }
const CLIENTES_PROVEEDORES: Boton = { ...TERCEROS, etiqueta: 'Clientes proveedores' }
const DIGITALIZACION: Boton = { ...DOCUMENTOS, id: 'digitalizacion', etiqueta: 'Digitalización', icono: 'digitalizacion', atajo: true }
const BUSQUEDA: Boton = { ...BUSCAR, etiqueta: 'Búsqueda' }
// E5a · Definiciones › Series: la ventana «Series de asientos» de ERP10 (antes, apagado).
const SERIES_ASIENTO = b('series', 'Series', 'asientoIs', R.seriesAsiento, [R.seriesAsiento], { pestana: 'Series de asientos' })

/**
 * Personal: las páginas de Laboral de hoy (esqueleto/productos.ts, una sola
 * lista), en grupos por su bloque («Tiempo», «Turnos»…; las de arriba, «Equipo»).
 */
const LABORAL = PRODUCTOS.find((p) => p.id === 'laboral')?.pestanas ?? []
const ICONO_BLOQUE: Record<string, IconoNucleo> = { Equipo: 'personas', Tiempo: 'tiempo', Turnos: 'calendario', Personas: 'personas', 'Llega pronto': 'calendario' }
function gruposDeLaboral(): Grupo[] {
  const grupos: Grupo[] = []
  for (const t of LABORAL) {
    const titulo = t.bloque ?? 'Equipo'
    let g = grupos.find((x) => x.titulo === titulo)
    if (!g) { g = { titulo, botones: [] }; grupos.push(g) }
    // Equipo (laboral a secas) es también la ficha de una persona (laboral/persona/:id).
    const prefijos = t.ruta === R.laboral ? [R.laboral] : t.prefijos
    g.botones.push({ id: `laboral.${t.id}`, etiqueta: t.etiqueta, icono: ICONO_BLOQUE[titulo] ?? 'personas', ruta: t.ruta, prefijos, pestana: t.etiqueta, ...(t.llega ? { llega: t.llega } : {}) })
  }
  return grupos
}

// ── AUT1 · Con régimen de estimación (autónomos), la cinta de Contabilidad de ERP10 para estimación (maqueta aprobada de
// autónomos, 12/12): Ficheros · Ingresos / Gastos · Importaciones · Listados · Favoritos. Sin plan de cuentas ni asientos.
// «Empresa», «Clientes» y «Proveedores» abren las pantallas de siempre (sin prefijos: su sitio sigue siendo el suyo).
const EST_EMPRESA: Boton = { ...TU_EMPRESA, id: 'est.empresa', etiqueta: 'Empresa', prefijos: [] }
const EST_CLIENTES: Boton = { ...CLIENTES, id: 'est.clientes', prefijos: [], ver: undefined }
const EST_PROVEEDORES: Boton = { ...PROVEEDORES, id: 'est.proveedores', prefijos: [], ver: undefined }
const EST_GRUPOS_ING = b('est.gruposIngresos', 'Ingresos', 'tablas', R.estGruposIngresos, undefined, { pestana: 'Grupos de ingresos' })
const EST_GRUPOS_GAS = b('est.gruposGastos', 'Gastos', 'tablas', R.estGruposGastos, undefined, { pestana: 'Grupos de gastos' })
const EST_EXPEDIDAS = b('est.expedidas', 'Facturas expedidas', 'emitidas', R.estExpedidas, undefined, { pestana: 'Introducción de facturas expedidas', dosLineas: true })
const EST_RECIBIDAS = b('est.recibidas', 'Facturas recibidas', 'recibidas', R.estRecibidas, undefined, { pestana: 'Introducción de facturas recibidas', dosLineas: true })
const EST_OTROS_ING = b('est.otrosIngresos', 'Otros ingresos', 'cobros', R.estOtrosIngresos, undefined, { pestana: 'Introducción de otros ingresos', dosLineas: true })
const EST_OTROS_GAS = b('est.otrosGastos', 'Otros gastos', 'pagos', R.estOtrosGastos, undefined, { pestana: 'Introducción de otros gastos', dosLineas: true })
// BAN1 · «Revisar el banco» (maqueta aprobada de autónomos, #banco): su grupo propio, Banco, en Ingresos / Gastos.
const EST_BANCO = b('est.banco', 'Revisar el banco', 'bancos', R.estBanco, undefined, { pestana: 'Revisar el banco', dosLineas: true })
// M130 · Obligaciones › Modelos › Pagos fraccionados (maqueta aprobada de autónomos, #130): el 130; el 131, apagado hasta su encargo.
const EST_MODELO_130 = b('est.modelo130', 'Modelo 130', 'impuestos', R.estModelo130, undefined, { pestana: 'Modelo 130' })
// IVA1 (17/12) · Obligaciones › Modelos › I.V.A. › «Modelo 303»: el MISMO 303 de sociedades (el trimestre y su IVA del periodo),
// que en un autónomo lee también sus libros de estimación (conta_impuesto_303_apuntes). Nada aparte (Julio, 17/12).
// Abre el Trimestre (la misma pantalla que Impuestos › Trimestre, que se queda como «su sitio»).
const EST_MODELO_303 = b('est.modelo303', 'Modelo 303', 'impuestos', `${R.impuestos}/trimestre?de=modelos`, [], { pestana: 'Modelo 303' })
const EST_LIBRO_ING = b('est.libroIngresos', 'Ingresos', 'emitidas', R.estLibroIngresos, undefined, { pestana: 'Libro de ingresos' })
const EST_LIBRO_GAS = b('est.libroGastos', 'Gastos', 'recibidas', R.estLibroGastos, undefined, { pestana: 'Libro de gastos' })
// BIE1 · Ficheros › Generales › «Inmovilizado» y Listados › Libros contables › «Bienes inversión» (maqueta aprobada de autónomos,
// #inmovilizado y #libro-bienes). El libro, además, se puede fijar en Favoritos (como en la maqueta).
const EST_INMOVILIZADO = b('est.inmovilizado', 'Inmovilizado', 'amortizacion', R.estInmovilizado, undefined, { pestana: 'Introducción de inmovilizado' })
const EST_LIBRO_BIENES = b('est.libroBienes', 'Bienes inversión', 'amortizacion', R.estLibroBienes, undefined, { pestana: 'Libro de bienes de inversión' })

export const MODULOS: Modulo[] = [
  {
    id: 'contabilidad', etiqueta: 'Contabilidad', letra: 'C', nombreErp10: 'Contabilidad', icono: 'contabilidad',
    // K13r · Las pestañas de ERP10, en su orden (maqueta 17d). Tesorería deja de ser pestaña: es un botón de Asientos.
    pestanas: [
      // AUT1 · Ficheros, solo con estimación (su sitio, el de ERP10: el primero).
      {
        id: 'ficheros', etiqueta: 'Ficheros', solo: 'estimacion', grupos: [
          { titulo: 'Empresas', botones: [mz(EST_EMPRESA, 'empresa')] },
          { titulo: 'Tablas', botones: [apagado('estParametros', 'Parámetros', 'parametros'), apagado('estIva', 'I.V.A. / retención', 'iva'), EST_GRUPOS_ING, EST_GRUPOS_GAS] },
          { titulo: 'Generales', botones: [EST_CLIENTES, EST_PROVEEDORES, EST_INMOVILIZADO, apagado('estBienes', 'Bienes usados', 'documentos'), apagado('estExistencias', 'Existencias', 'existencias')] },
        ],
      },
      {
        id: 'definiciones', etiqueta: 'Definiciones', solo: 'plan_general', grupos: [
          { titulo: 'Empresas', botones: [mz(TU_EMPRESA, 'empresa'), mz(PARAMETROS, 'parametros')] },
          { titulo: 'Tablas y ficheros', botones: [chico(mz(PERIODOS, 'periodos')), chico(mz(IVA_RETENCION, 'iva')), chico(mz(SERIES_ASIENTO, 'series')), chico(apagado('conceptos', 'Conceptos', 'conceptos', { macizo: 'conceptos' }))] },
          { titulo: 'Plan de cuentas', botones: [mz(SUBCUENTAS, 'subcuentas'), chico(mz(SITIO, 'sitio')), chico(mz(TESORERIA_DEF, 'tesoreria')), chico(apagado('existenciasDef', 'Existencias', 'existencias', { macizo: 'existencias' })),
            apagado('inmovilizadoDef', 'Inmovilizado', 'amortizacion', { macizo: 'inmovilizado' }), apagado('bienesDef', 'Bienes usados', 'documentos', { macizo: 'caja' })] },
          { titulo: 'Listados', botones: [mz(CLIENTES_PROVEEDORES, 'personas'), chico(mz(CLIENTES, 'persona')), chico(mz(PROVEEDORES, 'camion')), chico(mz(PLATAFORMAS, 'tienda')), chico(mz(SOCIOS, 'socios'))] },
          { titulo: 'Configuración', botones: [chico(apagado('gruposDef', 'Grupos 8 y 9', 'grupos', { macizo: 'grupos89' })), chico(apagado('predefinidosDef', 'Predefinidos', 'predefinidos', { macizo: 'predefinidos' })), chico(apagado('divisas', 'Divisas', 'divisas', { macizo: 'divisas' }))] },
        ],
      },
      {
        id: 'asientos', etiqueta: 'Asientos', solo: 'plan_general', grupos: [
          { titulo: 'Apuntes de diario', botones: [mz(ASIENTOS, 'asientos'), mz(EXPEDIDAS, 'expedidas'), mz(RECIBIDAS, 'recibidas'), mz(TESORERIA, 'tesoreria'),
            chico(apagado('predefinidos', 'Predefinidos', 'predefinidos', { macizo: 'predefinidos' })), chico(apagado('reparto', 'Reparto resultado', 'reparto', { macizo: 'reparto' })),
            chico(mz(VENTAS_DIA, 'ventas')), chico(mz(HECHO, 'hecho'))] },
          { titulo: 'Cierre y apertura', botones: [chico(apagado('grupos', 'Grupos 8 y 9', 'grupos', { macizo: 'grupos89' })), chico(apagado('existencias', 'Existencias', 'existencias', { macizo: 'existencias' })),
            chico(apagado('amortizacion', 'Amortización', 'amortizacion', { macizo: 'amortizacion' })), chico(apagado('asientoIs', 'Asiento IS', 'asientoIs', { macizo: 'asientois' })),
            chico(apagado('pyg', 'P. y G.', 'pyg', { macizo: 'pyg' })), chico(mz(CIERRE, 'cierre')), mz(APERTURA, 'apertura')] },
          { titulo: 'Utilidades', botones: [chico(apagado('borrado', 'Borrado', 'borrado', { macizo: 'borrado' })), chico(mz(BUSQUEDA, 'busqueda')), mz(DIGITALIZACION, 'digitalizacion')] },
        ],
      },
      // AUT1 · Ingresos / Gastos, solo con estimación (la introducción de facturas y de otros, como ERP10).
      {
        id: 'ingresos-gastos', etiqueta: 'Ingresos / Gastos', solo: 'estimacion', grupos: [
          { titulo: 'Facturas', botones: [EST_EXPEDIDAS, EST_RECIBIDAS] },
          { titulo: 'Sin factura', botones: [EST_OTROS_ING, EST_OTROS_GAS] },
          { titulo: 'Banco', botones: [EST_BANCO] },
          { titulo: 'Otras', botones: [apagado('estEstimacionVentas', 'Estimación de ventas', 'calendario'), apagado('estTrabajadores', 'Trabajadores', 'personas'), apagado('estBloqueo', 'Bloqueo de movimientos', 'cierre')] },
        ],
      },
      {
        id: 'importaciones', etiqueta: 'Importaciones', grupos: [
          // E4 · «Leídas por revisar» (la lista de recibidas) pasa a Listados › Generales, como «Facturas recibidas».
          { titulo: 'Documentos', botones: [DOCUMENTOS, ESPERAS] },
          { titulo: 'Bancos', botones: [EXTRACTO] },
          { titulo: 'Diez', botones: [DIEZ] },
          { titulo: 'ERP10', botones: [TRAER_ERP10, SALIDA_ERP10] },
          // R08 · La quincena de Catcher, que se subía entrando por la dirección: su botón, aquí también.
          { titulo: 'Repartidores', botones: [atajo(REPARTIDORES)] },
        ],
      },
      {
        id: 'listados', etiqueta: 'Listados', solo: 'plan_general', grupos: [
          // E4 (06/12, captura de Julio cinta_listados.png) · La cinta de Listados de ERP10, con sus nombres y su orden:
          // DIARIO (Detallado, Resumido) · GENERALES (I.V.A., Mayor, Sumas y saldos, Acumulados, Facturación, Retenciones,
          // Balance, P. y G., pequeños de dos en dos) · ESTADOS CONTABLES ABREVIADOS (Balance oficial, Balance detallado,
          // P. y G. oficial, P. y G. detallado, IGRPN, ECPN) · OTROS PLANES (Configuración, Impresión, Detallado) ·
          // LIBROS REGISTRO (E-Facturas expedidas, R-Facturas recibidas, Suplidos). Lo que Sumied aún no tiene, apagado.
          // Lo que Sumied tiene además, detrás de lo de ERP10, al final de Libros registro y en una columna de pequeños (para
          // que a 1366 quepa sin «Más»): «Facturas recibidas» (la lista, con su «por revisar») y «Formato AEAT».
          // E6p (Julio, 08/12) · Y al final, Analítica › «Análisis», que se ve siempre: si a 1366 no cabe todo, a «Más ▾»
          // pasan primero «Formato AEAT» y luego «Facturas recibidas», nunca «Análisis».
          // Balance y P. y G. de Generales son los listados con comparativas (por meses, trimestres, año y periodo
          // anterior); los de Estados contables, los modelos oficiales (la pantalla de Estados, en Oficial o Detallado).
          { titulo: 'Diario', botones: [DETALLADO, RESUMIDO] },
          { titulo: 'Generales', botones: [chico(IVA_LISTADO), chico(MAYOR), chico(SUMAS), chico(ACUMULADOS), chico(FACTURAS_EMITIDAS), chico(RETENCIONES),
            chico(BALANCE_LISTADO), chico(PYG_LISTADO)] },
          { titulo: 'Estados contables abreviados', botones: [dos(BALANCE_OFICIAL), dos(BALANCE_DETALLADO), dos(PYG_OFICIAL), dos(PYG_DETALLADO), apagado('igrpn', 'IGRPN', 'estados'), ECPN] },
          { titulo: 'Otros planes', botones: [apagado('otrosConfiguracion', 'Configuración', 'parametros'), apagado('otrosImpresion', 'Impresión', 'estados'), apagado('otrosDetallado', 'Detallado', 'diario')] },
          { titulo: 'Libros registro', botones: [dos(IVA), dos(IVA_RECIBIDAS), SUPLIDOS, antesAMas(chico(POR_REVISAR), 2), antesAMas(chico(AEAT), 1)] },
          { titulo: 'Analítica', botones: [ANALISIS] },
        ],
      },
      {
        // E1 (maqueta 18e1) · Los grupos de ERP10, en su orden; lo que Sumied aún no tiene, apagado. Detrás, lo de Sumied que ya
        // estaba aquí (el cierre y los bancos, K13r), para no perderlo.
        id: 'utilidades', etiqueta: 'Utilidades', solo: 'plan_general', grupos: [
          { titulo: 'Gráficas', botones: [apagado('graficas', 'Gráficas', 'estados')] },
          { titulo: 'Conciliación', botones: [{ ...CONCILIAR, id: 'conciliacion', etiqueta: 'Conciliación', atajo: true }, apagado('punteo', 'Punteo', 'hecho')] },
          { titulo: 'Procesos entre contabilidades', botones: [apagado('traspasos', 'Traspasos', 'documentos'), apagado('consolidacion', 'Consolidación', 'documentos')] },
          { titulo: 'Generales', botones: [chico(apagado('renumerar', 'Renumerar', 'asientos')), chico(apagado('errores', 'Búsqueda de errores', 'buscar')),
            chico(apagado('duplicadas', 'Facturas duplicadas', 'recibidas')), chico(apagado('cambioSubcuentas', 'Cambio de subcuentas', 'asientos')),
            chico(apagado('bloquear', 'Bloquear movimientos', 'cierre'))] },
          { titulo: 'Cierre', botones: [EJERCICIOS, CERRAR_MES] },
          { titulo: 'Bancos', botones: [SIN_JUSTIFICANTE, BANCOS, atajo(EXTRACTO), CONCILIADOS, CUENTAS_BANCO, PRESTAMOS, REGLAS, CONEXION] },
        ],
      },
      // AUT1 · Listados con estimación: los libros contables de ERP10 (Ingresos y Gastos; lo demás, apagado hasta que esté).
      {
        id: 'listados-estimacion', etiqueta: 'Listados', solo: 'estimacion', grupos: [
          { titulo: 'Libros contables', botones: [apagado('estLibroIva', 'I.V.A.', 'iva'), EST_LIBRO_ING, EST_LIBRO_GAS, EST_LIBRO_BIENES, apagado('estCuentaResultados', 'Cuenta resultados', 'pyg')] },
          { titulo: 'Libros registro', botones: [apagado('estVentasIngresos', 'Ventas e ingresos', 'emitidas'), apagado('estComprasGastos', 'Compras y gastos', 'recibidas'), apagado('estSuplidos', 'Suplidos', 'documentos')] },
        ],
      },
      { id: 'financiera', etiqueta: 'Financiera', solo: 'plan_general', grupos: [{ titulo: 'Financiera', botones: [apagado('financiera', 'Análisis financiero', 'estados')] }] },
      { id: 'mercantil', etiqueta: 'R.Mercantil', solo: 'plan_general', grupos: [{ titulo: 'Registro Mercantil', botones: [ANUALES] }] },
      { id: 'sociedades', etiqueta: 'Impuesto Sociedades', solo: 'plan_general', interruptor: 'conta_impuestos', grupos: [{ titulo: 'Impuesto de sociedades', botones: [atajo(SOCIEDADES)] }] },
      // Los favoritos de la persona: los pone el marco (MarcoNucleo, de sus preferencias).
      { id: 'favoritos', etiqueta: 'Favoritos', grupos: [{ titulo: 'Favoritos', botones: [apagado('sinFavoritos', 'Sin favoritos', 'buscar', { chico: true })] }] },
    ],
  },
  {
    id: 'facturacion', etiqueta: 'Facturación', letra: 'F', nombreErp10: 'Facturación', icono: 'facturacion',
    pestanas: [
      // E1 · Sin recibidas ni emitidas: lo contable entra por C (Asientos › Recibidas y Expedidas). F se audita aparte.
      // E9b · «Recibos y cobros» delante: es la pantalla del cobro del mes de la gestoría (solo con gestoría).
      { id: 'ventas', etiqueta: 'Ventas', grupos: [{ titulo: 'Ventas', botones: [RECIBOS_COBROS, COBROS, LIQUIDACIONES, atajo(VENTAS_DIA)] }] },
      { id: 'compras', etiqueta: 'Compras', grupos: [{ titulo: 'Compras', botones: [MIRAR, PAGOS, REPARTIDORES] }] },
    ],
  },
  {
    // M130 · Con estimación, el módulo sale aunque la cuenta no tenga encendidos los impuestos: el 130 es de los libros
    // (pestaña Modelos, como la maqueta aprobada). Las pestañas de Impuestos siguen con su interruptor.
    id: 'impuestos', etiqueta: 'Impuestos', letra: 'O', nombreErp10: 'Obligaciones', icono: 'impuestos', interruptor: 'conta_impuestos', oSi: 'estimacion',
    pestanas: [
      {
        id: 'modelos', etiqueta: 'Modelos', solo: 'estimacion', grupos: [
          { titulo: 'Pagos fraccionados', botones: [EST_MODELO_130, apagado('estModelo131', 'Modelo 131', 'impuestos')] },
          { titulo: 'I.V.A.', botones: [EST_MODELO_303, apagado('estModelo390', 'Modelo 390', 'impuestos')] },
        ],
      },
      { id: 'impuestos', etiqueta: 'Impuestos', interruptor: 'conta_impuestos', grupos: [{ titulo: 'Impuestos', botones: [CALENDARIO, TRIMESTRE, PRESENTADOS, SOCIEDADES, CERTIFICADOS] }] },
    ],
  },
  {
    id: 'personal', etiqueta: 'Personal', letra: 'L', nombreErp10: 'Laboral', icono: 'personal', interruptor: 'conta_laboral',
    // Una pestaña por bloque de Laboral (Equipo, Tiempo, Turnos, Personas, Llega pronto): en una sola, sus 24 páginas no caben.
    pestanas: gruposDeLaboral().map((g) => ({ id: `laboral-${g.titulo.toLowerCase().replace(/\s+/g, '-')}`, etiqueta: g.titulo, grupos: [g] })),
  },
  {
    // A01 · La cinta de Administración de ERP10 (capturas del 05/12, maqueta 18a1). Funcionan «Importación empresa» (A01) y
    // «Eliminar empresa» (A02), solo de un despacho (asesoría o gestoría), y «Configuración» y «Usuarios» (usuarios y entrada,
    // 05/12 y 06/12, para toda cuenta); lo demás, apagado. Permisos (05/12, #995): encendidos los cuatro de «Control de accesos».
    id: 'administracion', etiqueta: 'Administración', letra: 'A', nombreErp10: 'Administración', icono: 'despacho',
    pestanas: [{
      id: 'administracion', etiqueta: 'Administración', grupos: [
        { titulo: 'Configuración', botones: [CONFIGURACION_APP] },
        { titulo: 'Control de accesos', botones: [USUARIOS, INFORME_ACCESOS, PERMISOS_USUARIO, PERMISOS_MODULO] },
        { titulo: 'Utilidades empresas', botones: [apagado('exportacionEmpresa', 'Exportación empresa', 'extracto'), IMPORTACION_EMPRESA, ELIMINAR_EMPRESA, apagado('certificadosDigitales', 'Certificados digitales', 'certificados')] },
        { titulo: 'Otras utilidades', botones: [apagado('asistenciaRemota', 'Asistencia remota', 'utilidades'), apagado('copiaSeguridad', 'Copia de seguridad', 'documentos'), apagado('procesarEmpresa', 'Procesar empresa', 'parametros')] },
      ],
    }],
  },
  {
    id: 'despacho', etiqueta: 'Despacho', letra: 'D', nombreErp10: 'Despacho', icono: 'despacho', soloAlguna: ['asesoria', 'gestoria'],
    // E7a · La primera pestaña, «Despacho», con sus Empresas (maqueta E7, estado 3).
    pestanas: [{ id: 'despacho', etiqueta: 'Despacho', grupos: [{ titulo: 'Empresas', botones: [EMPRESAS_DESPACHO] }, { titulo: 'Certificados', botones: [CERTIFICADOS_DESPACHO] }] }, { id: 'clientes', etiqueta: 'Clientes', grupos: [{ titulo: 'Asesoría', botones: [DESPACHO] }, { titulo: 'Gestoría', botones: [INICIO_GESTORIA, CUOTAS, FACTURAR_MES, FACTURAS_MES, TARIFAS] }] }],
  },
  {
    // CRM07 (Julio, 12/12) · El CRM, solo para quien lo tiene encendido en su perfil (crm/menu.ts); su nombre, de MARCA_CRM.
    // Las mismas páginas que en la barra de hoy (esqueleto/productos.ts), una sola lista.
    id: 'crm', etiqueta: MARCA_CRM.nombre, letra: MARCA_CRM.letra, nombreErp10: MARCA_CRM.nombre, icono: 'clientes', soloAlguna: ['crm'],
    pestanas: [{
      id: 'crm', etiqueta: MARCA_CRM.nombre, grupos: [{
        titulo: MARCA_CRM.nombre,
        botones: PAGINAS_CRM_EN_MENU.map((x) => b(`crm.${x.id}`, x.etiqueta, 'clientes', x.ruta, x.prefijos, { pestana: `${MARCA_CRM.nombre} · ${x.etiqueta}`, ...(x.exacto ? { exacto: true } : {}) })),
      }],
    }],
  },
  {
    // Renta P1 · «Renta», solo para quien lo tiene encendido en su perfil (renta/menu.ts).
    id: 'renta', etiqueta: MARCA_RENTA.nombre, letra: MARCA_RENTA.letra, nombreErp10: MARCA_RENTA.nombre, icono: 'impuestos', soloAlguna: ['renta'],
    pestanas: [{
      id: 'renta', etiqueta: MARCA_RENTA.nombre, grupos: [{
        titulo: MARCA_RENTA.nombre,
        botones: PAGINAS_RENTA.map((x) => b(`renta.${x.id}`, x.etiqueta, 'impuestos', x.ruta, x.prefijos, { pestana: `${MARCA_RENTA.nombre} · ${x.etiqueta}`, ...(x.exacto ? { exacto: true } : {}) })),
      }],
    }],
  },
]

/**
 * K13r · La barra de la izquierda de ERP10 (maqueta 17d), con su letra y su nombre: A Administración, D Despacho, L Laboral,
 * C Contabilidad, F Facturación, O Obligaciones y S Servicios. A y S aún no tienen módulo en Sumied: salen como en ERP10,
 * apagadas (Julio, 05/12, opción A).
 */
export const LETRAS: { letra: string; nombre: string; modulo: IdModulo | null; soloSiSale?: boolean }[] = [
  { letra: 'A', nombre: 'Administración', modulo: 'administracion' },
  { letra: 'D', nombre: 'Despacho', modulo: 'despacho' },
  { letra: 'L', nombre: 'Laboral', modulo: 'personal' },
  { letra: 'C', nombre: 'Contabilidad', modulo: 'contabilidad' },
  { letra: 'F', nombre: 'Facturación', modulo: 'facturacion' },
  { letra: 'O', nombre: 'Obligaciones', modulo: 'impuestos' },
  { letra: 'S', nombre: 'Servicios', modulo: null },
  // CRM07 · No es de ERP10: sale solo a quien lo tiene encendido (soloSiSale), nunca apagado como A o S.
  { letra: MARCA_CRM.letra, nombre: MARCA_CRM.nombre, modulo: 'crm', soloSiSale: true },
  // Renta P1 · Igual: solo a quien lo tiene encendido.
  { letra: MARCA_RENTA.letra, nombre: MARCA_RENTA.nombre, modulo: 'renta', soloSiSale: true },
]

// ── El menú de la persona (decisión 5) ─────────────────────────────────

export interface EntradaPersona { id: string; etiqueta: string; ruta: string; prefijos: string[]; hueco?: boolean; solo?: Condicion }

/** Ajustes (las entradas de su índice, menos las que son de Definiciones) y Novedades. */
// K03 (respuesta K02 · 2, arreglo 2): Ajustes trae las MISMAS entradas que el apartado Ajustes de
// hoy (esqueleto/productos.ts, PAGINAS_AJUSTES): todas las del índice menos las que viven en
// Contabilidad › Definiciones desde el S02 (el plan, las tablas y la numeración). «Tu empresa» y
// «Ejercicio» están aquí Y en Definiciones › Empresa (decisión 5: además, no en vez de).
// «Certificados y accesos» es un hueco («llega…»): como hoy, no sale en el producto vendido solo.
// «Ventas por día» (R06), solo con su interruptor, como en el índice de hoy (la condición «tpv»).
const DE_DEFINICIONES = new Set(['plan', 'tablas', 'numeracion'])
export const MENU_PERSONA: EntradaPersona[] = [
  ...INDICE_AJUSTES.flatMap((g) => g.entradas)
    .filter((e) => !DE_DEFINICIONES.has(e.id))
    .map((e): EntradaPersona => ({ id: `ajustes.${e.id}`, etiqueta: e.etiqueta, ruta: e.ruta, prefijos: [e.ruta], hueco: !!e.hueco, ...(e.soloDemo ? { solo: 'demo' as const } : {}), ...(e.soloVentasPorDia ? { solo: 'tpv' as const } : {}) })),
  { id: 'novedades', etiqueta: 'Novedades', ruta: R.novedades, prefijos: [R.novedades] },
]

// ── Qué sale ─────────────────────────────────────────────────────────────

export interface Opciones { produccion?: boolean }

export function moduloVisible(m: Modulo, ctx: Contexto): boolean {
  if (m.interruptor && !ctx.interruptores.has(m.interruptor) && !(m.oSi && cumple(m.oSi, ctx))) return false
  return !m.soloAlguna || m.soloAlguna.some((c) => cumple(c, ctx))
}

export function botonVisible(x: Boton, ctx: Contexto, o: Opciones = {}): boolean {
  if (x.pruebas && o.produccion) return false
  if (x.interruptor && !ctx.interruptores.has(x.interruptor)) return false
  if (x.soloAlguna && !x.soloAlguna.some((c) => cumple(c, ctx))) return false
  return cumple(x.solo, ctx)
}

/** Las pestañas de la cinta de un módulo que salen, con sus grupos y botones ya filtrados; lo vacío, fuera. */
export function cintaVisible(m: Modulo, ctx: Contexto, o: Opciones = {}): PestanaCinta[] {
  return m.pestanas
    .filter((p) => (!p.interruptor || ctx.interruptores.has(p.interruptor)) && cumple(p.solo, ctx))
    .map((p) => ({ ...p, grupos: p.grupos.map((g) => ({ ...g, botones: g.botones.filter((x) => botonVisible(x, ctx, o)) })).filter((g) => g.botones.length > 0) }))
    .filter((p) => p.grupos.length > 0)
}

export const modulosVisibles = (ctx: Contexto): Modulo[] => MODULOS.filter((m) => moduloVisible(m, ctx))

export const menuPersonaVisible = (ctx: Contexto): EntradaPersona[] => MENU_PERSONA.filter((e) => cumple(e.solo, ctx) && !(e.hueco && ctx.solo))

// ── Dónde está una dirección ────────────────────────────────────────────

export type Sitio =
  | { tipo: 'inicio' }
  | { tipo: 'cinta'; modulo: Modulo; pestana: PestanaCinta; boton: Boton }
  | { tipo: 'persona'; entrada: EntradaPersona }

const casa = (rel: string, prefijo: string) => rel === prefijo || rel.startsWith(`${prefijo}/`)

/**
 * El sitio de una dirección relativa al módulo («documentos/recibidas/x»): el
 * del prefijo más largo, mirando TODOS los botones (también los que no salen:
 * una dirección es de su sitio aunque esta empresa no lo vea). Sin `modulo`,
 * los atajos no cuentan; con él, un atajo de ese módulo gana a su sitio de
 * verdad si es igual de largo (la persona se queda donde estaba).
 */
export function sitioDe(rel: string, search = '', modulo: IdModulo | null = null): Sitio | null {
  const limpia = rel.split(/[?#]/)[0].replace(/^\/+|\/+$/g, '')
  if (limpia === '' || casa(limpia, R.inicio) && !casa(limpia, R.puerta)) return { tipo: 'inicio' }
  const ver = new URLSearchParams(search).get('ver')
  let mejor: { sitio: Sitio; largo: number } | null = null
  for (const m of MODULOS) {
    for (const p of m.pestanas) {
      for (const g of p.grupos) {
        for (const x of g.botones) {
          if (x.atajo && m.id !== modulo) continue
          for (const pre of x.prefijos) {
            if (!casa(limpia, pre)) continue
            if (x.ver && (x.ver !== ver || limpia !== pre)) continue
            if (x.exacto && limpia !== pre) continue
            const largo = pre.length + (x.ver || x.exacto ? 0.5 : 0) + (x.atajo ? 0.25 : 0)
            if (!mejor || largo > mejor.largo) mejor = { sitio: { tipo: 'cinta', modulo: m, pestana: p, boton: x }, largo }
          }
        }
      }
    }
  }
  for (const e of MENU_PERSONA) {
    for (const pre of e.prefijos) {
      if (casa(limpia, pre) && (!mejor || pre.length > mejor.largo)) mejor = { sitio: { tipo: 'persona', entrada: e }, largo: pre.length }
    }
  }
  return mejor?.sitio ?? null
}

/** El nombre de la pestaña de trabajo de una dirección. */
export function nombreDePestana(s: Sitio | null): string {
  if (!s) return 'Sumied'
  if (s.tipo === 'inicio') return 'Inicio'
  if (s.tipo === 'persona') return s.entrada.etiqueta
  return s.boton.pestana ?? s.boton.etiqueta
}

/** Todos los botones del mapa, una vez cada uno (sin atajos). */
export const TODOS_LOS_BOTONES: Boton[] = MODULOS.flatMap((m) => m.pestanas.flatMap((p) => p.grupos.flatMap((g) => g.botones.filter((x) => !x.atajo))))
