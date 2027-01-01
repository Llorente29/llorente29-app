// src/modules/conta/nucleo/listado/opciones.ts
//
// E4 (06/12) · Los «Datos del informe» de cada listado, como sus ventanas de ERP10 (capturas de Julio del 06/12:
// libro_mayor, sumas_y_saldos, diario_detallado, diario_resumido, libro_iva). Cada listado trae TODAS las opciones de su
// ventana de ERP10, en sus grupos y con sus nombres («Datos del informe», «Filtrado de datos», «Configuración del
// informe», «Niveles de agrupación», «Opciones del listado», «Otros datos»); lo que Sumied aún no hace sale en su sitio,
// apagado, con «Aún no está en Sumied» (regla 7: nunca se quita). Además, lo que Julio pidió (06/12): las comparativas en
// P. y G., Balance y Sumas y saldos (por meses, por trimestres, contra el año anterior y contra el periodo anterior, con
// la diferencia en € y en %), «que nadie se quede sin opciones».
//
// Las fechas y las cuentas (Fecha inicial/final, Subcuenta inicial/final) van en la fila de datos del molde (17/11),
// siempre a la vista; el resto, en el panel plegable. Núcleo puro: sin React. Lo prueba
// tests/unit/modules/conta/e4/opciones.test.ts.

import type { QueListado } from './arbol'

export type ValorOpcion = string | boolean
export type ValoresOpciones = Record<string, ValorOpcion>

export interface Eleccion { valor: string; texto: string; aun?: boolean }

export interface Opcion {
  id: string
  /** El nombre de ERP10. */
  etiqueta: string
  tipo: 'casilla' | 'lista' | 'texto' | 'fecha' | 'numero' | 'cuenta'
  elecciones?: Eleccion[]
  /** Lo que ERP10 tiene y Sumied aún no: se ve, apagado, con «Aún no está en Sumied». */
  aun?: boolean
  /** Solo cambia la hoja impresa (PDF, impresora): la pantalla sigue igual. */
  impresion?: boolean
  /** Lo que Sumied añade (no está en la ventana de ERP10): se dice. */
  mejora?: boolean
  /** Una frase de ayuda, en palabras de la calle. */
  ayuda?: string
  /** E4c · Fijo, en gris, como en ERP10 (se ve, no se cambia: «Tipo de libro registro» del libro de requerimientos). */
  fijo?: boolean
}

export interface GrupoOpciones { titulo: string; opciones: Opcion[] }

export const AUN = 'Aún no está en Sumied'

const TAMANOS: Eleccion[] = ['7', '8', '9', '10'].map((n) => ({ valor: n, texto: `${n} px` }))
const ACTIVIDAD: Opcion = { id: 'actividad', etiqueta: 'Actividad', tipo: 'texto', aun: true }
const titulo: Opcion = { id: 'titulo', etiqueta: 'Título', tipo: 'texto', impresion: true }
const fechaListado: Opcion = { id: 'fechaListado', etiqueta: 'Fecha listado', tipo: 'fecha', impresion: true }
const primeraPagina: Opcion = { id: 'primeraPagina', etiqueta: '1ª página', tipo: 'numero', impresion: true }
const tamano: Opcion = { id: 'tamano', etiqueta: 'Tamaño letra', tipo: 'lista', elecciones: TAMANOS, impresion: true }
const repetirCabecera: Opcion = { id: 'repetirCabecera', etiqueta: 'Repetir cabecera', tipo: 'casilla', impresion: true, ayuda: 'Los títulos de las columnas en cada página (si no, solo en la primera).' }
const serie: Opcion = { id: 'serie', etiqueta: 'Serie', tipo: 'texto', ayuda: 'Solo los asientos de esa serie (vacío: todas).' }

/** E4 · Las comparativas que pidió Julio (06/12): en Sumas y saldos, Balance y P. y G. */
export const COMPARAR: Eleccion[] = [
  { valor: 'no', texto: 'Sin comparar' },
  { valor: 'meses', texto: 'Por meses (enero … diciembre)' },
  { valor: 'trimestres', texto: 'Por trimestres' },
  { valor: 'anio', texto: 'Contra el año anterior' },
  { valor: 'periodo', texto: 'Contra el periodo anterior' },
]
const comparar: Opcion = { id: 'comparar', etiqueta: 'Comparar', tipo: 'lista', elecciones: COMPARAR, mejora: true, ayuda: 'Columnas por meses o por trimestres, o al lado el año anterior o el periodo anterior con la diferencia.' }
const diferencia: Opcion = { id: 'diferencia', etiqueta: 'Diferencia en € y %', tipo: 'casilla', mejora: true, ayuda: 'Al comparar con el año o el periodo anterior: lo que cambia, en euros y en tanto por ciento.' }
const conTotal: Opcion = { id: 'conTotal', etiqueta: 'Columna de total', tipo: 'casilla', mejora: true, ayuda: 'Por meses o por trimestres: la suma de todas las columnas al final.' }

