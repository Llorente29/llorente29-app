// src/modules/conta/lib/predefinidas.ts
//
// E5d · Facturas predefinidas, como ERP10 (Definiciones › Parámetros › Facturas predefinidas; migración 20261216T1700).
// Núcleo puro: lo que devuelve la base en su forma, la que vale para una factura, la REGLA DE JULIO (08/12), el borrador
// de la ventana con lo que no se puede guardar, y «Así queda el asiento» (el asiento de una factura de ejemplo). Sin React
// ni base: se prueba solo (tests/unit/modules/conta/e5d).
//
// La regla de Julio (08/12): en la factura manda lo que tenga el PROVEEDOR/CLIENTE en su ficha, campo a campo; si un
// campo está vacío, el de la predefinida (la elegida o la por defecto de su tipo). Y se ve de dónde sale cada valor
// («· del proveedor» / «· de la predefinida»): `campo` devuelve el valor y de quién es.
//
// Sembrada con lo que hace hoy Sumied (que nada cambie para nadie): 2 «Facturas recibidas» y 1 «Facturas expedidas», sin
// subcuenta, sin tipo de operación ni de IVA, sin % deducible, con la fecha de la factura. `deSiempre` es lo mismo que
// siembra la base (_conta_predefinidas_de_siempre): con la tabla sin aplicar, o sin poderla leer, el código hace lo de hoy.
//
// Los valores del despacho (E5b2) llegarán por conta_predefinidas, que es el único sitio que da los que valen: el campo
// `origen` dirá entonces «despacho». Aquí nada cambia.

import { OPERACIONES, type Operacion } from '@/modules/conta/nucleo/recibida/cabecera'

export type TipoPredefinida = 'recibidas' | 'expedidas'
export type QueFecha = 'introduccion' | 'factura' | 'operacion'

export interface Predefinida {
  /** null: la de siempre de una empresa sin filas (caída); se crea al guardarla. */
  id: string | null
  tipo: TipoPredefinida
  serie: number
  nombre: string
  porDefecto: boolean
  /** «Cobro directo» (expedidas) / «Pago directo» (recibidas). */
  directo: boolean
  suplidos: boolean
  /** «% IVA deducible» de ERP10: la casilla y su valor. */
  ivaDeducible: boolean
  ivaDeduciblePct: number | null
  operacion: Operacion | null
  /** El código del tipo de IVA en la tabla (tax_rate.code: iva_general…), o null: el de cada línea. */
  tipoIva: string | null
  utilizarIntroduccion: boolean
  utilizarOperacion: boolean
  fechaContable: QueFecha
  fechaFiscal: QueFecha
  /** La subcuenta de gasto (recibidas) o de ingreso (expedidas), o null: la del proveedor/cliente. */
  subcuenta: string | null
  subcuentaNombre: string | null
  directoSerie: number | null
  directoSubcuenta: string | null
  directoSubcuentaNombre: string | null
  directoConcepto: 'pago' | 'cobro'
  /** empresa: guardada en la empresa; serie: la de siempre (sin fila). Con el despacho (E5b2), «despacho». */
  origen: 'empresa' | 'serie' | 'despacho'
}

export const TIPOS_PREDEFINIDA: readonly { valor: TipoPredefinida; texto: string }[] = [
  { valor: 'expedidas', texto: 'Expedidas' },
  { valor: 'recibidas', texto: 'Recibidas' },
]

/** Las series en las que Sumied sabe apuntar (las cinco de la E5a: el CHECK de journal_entry.series). */
export const SERIES_QUE_APUNTA = [1, 2, 3, 4, 9] as const

/** La serie de una predefinida como la admite un asiento; si no es de las que Sumied apunta, la de siempre de su tipo. */
export function serieDelAsiento(p: Pick<Predefinida, 'serie' | 'tipo'>): (typeof SERIES_QUE_APUNTA)[number] {
  const x = SERIES_QUE_APUNTA.find((k) => k === p.serie)
  return x ?? (p.tipo === 'recibidas' ? 2 : 1)
}

