// supabase/functions/_shared/erp10Inventario.ts
//
// IMP2 (13/12) · QUÉ ES CADA TABLA DE LA EXPORTACIÓN DE ERP10 Y QUÉ HACE SUMIED CON ELLA. «Todo» quiere decir que ninguna
// tabla con datos del cliente se queda sin explicar: al importar, cada tabla con filas sale en la comprobación con lo que
// es y si ha entrado; la que Sumied no trae dice por qué, y la que no está aquí sale «sin clasificar», en rojo.
// Las dos muestras del 05/12 (SDMEST 109 tablas, SDMCON 246) y los nombres de columna, leídos solo en el espacio de
// trabajo. Lo que no se ha visto con datos lo dice «sin medir». Puro: lo prueba tests/conta/imp2/inventario.test.ts.

export type Estado =
  | 'trae'        // ya la traía «Importación empresa» (A01)
  | 'trae_imp2'   // la trae desde este encargo
  | 'trae_bie1'   // BIE1 (14/12): la trae desde el BIE1; la comprobación mira sus filas y su cifra contra Sumied
  | 'config'      // configuración o catálogo de ERP10: Sumied tiene el suyo (se dice, no se copia)
  | 'declaracion' // un modelo ya presentado o su cálculo: Sumied calcula y presenta los suyos
  | 'no'          // datos del cliente que Sumied aún no trae: en rojo si tiene filas, con su porqué

export interface Entrada { que: string; estado: Estado; porque?: string }

const NO_FACTURAS_SOC = 'el registro de facturas de una sociedad aún no se trae; sus asientos sí entran'
const NO_INMOV = 'Sumied aún no tiene fichas de inmovilizado de una sociedad; su amortización está en los asientos'
const NO_IVA_BIENES = 'Sumied aún no lleva la regularización del I.V.A. de los bienes de inversión (las fichas sí entran: Inmovilizado)'
const NO_NOMINAS = 'Sumied no lleva las nóminas aquí; van en sus asientos (sociedad) o en los gastos de sueldos y seguridad social (autónomo)'
// BIE1 (14/12) · Las cuatro tablas de estimación que faltaban («No podemos dejar nada de lo que hay en ERP10 sin traspasar»).
const MODELOS = 'Sumied hace y presenta los suyos; lo ya presentado está en la sede de Hacienda'