/** Los meses de ERP10 (el «Mes» de Acumulados: 12 · Diciembre). */
const MESES_ERP10: Eleccion[] = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'].map((m, i) => ({ valor: String(i + 1), texto: `${i + 1} · ${m}` }))

/** Qué es cada modelo de retenciones, en llano (los mismos nombres que la pantalla de Retenciones de siempre). */
export const MODELOS_RETENCION: Record<string, string> = {
  '111': 'trabajadores y profesionales', '115': 'alquileres', '123': 'intereses y dividendos', '216': 'no residentes',
}

/** Las opciones de cada listado, en los grupos y con los nombres de su ventana de ERP10. */
export const OPCIONES: Record<QueListado, GrupoOpciones[]> = {
  mayor: [
    { titulo: 'Datos del informe', opciones: [
      { id: 'ordenacion', etiqueta: 'Ordenación', tipo: 'lista', elecciones: [{ valor: 'fecha', texto: 'Por fecha' }, { valor: 'asiento', texto: 'Por asiento' }] },
      { id: 'tipoListado', etiqueta: 'Tipo de listado', tipo: 'lista', elecciones: [{ valor: 'abreviado', texto: 'Abreviado' }, { valor: 'detallado', texto: 'Detallado', aun: true }] },
    ] },
    { titulo: 'Filtrado de datos', opciones: [
      { id: 'contrapartida', etiqueta: 'Contrapartida', tipo: 'cuenta', ayuda: 'Solo los movimientos cuyo asiento toca esta cuenta (o las que empiezan así).' },
      serie,
      { id: 'punteo', etiqueta: 'Opción de punteo', tipo: 'lista', elecciones: [{ valor: '', texto: 'Todos' }, { valor: 'punteados', texto: 'Punteados', aun: true }, { valor: 'sin', texto: 'Sin puntear', aun: true }], aun: true },
    ] },
    { titulo: 'Configuración del informe', opciones: [
      titulo, fechaListado, primeraPagina, tamano,
      { id: 'paginaPorSubcuenta', etiqueta: 'Página por subcuenta', tipo: 'casilla', impresion: true, ayuda: 'Cada cuenta empieza en una página nueva.' },
      { id: 'agruparContrapartidas', etiqueta: 'Agrupar contrapartidas', tipo: 'casilla', aun: true },
      { id: 'numeroAsiento', etiqueta: 'Indicar nº asiento', tipo: 'casilla', ayuda: 'La columna «Asiento» con la serie y el número.' },
      { id: 'saldosACero', etiqueta: 'Incluir saldos a 0', tipo: 'casilla', ayuda: 'También las cuentas que acaban con saldo 0.' },
    ] },
    { titulo: 'Otros datos', opciones: [ACTIVIDAD] },
  ],
  sumas: [
    { titulo: 'Datos del informe', opciones: [
      { id: 'nivel', etiqueta: 'Nivel del listado', tipo: 'lista', elecciones: [{ valor: 'grupo', texto: 'Grupo' }, { valor: 'subgrupo', texto: 'Subgrupo' }, { valor: 'cuenta', texto: 'Cuenta' }, { valor: 'subcuenta', texto: 'Subcuenta' }] },
      comparar, diferencia, conTotal,
    ] },
    { titulo: 'Configuración del informe', opciones: [titulo, fechaListado, primeraPagina, tamano, repetirCabecera] },
    { titulo: 'Niveles de agrupación', opciones: [
      { id: 'grupo', etiqueta: 'Grupo', tipo: 'casilla' }, { id: 'subgrupo', etiqueta: 'Subgrupo', tipo: 'casilla' },
      { id: 'cuenta', etiqueta: 'Cuenta', tipo: 'casilla' }, { id: 'cuentaAuxiliar', etiqueta: 'Cuenta auxiliar', tipo: 'casilla', aun: true },
    ] },
    { titulo: 'Opciones del listado', opciones: [
      { id: 'saldosACero', etiqueta: 'Incluir saldos a 0', tipo: 'casilla' },
      { id: 'datosPeriodo', etiqueta: 'Datos periodo', tipo: 'casilla', ayuda: 'Debe y Haber solo de las fechas pedidas.' },
      { id: 'acumulado', etiqueta: 'Acumulado ejercicio', tipo: 'casilla', ayuda: 'Debe y Haber desde el primer día del ejercicio.' },
      { id: 'saldoInicial', etiqueta: 'Ver saldo inicial', tipo: 'casilla', ayuda: 'El saldo de antes de la fecha inicial, en su columna.' },
      { id: 'apertura', etiqueta: 'Incluir apertura', tipo: 'casilla' },
      { id: 'pyg', etiqueta: 'Incluir P. y G.', tipo: 'casilla', ayuda: 'Con el asiento de regularización (6 y 7 a la 129).' },
      { id: 'cierre', etiqueta: 'Incluir cierre', tipo: 'casilla' },
    ] },
    { titulo: 'Otros datos', opciones: [ACTIVIDAD] },
  ],
  balance: [
    { titulo: 'Datos del informe', opciones: [
      { id: 'vista', etiqueta: 'Nivel del listado', tipo: 'lista', elecciones: [{ valor: 'partidas', texto: 'Partidas' }, { valor: 'cuentas', texto: 'Partidas y cuentas' }] },
      comparar, diferencia, conTotal,
    ] },
    { titulo: 'Configuración del informe', opciones: [titulo, fechaListado, primeraPagina, tamano, repetirCabecera] },
    { titulo: 'Opciones del listado', opciones: [{ id: 'saldosACero', etiqueta: 'Incluir saldos a 0', tipo: 'casilla', ayuda: 'También las partidas sin importe.' }] },
    { titulo: 'Otros datos', opciones: [ACTIVIDAD] },
  ],
  pyg: [
    { titulo: 'Datos del informe', opciones: [
      { id: 'vista', etiqueta: 'Nivel del listado', tipo: 'lista', elecciones: [{ valor: 'partidas', texto: 'Partidas' }, { valor: 'cuentas', texto: 'Partidas y cuentas' }] },
      comparar, diferencia, conTotal,
    ] },
    { titulo: 'Configuración del informe', opciones: [titulo, fechaListado, primeraPagina, tamano, repetirCabecera] },
    { titulo: 'Opciones del listado', opciones: [{ id: 'saldosACero', etiqueta: 'Incluir saldos a 0', tipo: 'casilla', ayuda: 'También las partidas sin importe.' }] },
    { titulo: 'Otros datos', opciones: [ACTIVIDAD] },
  ],
  detallado: [
    { titulo: 'Datos del informe', opciones: [
      { id: 'acotacion', etiqueta: 'Acotación', tipo: 'lista', elecciones: [{ valor: 'fecha', texto: 'Por fecha' }, { valor: 'asiento', texto: 'Por asiento' }], ayuda: 'Por asiento: del asiento … al … (dentro de las fechas).' },
      { id: 'asientoDesde', etiqueta: 'Asiento inicial', tipo: 'numero' },
      { id: 'asientoHasta', etiqueta: 'Asiento final', tipo: 'numero' },
      { id: 'ordenacion', etiqueta: 'Ordenación', tipo: 'lista', elecciones: [{ valor: 'fecha', texto: 'Por fecha' }, { valor: 'asiento', texto: 'Por asiento' }] },
    ] },
    { titulo: 'Filtrado de datos', opciones: [serie] },
    { titulo: 'Configuración del informe', opciones: [
      titulo, fechaListado, primeraPagina, tamano,
      { id: 'matricial', etiqueta: 'Formato matricial', tipo: 'casilla', aun: true },
      { id: 'paginaPorMes', etiqueta: 'Nueva página cada mes', tipo: 'casilla', impresion: true },
      { id: 'numeroDocumento', etiqueta: 'Imprimir nº documento', tipo: 'casilla', ayuda: 'La columna «Documento» (el número de la factura o del justificante).' },
      { id: 'totalizar', etiqueta: 'Totalizar apuntes', tipo: 'casilla', ayuda: 'Debajo de cada asiento, su total.' },
    ] },
    { titulo: 'Otros datos', opciones: [ACTIVIDAD] },
  ],
  diario: [
    { titulo: 'Datos del informe', opciones: [
      { id: 'agrupacion', etiqueta: 'Nivel de agrupación', tipo: 'lista', elecciones: [{ valor: 'subcuenta', texto: 'Subcuenta' }, { valor: '3', texto: 'Cuenta mayor' }, { valor: '2', texto: 'Subgrupo' }] },
    ] },
    { titulo: 'Filtrado de datos', opciones: [serie] },
    { titulo: 'Configuración del informe', opciones: [
      titulo, fechaListado, primeraPagina,
      { id: 'paginaPorPeriodo', etiqueta: 'Página por periodo', tipo: 'casilla', impresion: true, ayuda: 'Cada mes empieza en una página nueva.' },
      repetirCabecera,
    ] },
    { titulo: 'Otros datos', opciones: [ACTIVIDAD] },
  ],
  iva: [], emitidas: [], recibidas: [],
  // E4c (06/12) · Las de Libros, con su ventana de ERP10 (capturas de Julio del 06/12: acumulados, retenciones, suplidos).
  acumulados: [
    { titulo: 'Datos del informe', opciones: [
      { id: 'nivel', etiqueta: 'Nivel del listado', tipo: 'lista', elecciones: [{ valor: 'subcuenta', texto: 'Subcuenta' }, { valor: '3', texto: 'Cuenta' }, { valor: '2', texto: 'Subgrupo' }, { valor: '1', texto: 'Grupo' }] },
      { id: 'tipoListado', etiqueta: 'Tipo de listado', tipo: 'lista', elecciones: [{ valor: 'acumulados', texto: 'Saldos acumulados' }, { valor: 'mes', texto: 'Movimiento de cada mes' }],
        ayuda: 'Saldos acumulados: el saldo de cada cuenta al final de cada mes. Movimiento de cada mes: lo que se movió solo en ese mes (Debe − Haber).' },
      { id: 'mes', etiqueta: 'Mes', tipo: 'lista', elecciones: MESES_ERP10, ayuda: 'Hasta qué mes salen las columnas.' },
      { id: 'comparar', etiqueta: 'Comparar', tipo: 'lista', elecciones: [{ valor: 'no', texto: 'Sin comparar' }, { valor: 'anio', texto: 'Con el año anterior' }], mejora: true,
        ayuda: 'Al final, lo mismo en el año anterior (al mismo mes) y la diferencia en € y %.' },
      { id: 'conTotal', etiqueta: 'Columna de total', tipo: 'casilla', mejora: true, ayuda: 'Con «Movimiento de cada mes»: la suma de los meses al final.' },
      { id: 'sinBlancas', etiqueta: 'Ocultar cuentas en blanco', tipo: 'casilla', mejora: true,
        ayuda: 'Quita las que no tienen importe en ninguna columna, aunque hayan tenido apuntes que se compensan dentro del mes. Los totales no cambian.' },
    ] },
    { titulo: 'Configuración del informe', opciones: [titulo, fechaListado] },
  ],
  retenciones: [
    { titulo: 'Datos del informe', opciones: [
      { id: 'tipoMovimientos', etiqueta: 'Tipo de movimientos', tipo: 'lista', elecciones: [{ valor: 'todos', texto: 'Recibidas y expedidas' }, { valor: 'recibidas', texto: 'Facturas recibidas' }, { valor: 'expedidas', texto: 'Facturas expedidas' }],
        ayuda: 'Facturas recibidas: lo que tú retienes (la 4751), lo que ingresas con el 111 o el 115. Facturas expedidas: lo que te retienen a ti (la 473).' },
      { id: 'ordenacion', etiqueta: 'Ordenación', tipo: 'lista', elecciones: [{ valor: 'documento', texto: 'Serie.Documento' }, { valor: 'fecha', texto: 'Fecha' }, { valor: 'subcuenta', texto: 'Subcuenta' }] },
    ] },
    { titulo: 'Filtrado de datos', opciones: [
      { id: 'tipoRetencion', etiqueta: 'Tipo de retención', tipo: 'lista', elecciones: [{ valor: '', texto: 'Todas' }, ...Object.entries(MODELOS_RETENCION).map(([m, t]) => ({ valor: m, texto: `${m} · ${t}` }))] },
      { id: 'subcuenta', etiqueta: 'Subcuenta', tipo: 'cuenta', ayuda: 'Solo las de ese proveedor, trabajador o cliente (o las cuentas que empiezan así).' },
      serie,
      { id: 'agrupar', etiqueta: 'Agrupar por subcuenta', tipo: 'casilla', ayuda: 'Las retenciones de cada proveedor, trabajador o cliente juntas, con su suma.' },
      { id: 'territoriales', etiqueta: 'Mostrar datos territoriales', tipo: 'casilla', aun: true },
    ] },
    { titulo: 'Configuración del informe', opciones: [
      titulo, fechaListado,
      { id: 'porModelo', etiqueta: 'Totales por modelo y trimestre', tipo: 'casilla', mejora: true, ayuda: 'Al final, lo retenido de cada modelo (111, 115…) en cada trimestre: lo que va en cada declaración.' },
      { id: 'porClave', etiqueta: 'Totales por clave del 190', tipo: 'casilla', mejora: true, ayuda: 'Al final, la base y lo retenido de cada clave y subclave del 190 (y del 180 en los alquileres): lo del resumen anual.' },
    ] },
  ],
  suplidos: [
    { titulo: 'Datos del informe', opciones: [
      { id: 'tipoMovimientos', etiqueta: 'Tipo de movimientos', tipo: 'lista', elecciones: [{ valor: 'todos', texto: 'Todos' }, { valor: 'expedidas', texto: 'Expedidas' }, { valor: 'recibidas', texto: 'Recibidas' }],
        ayuda: 'Expedidas: los suplidos de las facturas que haces. Recibidas: los de las facturas que te llegan. Todos: también lo apuntado a mano.' },
      { id: 'ordenacion', etiqueta: 'Ordenación', tipo: 'lista', elecciones: [{ valor: 'fecha', texto: 'Fecha' }, { valor: 'documento', texto: 'Serie.Documento' }] },
    ] },
    { titulo: 'Filtrado de datos', opciones: [
      { id: 'subcuenta', etiqueta: 'Subcuenta', tipo: 'cuenta', ayuda: 'Solo esa cuenta de suplidos (o las que empiezan así).' },
      serie,
      { id: 'agrupar', etiqueta: 'Agrupar por subcuenta', tipo: 'casilla', ayuda: 'Cada cuenta de suplidos con sus movimientos y su saldo, como el mayor.' },
    ] },
    { titulo: 'Configuración del informe', opciones: [titulo, fechaListado] },
  ],
}