/** Los conceptos de ERP10 que hace Sumied (el desplegable «Factura-cliente/proveedor»; la tabla de conceptos, aún no). */
export const CONCEPTO_FACTURA = 'Factura-cliente/proveedor'
export const conceptoDirecto = (t: TipoPredefinida) => (t === 'recibidas' ? 'Pago' : 'Cobro')

/** Lo que hace hoy Sumied: las dos que siembra la base para cada empresa (las mismas que _conta_predefinidas_de_siempre). */
export function deSiempre(tipo: TipoPredefinida, serieTesoreria: number = 3): Predefinida {
  return {
    id: null, tipo, serie: tipo === 'recibidas' ? 2 : 1, nombre: tipo === 'recibidas' ? 'Facturas recibidas' : 'Facturas expedidas',
    porDefecto: true, directo: false, suplidos: false, ivaDeducible: false, ivaDeduciblePct: null, operacion: null, tipoIva: null,
    utilizarIntroduccion: false, utilizarOperacion: false, fechaContable: 'factura', fechaFiscal: 'factura',
    subcuenta: null, subcuentaNombre: null, directoSerie: serieTesoreria, directoSubcuenta: null, directoSubcuentaNombre: null,
    directoConcepto: tipo === 'recibidas' ? 'pago' : 'cobro', origen: 'serie',
  }
}

type Fila = Record<string, unknown>
const s = (x: unknown): string | null => (typeof x === 'string' && x.trim() !== '' ? x.trim() : null)
const n = (x: unknown): number | null => (x === null || x === undefined || x === '' || Number.isNaN(Number(x)) ? null : Number(x))
const fecha = (x: unknown): QueFecha => (x === 'introduccion' || x === 'operacion' ? x : 'factura')
const operacion = (x: unknown): Operacion | null => (OPERACIONES.some((o) => o.valor === x) ? (x as Operacion) : null)

/** Lo que devuelve conta_predefinidas (o una fila de la tabla), en su forma. Lo que no es una predefinida, fuera. */
export function predefinidaDe(f: Fila): Predefinida | null {
  const tipo = f.tipo === 'recibidas' || f.tipo === 'expedidas' ? f.tipo : null
  const serie = n(f.serie)
  const nombre = s(f.nombre)
  if (!tipo || !serie || !nombre) return null
  const ded = f.iva_deducible === true && n(f.iva_deducible_pct) !== null
  return {
    id: s(f.id), tipo, serie, nombre, porDefecto: f.por_defecto === true, directo: f.directo === true, suplidos: f.suplidos === true,
    ivaDeducible: ded, ivaDeduciblePct: ded ? n(f.iva_deducible_pct) : null, operacion: operacion(f.operacion), tipoIva: s(f.tipo_iva),
    utilizarIntroduccion: f.utilizar_introduccion === true, utilizarOperacion: f.utilizar_operacion === true,
    fechaContable: fecha(f.fecha_contable), fechaFiscal: fecha(f.fecha_fiscal),
    subcuenta: s(f.subcuenta), subcuentaNombre: s(f.subcuenta_nombre),
    directoSerie: n(f.directo_serie), directoSubcuenta: s(f.directo_subcuenta), directoSubcuentaNombre: s(f.directo_subcuenta_nombre),
    directoConcepto: f.directo_concepto === 'cobro' ? 'cobro' : f.directo_concepto === 'pago' ? 'pago' : tipo === 'recibidas' ? 'pago' : 'cobro',
    origen: f.origen === 'serie' ? 'serie' : f.origen === 'despacho' ? 'despacho' : 'empresa',
  }
}

/** La lista de conta_predefinidas: las expedidas primero, por serie y nombre (como la base). */
export function predefinidasDe(r: unknown): Predefinida[] {
  const lista = Array.isArray((r as { predefinidas?: unknown } | null)?.predefinidas) ? (r as { predefinidas: unknown[] }).predefinidas : []
  return lista.flatMap((x) => { const p = predefinidaDe((x ?? {}) as Fila); return p ? [p] : [] })
    .sort((a, b) => (a.tipo === b.tipo ? a.serie - b.serie || a.nombre.localeCompare(b.nombre, 'es') : a.tipo === 'expedidas' ? -1 : 1))
}