/** Estimación (E<código>nnn). */
export const INVENTARIO_ESTIMACION: Record<string, Entrada> = {
  '001': { que: 'Datos del programa y de su archivo de documentos', estado: 'config', porque: 'son de la instalación de ERP10, no del cliente' },
  '002': { que: 'Actividades (número, epígrafe, fechas, grupos por defecto)', estado: 'trae_imp2' },
  '003': { que: 'Comuneros o partícipes (entidad en atribución)', estado: 'no', porque: 'Sumied aún no lleva el reparto entre comuneros' },
  '004': { que: 'Grupos de gastos (01–29)', estado: 'config', porque: 'ya están en Sumied: son los mismos grupos' },
  '005': { que: 'Grupos de ingresos (01–09)', estado: 'config', porque: 'ya están en Sumied: son los mismos grupos' },
  '006': { que: 'El titular (nombre, N.I.F., domicilio, banco)', estado: 'trae' },
  '008': { que: 'Tabla auxiliar de la empresa (código y nombre)', estado: 'config', porque: 'tabla interna de ERP10' },
  '009': { que: 'Facturas emitidas', estado: 'trae_imp2' },
  '010': { que: 'Facturas recibidas', estado: 'trae_imp2' },
  '011': { que: 'Clientes (formato antiguo)', estado: 'trae_imp2' },
  '012': { que: 'Proveedores (formato antiguo)', estado: 'trae_imp2' },
  // FIX2 (14/12) · No eran «meses cerrados»: es la cabecera de la pantalla de personal (la 018 son sus líneas, con la misma clave).
  '013': { que: 'Meses abiertos en la pantalla de personal, por actividad (cabecera de la 018)', estado: 'trae_bie1', porque: 'con el personal de cada mes' },
  '016': { que: 'Bienes de inversión (inmovilizado del autónomo)', estado: 'trae_bie1', porque: 'en Inmovilizado y en el libro de bienes de inversión' },
  '017': { que: 'Amortización de cada bien de inversión por año', estado: 'trae_bie1', porque: 'con cada bien; los años pasados, como en ERP10' },
  '018': { que: 'Personal por mes y actividad (sueldos, Seguridad Social)', estado: 'trae_bie1', porque: 'en el libro de gastos, con los grupos de personal' },
  '019': { que: 'Otros gastos (sin factura)', estado: 'trae_imp2' },
  '023': { que: 'Existencias por mes y actividad', estado: 'no', porque: 'Sumied lleva las existencias inicial y final del año (EXI1, en Ajustes del 130); la variación va al libro el 31/12 (grupo 02 de gastos o 09 de ingresos). No las apuntes también como otros gastos o ingresos de esos grupos' },
  '024': { que: 'Otros ingresos (sin factura)', estado: 'trae_imp2' },
  '027': { que: 'Bancos', estado: 'trae' },
  '038': { que: 'Tipos de I.V.A. y retención por tramos de fechas', estado: 'config', porque: 'Sumied ya tiene los tipos de I.V.A. y de retención' },
  '039': { que: 'Tabla auxiliar (código, número, nombre)', estado: 'config', porque: 'tabla interna de ERP10' },
  '040': { que: 'Pagos y cobros de los documentos (fecha, medio, importe)', estado: 'trae_imp2', porque: 'los pagos de otros gastos ponen su fecha de pago; los de otro tipo aún no se conocen: se cuentan y no se aplican' },
  '048': { que: 'Bienes de inversión a efectos de I.V.A. (compra, venta, regularización)', estado: 'no', porque: NO_IVA_BIENES },
  '049': { que: 'Regularizaciones de cada bien de inversión', estado: 'no', porque: NO_IVA_BIENES },
  '054': { que: 'Resumen por actividad y año', estado: 'declaracion', porque: 'lo calcula Sumied de los libros' },
  '055': { que: 'Resumen trimestral por actividad (base, I.V.A., retención)', estado: 'declaracion', porque: 'lo calcula Sumied de los libros' },
  '086': { que: 'Apuntes sueltos por actividad (concepto, importe, fecha, proveedor)', estado: 'no', porque: 'aún no se había visto con datos: mírala en ERP10' },
  '087': { que: 'Prorrata por actividad y año', estado: 'config', porque: 'tabla interna de ERP10' },
  '092': { que: 'Meses de cada actividad y año', estado: 'trae_bie1', porque: 'con cada actividad' },
  '111': { que: 'Clientes', estado: 'trae_imp2' },
  '112': { que: 'Proveedores', estado: 'trae' },
  '144': { que: 'Agenda y tareas', estado: 'config', porque: 'la agenda de ERP10 no es contabilidad del cliente' },
  '271': { que: 'Facturas hechas con el facturador de ERP10 (cabecera)', estado: 'no', porque: 'la factura sí entra en el libro de ingresos; el documento del facturador no' },
  '272': { que: 'Facturas del facturador de ERP10 (I.V.A.)', estado: 'no', porque: 'la factura sí entra en el libro de ingresos' },
  '273': { que: 'Facturas del facturador de ERP10 (cobros)', estado: 'no', porque: 'la factura sí entra en el libro de ingresos' },
  '699': { que: 'Versión de la base de ERP10', estado: 'config', porque: 'es la versión del programa' },
}