const OPCIONES_IVA = (conTipo: boolean): GrupoOpciones[] => [
  { titulo: 'Datos del informe', opciones: [
    ...(conTipo ? [{ id: 'tipoFacturas', etiqueta: 'Tipo de facturas', tipo: 'lista', elecciones: [{ valor: 'emitidas', texto: 'Expedidas' }, { valor: 'recibidas', texto: 'Recibidas' }] } as Opcion] : []),
    { id: 'ordenacion', etiqueta: 'Ordenación', tipo: 'lista', elecciones: [{ valor: 'fecha', texto: 'Fecha' }, { valor: 'numero', texto: 'Número' }, { valor: 'nif', texto: 'N.I.F.' }] },
  ] },
  { titulo: 'Filtrado de datos', opciones: [
    { id: 'tipoLibro', etiqueta: 'Tipo de libro de I.V.A.', tipo: 'texto', aun: true },
    { id: 'modificacion', etiqueta: 'Modificación de bases y cuotas', tipo: 'casilla', ayuda: 'Solo las rectificativas.' },
    { id: 'serieFactura', etiqueta: 'Serie', tipo: 'texto', ayuda: 'Solo las facturas de esa serie (vacío: todas).' },
    { id: 'subcuenta', etiqueta: 'Subcuenta', tipo: 'cuenta', ayuda: 'Solo las facturas cuyo asiento toca esa cuenta (el cliente o el proveedor, o las que empiezan así).' },
    { id: 'nif', etiqueta: 'N.I.F.', tipo: 'texto', ayuda: 'Solo las de ese cliente o proveedor.' },
  ] },
  { titulo: 'Configuración del informe', opciones: [
    titulo, fechaListado,
    { id: 'numeroDocumento', etiqueta: 'Imprimir nº documento', tipo: 'casilla', ayuda: 'La columna «Número» de la factura.' },
    { id: 'soloResumen', etiqueta: 'Imprimir sólo resumen', tipo: 'casilla', ayuda: 'Solo el resumen por tipo de I.V.A., sin las facturas.' },
    { id: 'sinResumen', etiqueta: 'No imprimir resumen', tipo: 'casilla' },
    { id: 'renumerar', etiqueta: 'Renumerar documentos', tipo: 'casilla', ayuda: 'Un número de orden 1, 2, 3… delante de cada factura.' },
    { id: 'porTrimestre', etiqueta: 'Totales por trimestre', tipo: 'casilla', ayuda: 'Las facturas por trimestre (si no, por mes).' },
  ] },
  { titulo: 'Otros datos', opciones: [{ id: 'actividadIva', etiqueta: 'Actividad', tipo: 'texto', ayuda: 'Solo las de esa actividad (su código).' }] },
  { titulo: 'Descarga de documentos', opciones: [{ id: 'ruta', etiqueta: 'Ruta de descarga de documentos', tipo: 'texto', aun: true }] },
]
OPCIONES.iva = OPCIONES_IVA(true)