/**
 * La que vale para una factura de ese tipo: la elegida (si está y es de ese tipo), si no la por defecto, y si no hay
 * ninguna (la tabla sin aplicar, o no se pudo leer) la de siempre, que es lo que hacía Sumied.
 */
export function laQueVale(lista: readonly Predefinida[] | null, tipo: TipoPredefinida, elegida?: string | null, serieTesoreria?: number): Predefinida {
  const deTipo = (lista ?? []).filter((p) => p.tipo === tipo)
  return (elegida ? deTipo.find((p) => p.id === elegida) : undefined) ?? deTipo.find((p) => p.porDefecto) ?? deSiempre(tipo, serieTesoreria)
}

// ── La regla de Julio (08/12): la ficha manda, campo a campo; vacío, la predefinida ──────────────────────────────────

export type DeDonde = 'proveedor' | 'cliente' | 'predefinida'

/** Lo que se dice al lado de cada valor en la factura. */
export const TEXTO_DE: Readonly<Record<DeDonde, string>> = {
  proveedor: '· del proveedor',
  cliente: '· del cliente',
  predefinida: '· de la predefinida',
}

const vacio = (x: unknown) => x === null || x === undefined || (typeof x === 'string' && x.trim() === '')

/** Un campo de la factura: el de la ficha del proveedor/cliente; si está vacío, el de la predefinida; si tampoco, nada. */
export function campo<T>(deLaFicha: T | null | undefined, deLaPredefinida: T | null | undefined, quien: 'proveedor' | 'cliente' = 'proveedor'):
  { valor: T | null; de: DeDonde | null } {
  if (!vacio(deLaFicha)) return { valor: deLaFicha as T, de: quien }
  if (!vacio(deLaPredefinida)) return { valor: deLaPredefinida as T, de: 'predefinida' }
  return { valor: null, de: null }
}

/**
 * El % de IVA deducible con el que se propone una recibida: el de la factura (su «Otros datos» o la prorrata, que ya
 * resuelve pctDeducibleDeLaFactura); si no dice nada, el de la predefinida si tiene la casilla marcada; si no, null
 * (todo deducible, como siempre).
 */
export function pctDeducibleConPredefinida(deLaFactura: number | null, p: Pick<Predefinida, 'ivaDeducible' | 'ivaDeduciblePct'>): { pct: number | null; de: 'factura' | 'predefinida' | null } {
  if (deLaFactura !== null && deLaFactura !== undefined) return { pct: deLaFactura, de: 'factura' }
  if (p.ivaDeducible && p.ivaDeduciblePct !== null && p.ivaDeduciblePct < 100) return { pct: p.ivaDeduciblePct, de: 'predefinida' }
  return { pct: null, de: null }
}

/** La razón que se enseña en la propuesta cuando un valor sale de la predefinida (regla 8: se dice). */
export function razonDeLaPredefinida(p: Pick<Predefinida, 'nombre'>, que: string): { decision: string; porque: string } {
  return { decision: `${que} · de la predefinida`, porque: `la ficha del proveedor no lo dice: lo pone la predefinida «${p.nombre}» (Parámetros › Facturas predefinidas)` }
}

// ── Lo que hoy usan las facturas (lo demás se ve, apagado: «Aún no está en Sumied») ───────────────────────────────────

/** Los campos que ya usan las facturas de cada tipo. El resto se enseña apagado, como en la E5b. */
export const SE_USA: Readonly<Record<TipoPredefinida, ReadonlySet<CampoPredefinida>>> = {
  recibidas: new Set<CampoPredefinida>(['nombre', 'porDefecto', 'serie', 'subcuenta', 'ivaDeducible']),
  expedidas: new Set<CampoPredefinida>(['nombre', 'porDefecto']),
}
export type CampoPredefinida = 'nombre' | 'porDefecto' | 'serie' | 'subcuenta' | 'ivaDeducible' | 'directo' | 'suplidos' | 'operacion' | 'tipoIva' | 'fechas' | 'conceptos'

// ── El borrador de la ventana ──────────────────────────────────────────────────────────────────────────────────────