/** Contabilidad (C<código>nnn). */
export const INVENTARIO_CONTABILIDAD: Record<string, Entrada> = {
  '001': { que: 'Grupos del plan (empresa)', estado: 'config', porque: 'Sumied tiene su plan' },
  '002': { que: 'Subgrupos del plan (empresa)', estado: 'config', porque: 'Sumied tiene su plan' },
  '003': { que: 'Cuentas del plan (empresa)', estado: 'config', porque: 'Sumied tiene su plan' },
  '004': { que: 'Diarios o conceptos (código, nombre)', estado: 'config', porque: 'tabla de ERP10' },
  '005': { que: 'Subcuentas (formato antiguo)', estado: 'trae' },
  '006': { que: 'Facturas: cabecera con su I.V.A. (registro de facturas)', estado: 'no', porque: NO_FACTURAS_SOC },
  '007': { que: 'Asientos (líneas)', estado: 'trae' },
  '009': { que: 'Asientos predefinidos o contrapartidas por tipo', estado: 'config', porque: 'plantillas de ERP10' },
  '011': { que: 'Nóminas contabilizadas por mes', estado: 'no', porque: NO_NOMINAS },
  '012': { que: 'Datos de la empresa y parámetros (dígitos, I.V.A. por defecto)', estado: 'trae' },
  '016': { que: 'Existencias por subcuenta y mes', estado: 'no', porque: 'las existencias van en los asientos' },
  '019': { que: 'Tabla auxiliar (código, nombre)', estado: 'config', porque: 'tabla de ERP10' },
  '020': { que: 'Ejercicios', estado: 'trae' },
  '021': { que: 'Saldos por periodo', estado: 'declaracion', porque: 'los saca Sumied de los asientos' },
  '022': { que: 'Saldos por periodo', estado: 'declaracion', porque: 'los saca Sumied de los asientos' },
  '023': { que: 'Saldos por periodo', estado: 'declaracion', porque: 'los saca Sumied de los asientos' },
  '024': { que: 'Saldos inicial y final por ejercicio', estado: 'declaracion', porque: 'los saca Sumied de los asientos' },
  '025': { que: 'Analítica de las líneas de asiento', estado: 'no', porque: 'la analítica de ERP10 aún no se trae' },
  '027': { que: 'Cartera: vencimientos de cobro y pago', estado: 'no', porque: NO_FACTURAS_SOC },
  '031': { que: 'Movimientos de caja o banco por subcuenta', estado: 'no', porque: 'los movimientos llegan por la conexión del banco' },
  '033': { que: 'Administradores y representantes', estado: 'config', porque: 'van en la ficha de la sociedad a mano' },
  '042': { que: 'Extractos del banco (movimientos)', estado: 'no', porque: 'los movimientos llegan por la conexión del banco de Sumied' },
  '049': { que: 'Actividades (epígrafe, CNAE, fechas)', estado: 'trae_imp2' },
  '051': { que: 'Inmovilizado (fichas)', estado: 'no', porque: NO_INMOV },
  '052': { que: 'Amortización del inmovilizado por año', estado: 'no', porque: NO_INMOV },
  '053': { que: 'Tipos de inmovilizado', estado: 'config', porque: NO_INMOV },
  '055': { que: 'Inmovilizado (formato antiguo)', estado: 'no', porque: NO_INMOV },
  '057': { que: 'Amortización fiscal por año', estado: 'no', porque: NO_INMOV },
  '067': { que: 'Series de facturas', estado: 'config', porque: 'Sumied tiene sus series' },
  '076': { que: 'Cobros y pagos de las facturas (y su SII)', estado: 'no', porque: NO_FACTURAS_SOC },
  '100': { que: 'Cierre del ejercicio (resultado y su reparto)', estado: 'no', porque: 'el cierre está en los asientos de cierre y apertura, que sí entran' },
  '112': { que: 'Datos fiscales de cada factura (SII, Verifactu)', estado: 'no', porque: NO_FACTURAS_SOC },
  '371': { que: 'Trabajadores (nóminas)', estado: 'no', porque: NO_NOMINAS },
  '372': { que: 'Nóminas por trabajador y mes', estado: 'no', porque: NO_NOMINAS },
  '401': { que: 'Tipos de I.V.A.', estado: 'config', porque: 'Sumied tiene sus tipos' },
  '411': { que: 'Grupos del plan general', estado: 'config', porque: 'Sumied tiene su plan' },
  '412': { que: 'Subgrupos del plan general', estado: 'config', porque: 'Sumied tiene su plan' },
  '413': { que: 'Cuentas del plan general', estado: 'config', porque: 'Sumied tiene su plan' },
  '415': { que: 'Subcuentas (terceros incluidos)', estado: 'trae' },
  '449': { que: 'Cuentas del plan (plantilla)', estado: 'config', porque: 'Sumied tiene su plan' },
  '527': { que: 'Bancos', estado: 'trae' },
  '699': { que: 'Versión de la base de ERP10', estado: 'config', porque: 'es la versión del programa' },
}

/** Una tabla sin entrada: por sus columnas, si es un modelo o la agenda; si no, sin clasificar. */
export function clasificarPorColumnas(columnas: readonly string[]): Entrada | null {
  const c = new Set(columnas)
  if ([...c].some((x) => /^CAS\d+$/.test(x)) || c.has('TIPDEC') || c.has('CSV') || c.has('NUMDEC') || c.has('NOMCAS') || c.has('ESTSII')) {
    return { que: 'Un modelo de Hacienda (casillas, envío o SII)', estado: 'declaracion', porque: MODELOS }
  }
  if (c.has('TASKCO') || c.has('FNTTIT')) return { que: 'Agenda o tareas', estado: 'config', porque: 'la agenda de ERP10 no es contabilidad del cliente' }
  return null
}

export interface TablaExplicada { tabla: string; filas: number; que: string; estado: Estado | 'sin_clasificar'; porque: string | null; rojo: boolean }

/** Cada tabla CON FILAS del .SDB, con lo que es y lo que hace Sumied. Rojo: datos del cliente que no entran, o sin clasificar. */
export function explicarTablas(prefijo: string, aplicacion: 'contabilidad' | 'estimacion', tablas: readonly { nombre: string; filas: number; columnas: string[] }[]): TablaExplicada[] {
  const mapa = aplicacion === 'estimacion' ? INVENTARIO_ESTIMACION : INVENTARIO_CONTABILIDAD
  return tablas.filter((t) => t.filas > 0 && t.nombre.startsWith(prefijo)).map((t) => {
    const n = t.nombre.slice(prefijo.length)
    const e = mapa[n] ?? clasificarPorColumnas(t.columnas)
    if (!e) return { tabla: n, filas: t.filas, que: 'Sin clasificar', estado: 'sin_clasificar' as const, porque: 'no se había visto con datos: no se trae; mírala en ERP10', rojo: true }
    return { tabla: n, filas: t.filas, que: e.que, estado: e.estado, porque: e.porque ?? null, rojo: e.estado === 'no' }
  }).sort((a, b) => a.tabla.localeCompare(b.tabla))
}