/**
 * E4c (06/12) · E-Facturas expedidas y R-Facturas recibidas abren en ERP10 el «Libro de requerimientos de facturas»
 * (captura de Julio del 06/12): «Seleccione la empresa» (la pone el panel), «Datos del informe» (Tipo de libro registro,
 * fijo y en gris como en ERP10; las fechas, en la fila de arriba; Subcuenta, N.I.F., Gestión documental) y «Descarga de
 * documentos». Lo que estos dos listados ya hacían (del libro de I.V.A.) sigue, como «Más de Sumied».
 */
const OPCIONES_REQUERIMIENTOS = (libro: 'emitidas' | 'recibidas'): GrupoOpciones[] => [
  { titulo: 'Datos del informe', opciones: [
    { id: 'tipoLibro', etiqueta: 'Tipo de libro registro', tipo: 'lista', fijo: true,
      elecciones: [libro === 'emitidas' ? { valor: 'E', texto: 'E. Facturas expedidas - IVA -' } : { valor: 'R', texto: 'R. Facturas recibidas - IVA -' }] },
    { id: 'subcuenta', etiqueta: 'Subcuenta', tipo: 'cuenta', ayuda: 'Solo las facturas cuyo asiento toca esa cuenta (el cliente o el proveedor, o las que empiezan así).' },
    { id: 'nif', etiqueta: 'N.I.F.', tipo: 'texto', ayuda: 'Solo las de ese cliente o proveedor.' },
    { id: 'gestionDocumental', etiqueta: 'Gestión documental', tipo: 'casilla', ayuda: 'Una columna «Documento» que dice si Sumied tiene guardado el PDF de cada factura (lo que baja «Descarga de documentos»).' },
  ] },
  { titulo: 'Descarga de documentos', opciones: [
    { id: 'ruta', etiqueta: 'Ruta de descarga de documentos', tipo: 'texto', aun: true, ayuda: 'El ZIP va a la carpeta de descargas del navegador.' },
  ] },
  { titulo: 'Configuración del informe', opciones: [
    titulo, fechaListado,
    { id: 'ordenacion', etiqueta: 'Ordenación', tipo: 'lista', mejora: true, elecciones: [{ valor: 'fecha', texto: 'Fecha' }, { valor: 'numero', texto: 'Número' }, { valor: 'nif', texto: 'N.I.F.' }] },
    { id: 'serieFactura', etiqueta: 'Serie', tipo: 'texto', mejora: true, ayuda: 'Solo las facturas de esa serie (vacío: todas).' },
    { id: 'numeroDocumento', etiqueta: 'Imprimir nº documento', tipo: 'casilla', mejora: true, ayuda: 'La columna «Número» de la factura.' },
    { id: 'soloResumen', etiqueta: 'Imprimir sólo resumen', tipo: 'casilla', mejora: true, ayuda: 'Solo el resumen por tipo de I.V.A., sin las facturas.' },
    { id: 'sinResumen', etiqueta: 'No imprimir resumen', tipo: 'casilla', mejora: true },
    { id: 'renumerar', etiqueta: 'Renumerar documentos', tipo: 'casilla', mejora: true, ayuda: 'Un número de orden 1, 2, 3… delante de cada factura.' },
    { id: 'porTrimestre', etiqueta: 'Totales por trimestre', tipo: 'casilla', mejora: true, ayuda: 'Las facturas por trimestre (si no, por mes).' },
  ] },
]
OPCIONES.emitidas = OPCIONES_REQUERIMIENTOS('emitidas')
OPCIONES.recibidas = OPCIONES_REQUERIMIENTOS('recibidas')