export interface BorradorPredefinida {
  id: string | null
  tipo: TipoPredefinida
  serie: string
  nombre: string
  porDefecto: boolean
  directo: boolean
  suplidos: boolean
  ivaDeducible: boolean
  /** Tal como se escribe («100», «50,5»). */
  ivaDeduciblePct: string
  operacion: Operacion | ''
  tipoIva: string
  utilizarIntroduccion: boolean
  utilizarOperacion: boolean
  fechaContable: QueFecha
  fechaFiscal: QueFecha
  subcuenta: string
  directoSerie: string
  directoSubcuenta: string
}

const pctTexto = (x: number | null) => (x === null ? '' : String(x).replace('.', ','))

export function borradorDe(p: Predefinida): BorradorPredefinida {
  return {
    id: p.id, tipo: p.tipo, serie: String(p.serie), nombre: p.nombre, porDefecto: p.porDefecto, directo: p.directo, suplidos: p.suplidos,
    ivaDeducible: p.ivaDeducible, ivaDeduciblePct: p.ivaDeducible ? pctTexto(p.ivaDeduciblePct) : '', operacion: p.operacion ?? '',
    tipoIva: p.tipoIva ?? '', utilizarIntroduccion: p.utilizarIntroduccion, utilizarOperacion: p.utilizarOperacion,
    fechaContable: p.fechaContable, fechaFiscal: p.fechaFiscal, subcuenta: p.subcuenta ?? '',
    directoSerie: p.directoSerie === null ? '' : String(p.directoSerie), directoSubcuenta: p.directoSubcuenta ?? '',
  }
}

/** Una nueva, de ese tipo: como la de siempre, sin nombre y sin la marca de por defecto. */
export function nuevaDe(tipo: TipoPredefinida, serieTesoreria?: number): BorradorPredefinida {
  return { ...borradorDe(deSiempre(tipo, serieTesoreria)), nombre: '', porDefecto: false }
}

/** El % escrito («50», «33,5»): el número, o por qué no vale. */
export function leerPct(texto: string): { pct: number } | { fallo: string } {
  const t = texto.trim().replace(',', '.')
  if (t === '') return { fallo: 'Pon el % deducible (de 0 a 100) o quita la casilla.' }
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return { fallo: 'El % deducible es un número de 0 a 100, con dos decimales como mucho.' }
  const pct = Number(t)
  if (pct > 100) return { fallo: 'El % deducible es de 100 como mucho.' }
  return { pct }
}

export function hayCambios(antes: BorradorPredefinida, ahora: BorradorPredefinida): boolean {
  return JSON.stringify(antes) !== JSON.stringify(ahora)
}

/** Por qué no se puede guardar el borrador (lo mismo que dirá la base, dicho antes); null si se puede. */
export function porQueNoSeGuarda(b: BorradorPredefinida, otras: readonly Predefinida[], original: Predefinida | null, codigos?: ReadonlySet<string>): string | null {
  const nombre = b.nombre.trim()
  if (!nombre) return 'Falta el nombre de la predefinida.'
  if (nombre.length > 60) return 'El nombre es de 60 letras como mucho.'
  if (otras.some((p) => p.tipo === b.tipo && p.id !== b.id && p.nombre.trim().toLowerCase() === nombre.toLowerCase())) return `Ya hay otra predefinida de ${b.tipo} que se llama «${nombre}».`
  if (!SERIES_QUE_APUNTA.includes(Number(b.serie) as (typeof SERIES_QUE_APUNTA)[number])) return 'La serie tiene que ser una de las que Sumied sabe apuntar: 1, 2, 3, 4 o 9.'
  if (b.directoSerie && !SERIES_QUE_APUNTA.includes(Number(b.directoSerie) as (typeof SERIES_QUE_APUNTA)[number])) return `La serie del ${conceptoDirecto(b.tipo).toLowerCase()} directo tiene que ser 1, 2, 3, 4 o 9.`
  if (b.ivaDeducible) { const r = leerPct(b.ivaDeduciblePct); if ('fallo' in r) return r.fallo }
  if (codigos && b.subcuenta.trim() && !codigos.has(b.subcuenta.trim())) return `La subcuenta ${b.subcuenta.trim()} no está en el plan de la empresa.`
  if (codigos && b.directoSubcuenta.trim() && !codigos.has(b.directoSubcuenta.trim())) return `La subcuenta ${b.directoSubcuenta.trim()} no está en el plan de la empresa.`
  if (original?.porDefecto && !b.porDefecto) return `Tiene que haber una por defecto de ${b.tipo}: marca otra como «Por defecto» y esta deja de serlo sola.`
  return null
}