/** El título de la hoja por defecto: el de ERP10. */
export const TITULO_POR_DEFECTO: Record<QueListado, string> = {
  mayor: 'Libro mayor de cuenta',
  sumas: 'Balance de sumas y saldos',
  balance: 'Balance de situación',
  pyg: 'Cuenta de pérdidas y ganancias',
  detallado: 'Libro de diario',
  diario: 'Libro de diario resumido',
  iva: 'Libro registro de facturas expedidas',
  emitidas: 'Libro registro de facturas expedidas',
  recibidas: 'Libro registro de facturas recibidas',
  acumulados: 'Listado de acumulados mensuales',
  retenciones: 'Listado de retenciones',
  suplidos: 'Libro registro de suplidos',
}

/**
 * Lo que sale al abrir: lo de Sumied de hoy donde ERP10 marca otra cosa, para que las cifras sean las de siempre (regla
 * 31). Sumas y saldos: acumulado con apertura, sin saldos a 0, grupos y subgrupos (como hoy); el mayor: con el nº de
 * asiento y con las cuentas a 0 (como hoy). Lo demás, lo de ERP10.
 */
export function valoresPorDefecto(que: QueListado, hoy: string): ValoresOpciones {
  const comun: ValoresOpciones = { titulo: TITULO_POR_DEFECTO[que], fechaListado: hoy, primeraPagina: '1', tamano: '8', repetirCabecera: true, actividad: '' }
  switch (que) {
    case 'mayor': return { ...comun, ordenacion: 'fecha', tipoListado: 'abreviado', contrapartida: '', serie: '', punteo: '', paginaPorSubcuenta: false, agruparContrapartidas: false, numeroAsiento: true, saldosACero: true }
    case 'sumas': return { ...comun, tamano: '7', nivel: 'subcuenta', comparar: 'no', diferencia: true, conTotal: true, grupo: true, subgrupo: true, cuenta: false, cuentaAuxiliar: false,
      saldosACero: false, datosPeriodo: false, acumulado: true, saldoInicial: false, apertura: true, pyg: false, cierre: false }
    case 'balance': case 'pyg': return { ...comun, vista: 'cuentas', comparar: 'no', diferencia: true, conTotal: true, saldosACero: false }
    case 'detallado': return { ...comun, acotacion: 'fecha', asientoDesde: '', asientoHasta: '', ordenacion: 'fecha', serie: '', matricial: false, paginaPorMes: false, numeroDocumento: true, totalizar: false }
    case 'diario': return { ...comun, agrupacion: 'subcuenta', serie: '', paginaPorPeriodo: false, repetirCabecera: false }
    // E4c · Las de Libros: lo de la pantalla de siempre donde ERP10 marca otra cosa (Retenciones con las dos clases y con
    // los totales por modelo y trimestre; Suplidos con todos los movimientos y agrupados por cuenta, como el mayor).
    case 'acumulados': return { ...comun, nivel: 'subcuenta', tipoListado: 'acumulados', mes: '12', comparar: 'no', conTotal: true, sinBlancas: false }
    case 'retenciones': return { ...comun, tipoMovimientos: 'todos', ordenacion: 'fecha', tipoRetencion: '', subcuenta: '', serie: '', agrupar: false, territoriales: false, porModelo: true, porClave: false }
    case 'suplidos': return { ...comun, tipoMovimientos: 'todos', ordenacion: 'fecha', subcuenta: '', serie: '', agrupar: true }
    default: return { ...comun, tipoFacturas: que === 'recibidas' ? 'recibidas' : 'emitidas', ordenacion: 'fecha', tipoLibro: que === 'emitidas' ? 'E' : que === 'recibidas' ? 'R' : '', modificacion: false, serieFactura: '', subcuenta: '', nif: '', gestionDocumental: false,
      numeroDocumento: true, soloResumen: false, sinResumen: false, renumerar: false, porTrimestre: false, actividadIva: '', ruta: '' }
  }
}

export const texto = (v: ValoresOpciones, k: string): string => (typeof v[k] === 'string' ? (v[k] as string) : '')
export const marcada = (v: ValoresOpciones, k: string): boolean => v[k] === true

/** Las opciones que cambian los datos que se leen (y no solo cómo se pintan): para la clave de lectura. */
export const QUE_LEE: Partial<Record<QueListado, string[]>> = {
  mayor: ['contrapartida'],
  sumas: ['comparar'],
  balance: ['comparar'],
  pyg: ['comparar'],
  iva: ['tipoFacturas', 'subcuenta'],
  emitidas: ['subcuenta', 'gestionDocumental'],
  recibidas: ['subcuenta', 'gestionDocumental'],
  acumulados: ['comparar'],
}

// ── Las comparativas ──────────────────────────────────────────────────────

export interface ColumnaPeriodo { titulo: string; desde: string; hasta: string }

const MES_CORTO = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
const finDeMes = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`
const iso = (d: Date) => d.toISOString().slice(0, 10)
const ddmmaa = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(2, 4)}`

/** Un año menos (el 29/02 pasa al 28/02). */
export function unAnoMenos(f: string): string {
  const y = Number(f.slice(0, 4)) - 1
  const m = Number(f.slice(5, 7)), d = Number(f.slice(8, 10))
  const ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return `${y}-${f.slice(5, 7)}-${String(Math.min(d, ultimo)).padStart(2, '0')}`
}