/** Lo que se manda a conta_predefinida_guardar (p_datos). */
export function datosAGuardar(b: BorradorPredefinida): Record<string, unknown> {
  const pct = b.ivaDeducible ? leerPct(b.ivaDeduciblePct) : null
  return {
    tipo: b.tipo, nombre: b.nombre.trim(), serie: Number(b.serie), por_defecto: b.porDefecto, directo: b.directo, suplidos: b.suplidos,
    iva_deducible: b.ivaDeducible, iva_deducible_pct: pct && 'pct' in pct ? pct.pct : null, operacion: b.operacion || null,
    tipo_iva: b.tipoIva || null, utilizar_introduccion: b.utilizarIntroduccion, utilizar_operacion: b.utilizarOperacion,
    fecha_contable: b.fechaContable, fecha_fiscal: b.fechaFiscal, subcuenta: b.subcuenta.trim() || null,
    directo_serie: b.directoSerie ? Number(b.directoSerie) : null, directo_subcuenta: b.directoSubcuenta.trim() || null,
  }
}

// ── «Así queda el asiento»: una factura de ejemplo con la predefinida del borrador ─────────────────────────────────────

export interface TipoIvaTabla { codigo: string; nombre: string; pct: number }
export interface LineaEjemplo { cuenta: string; nombre: string; debe: number | null; haber: number | null; /** De dónde sale la cuenta, si no es fija. */ de?: string }
export interface AsientoEjemplo {
  titulo: string
  serie: number
  concepto: string
  lineas: LineaEjemplo[]
  debe: number
  haber: number
  /** El del pago/cobro directo, si está marcado. */
  directo: { serie: number | null; concepto: string; lineas: LineaEjemplo[] } | null
  notas: string[]
}

const QUE_FECHA: Record<QueFecha, string> = { introduccion: 'la de introducción', factura: 'la de la factura', operacion: 'la de la operación' }
const r2 = (x: number) => Math.round(x * 100) / 100
const AUTOLIQUIDA: ReadonlySet<Operacion> = new Set<Operacion>(['isp_interior', 'intra_bienes', 'intra_servicios', 'fuera_ue'])

/**
 * El asiento de una factura de ejemplo (base 100,00) con la predefinida del borrador: cambia al tocar cualquier campo.
 * Las cuentas que pone la ficha del tercero salen con su grupo y «la del proveedor/cliente». `cuentas` da el nombre de una
 * subcuenta del plan y la 472/477 del % (las de la empresa); sin ellas, el grupo.
 */