/**
 * El periodo anterior, del mismo largo y justo antes: un mes entero → el mes anterior entero; un trimestre entero → el
 * trimestre anterior; si no, los mismos días justo antes.
 */
export function periodoAnterior(desde: string, hasta: string): { desde: string; hasta: string } {
  const y = Number(desde.slice(0, 4)), m = Number(desde.slice(5, 7))
  const mesesEnteros = desde.slice(8, 10) === '01' && hasta === finDeMes(Number(hasta.slice(0, 4)), Number(hasta.slice(5, 7)))
  if (mesesEnteros) {
    const n = (Number(hasta.slice(0, 4)) - y) * 12 + Number(hasta.slice(5, 7)) - m + 1
    const ini = new Date(Date.UTC(y, m - 1 - n, 1))
    const fin = new Date(Date.UTC(y, m - 1, 0))
    return { desde: iso(ini), hasta: iso(fin) }
  }
  const dias = Math.round((Date.parse(hasta) - Date.parse(desde)) / 86400000) + 1
  const fin = new Date(Date.parse(desde) - 86400000)
  const ini = new Date(Date.parse(desde) - dias * 86400000)
  return { desde: iso(ini), hasta: iso(fin) }
}

/**
 * Las columnas de una comparativa entre `desde` y `hasta`. Por meses: un mes por columna (recortado a las fechas); por
 * trimestres, igual por trimestre. Contra el año anterior o el periodo anterior: dos columnas (el periodo pedido y el
 * de comparar); la diferencia la añade quien pinta.
 */
export function columnasDeComparar(modo: string, desde: string, hasta: string): ColumnaPeriodo[] {
  if (modo === 'meses' || modo === 'trimestres') {
    const paso = modo === 'meses' ? 1 : 3
    const r: ColumnaPeriodo[] = []
    let y = Number(desde.slice(0, 4))
    let m = modo === 'meses' ? Number(desde.slice(5, 7)) : Math.floor((Number(desde.slice(5, 7)) - 1) / 3) * 3 + 1
    for (let i = 0; i < 40; i++) {
      const ini = `${y}-${String(m).padStart(2, '0')}-01`
      let mf = m + paso - 1, yf = y
      if (mf > 12) { mf -= 12; yf++ }
      const fin = finDeMes(yf, mf)
      if (ini > hasta) break
      const d = ini < desde ? desde : ini
      const h = fin > hasta ? hasta : fin
      const nombre = modo === 'meses' ? `${MES_CORTO[m - 1]} ${String(y).slice(2)}` : `${Math.floor((m - 1) / 3) + 1}T ${y}`
      r.push({ titulo: nombre, desde: d, hasta: h })
      m += paso; if (m > 12) { m -= 12; y++ }
    }
    return r
  }
  if (modo === 'anio') return [{ titulo: `${ddmmaa(desde)}–${ddmmaa(hasta)}`, desde, hasta }, { titulo: `${ddmmaa(unAnoMenos(desde))}–${ddmmaa(unAnoMenos(hasta))}`, desde: unAnoMenos(desde), hasta: unAnoMenos(hasta) }]
  if (modo === 'periodo') { const p = periodoAnterior(desde, hasta); return [{ titulo: `${ddmmaa(desde)}–${ddmmaa(hasta)}`, desde, hasta }, { titulo: `${ddmmaa(p.desde)}–${ddmmaa(p.hasta)}`, desde: p.desde, hasta: p.hasta }] }
  return [{ titulo: `${ddmmaa(desde)}–${ddmmaa(hasta)}`, desde, hasta }]
}

/** La diferencia en euros y en tanto por ciento (null si lo de comparar es 0: no se divide por cero). */
export function diferenciaDe(actual: number, antes: number): { euros: number; pct: number | null } {
  const a = Math.round(actual * 100), b = Math.round(antes * 100)
  return { euros: (a - b) / 100, pct: b === 0 ? null : Math.round(((a - b) / Math.abs(b)) * 10000) / 100 }
}

// ── Las configuraciones guardadas ─────────────────────────────────────────

export interface ConfiguracionGuardada { nombre: string; valores: ValoresOpciones }

const LLAVE = (que: QueListado) => `sumied.listados.configuracion.${que}`

/** Las configuraciones guardadas de un listado (en este navegador). */
export function leerConfiguraciones(que: QueListado, almacen: Pick<Storage, 'getItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): ConfiguracionGuardada[] {
  try {
    const x = JSON.parse(almacen?.getItem(LLAVE(que)) ?? '[]') as unknown
    return Array.isArray(x) ? x.filter((c): c is ConfiguracionGuardada => !!c && typeof (c as ConfiguracionGuardada).nombre === 'string' && typeof (c as ConfiguracionGuardada).valores === 'object') : []
  } catch { return [] }
}

/** Guarda (o cambia, si ya hay una con ese nombre) una configuración. Devuelve la lista nueva. */
export function guardarConfiguracion(que: QueListado, nombre: string, valores: ValoresOpciones, almacen: Pick<Storage, 'getItem' | 'setItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): ConfiguracionGuardada[] {
  const n = nombre.trim()
  if (!n) return leerConfiguraciones(que, almacen)
  const lista = [...leerConfiguraciones(que, almacen).filter((c) => c.nombre !== n), { nombre: n, valores }].sort((a, b) => a.nombre.localeCompare(b.nombre))
  almacen?.setItem(LLAVE(que), JSON.stringify(lista))
  return lista
}

/** Borra una configuración guardada. */
export function borrarConfiguracion(que: QueListado, nombre: string, almacen: Pick<Storage, 'getItem' | 'setItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): ConfiguracionGuardada[] {
  const lista = leerConfiguraciones(que, almacen).filter((c) => c.nombre !== nombre)
  almacen?.setItem(LLAVE(que), JSON.stringify(lista))
  return lista
}