export function asientoDeEjemplo(b: BorradorPredefinida, c: {
  tipos: readonly TipoIvaTabla[]
  nombre: (codigo: string) => string | null
  iva: (pct: number, rol: 'soportado' | 'repercutido') => string | null
}): AsientoEjemplo {
  const recibida = b.tipo === 'recibidas'
  const quien = recibida ? 'proveedor' : 'cliente'
  const tipo = c.tipos.find((t) => t.codigo === b.tipoIva) ?? null
  const exenta = b.operacion === 'exenta'
  const pct = exenta ? 0 : tipo ? tipo.pct : 21
  const base = 100
  const cuota = r2((base * pct) / 100)
  const leido = b.ivaDeducible ? leerPct(b.ivaDeduciblePct) : null
  const ded = leido && 'pct' in leido ? leido.pct : 100
  const cuotaDed = r2((cuota * ded) / 100)
  const cuotaNo = r2(cuota - cuotaDed)
  const autoliquida = recibida && b.operacion !== '' && AUTOLIQUIDA.has(b.operacion)
  const sub = b.subcuenta.trim()
  const contra: LineaEjemplo = sub
    ? { cuenta: sub, nombre: c.nombre(sub) ?? 'Subcuenta', debe: null, haber: null, de: 'de la predefinida' }
    : { cuenta: recibida ? '6·······' : '70······', nombre: recibida ? 'La de gasto del proveedor' : 'La de venta del cliente', debe: null, haber: null, de: `la del ${quien}` }
  const ivaCuenta = (rol: 'soportado' | 'repercutido') => c.iva(pct, rol) ?? (rol === 'soportado' ? '472·····' : '477·····')
  const lineas: LineaEjemplo[] = []
  let total: number
  if (recibida) {
    lineas.push({ ...contra, debe: r2(base + cuotaNo) })
    if (pct && cuotaDed) lineas.push({ cuenta: ivaCuenta('soportado'), nombre: `IVA soportado ${pct} %${ded < 100 ? ` (el ${ded} % deducible)` : ''}`, debe: cuotaDed, haber: null })
    if (autoliquida && pct) lineas.push({ cuenta: ivaCuenta('repercutido'), nombre: `IVA autorrepercutido ${pct} %`, debe: null, haber: cuota })
    total = autoliquida ? base : r2(base + cuota)
    lineas.push({ cuenta: '400·····', nombre: 'El proveedor', debe: null, haber: total, de: 'la del proveedor' })
  } else {
    total = r2(base + cuota)
    lineas.push({ cuenta: '430·····', nombre: 'El cliente', debe: total, haber: null, de: 'la del cliente' })
    lineas.push({ ...contra, haber: base })
    if (pct) lineas.push({ cuenta: ivaCuenta('repercutido'), nombre: `IVA repercutido ${pct} %`, debe: null, haber: cuota })
  }
  const debe = r2(lineas.reduce((t, l) => t + (l.debe ?? 0), 0))
  const haber = r2(lineas.reduce((t, l) => t + (l.haber ?? 0), 0))
  const concepto = recibida ? 'Factura El proveedor · 1234' : 'Factura 1234'
  let directo: AsientoEjemplo['directo'] = null
  if (b.directo) {
    const dsub = b.directoSubcuenta.trim()
    const caja: LineaEjemplo = dsub ? { cuenta: dsub, nombre: c.nombre(dsub) ?? 'Subcuenta', debe: null, haber: null, de: 'de la predefinida' }
      : { cuenta: '57······', nombre: recibida ? 'El banco del local' : 'El banco o la caja', debe: null, haber: null }
    directo = {
      serie: b.directoSerie ? Number(b.directoSerie) : null,
      concepto: recibida ? 'Pago a El proveedor · 1234' : 'Cobro de la factura 1234',
      lineas: recibida
        ? [{ cuenta: '400·····', nombre: 'El proveedor', debe: total, haber: null }, { ...caja, haber: total }]
        : [{ ...caja, debe: total }, { cuenta: '430·····', nombre: 'El cliente', debe: null, haber: total }],
    }
  }
  const notas = [
    `Fecha contable: ${QUE_FECHA[b.fechaContable]}. Fiscal: ${QUE_FECHA[b.fechaFiscal]}.`,
    sub ? `La subcuenta de ${recibida ? 'gasto' : 'ingreso'} es la del ${quien} si su ficha la tiene; si no, la ${sub} de esta predefinida.`
      : `La subcuenta de ${recibida ? 'gasto' : 'ingreso'} la pone la ficha del ${quien}; en la factura se ve si salió del ${quien} o de la predefinida.`,
  ]
  if (!tipo && !exenta) notas.push('IVA de ejemplo al 21 %: sin tipo de IVA en la predefinida, el de cada línea de la factura.')
  if (autoliquida) notas.push('Con este tipo de operación el IVA lo declaras tú: 472 y 477 por la misma cuota.')
  return {
    titulo: `Factura de ejemplo: 100,00${pct ? ` + IVA ${pct} %` : ''}`,
    serie: Number(b.serie) || 0, concepto, lineas, debe, haber, directo, notas,
  }
}
