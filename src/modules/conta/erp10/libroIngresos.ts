// src/modules/conta/erp10/libroIngresos.ts
//
// X39 (02/12) · La salida a ERP10 de una empresa que ERP10 lleva con el LIBRO DE INGRESOS (autónomo en estimación
// directa): sin subcuentas ni asientos. Lo vio Julio el 02/12 en «Introducción de facturas expedidas» de la empresa de
// la autónoma: Año, Empresa y Actividad; Cliente, N.I.F. y Nombre; Nº factura («2026/1/573»); IVA en hasta 4 líneas;
// retención con su tipo («Profesionales»), base, % y cuota; Total; Grupo de ingresos («01 INGRESOS DE EXPLOTACIÓN»),
// Concepto e Importe. Y en Importaciones › Importación desde fichero › Facturas › Configurar Excel, los campos que se
// pueden poner en una columna. No hay campo «Serie»: la serie va dentro del Nº factura.
//
// UN SOLO EXCEL para todas las series (no uno por serie): la serie ya va en el Nº factura («2026/1/574», «2026/3/17»),
// ERP10 no tiene dónde leer otra cosa, y así se importa una vez y se comprueba una vez. La serie se repite en la AB solo
// para leerla (sin campo en la configuración: ERP10 no lee una columna que no está en ella).
//
// Los importes salen de la factura de venta de Sumied (customer_invoice) y de sus líneas, en céntimos, y se comprueban:
// las líneas suman la base y el IVA de la factura, y el total es base + IVA − retención. Una factura que no cuadra o que
// el Excel no puede llevar (rectificativa, recargo de equivalencia, suplidos, más de 4 tipos de IVA, sin NIF) no sale y
// se dice por qué; mientras haya una así, no se baja nada del mes (va entero o no va, como en el X36c).
//
// Las columnas (1 = A). Los códigos de campo son los de la configuración de expedidas que exportó ERP10 el 17/11
// (erp10Configuracion.ts) y los de Diez (diezExcel.ts, CAMPOS). Los que NO están medidos —Actividad, Grupo de ingresos,
// Cliente/proveedor, Descripción factura y si esta importación tiene «Url documento»— no van en la configuración: su
// columna está en el Excel y se asigna a mano en Configurar Excel (lo dice «La primera vez»).
//
// Puro: sin red ni base.

import { XML_EXPEDIDAS_ERP10 } from '@/modules/conta/erp10/configuracion'

export type ModoErp10 = 'plan_general' | 'libro_ingresos'

/** Cómo lleva ERP10 la contabilidad de la empresa (conta_erp10_libro_ingresos). Sin fila, el plan general. */
export type ModoSalida = {
  modo: ModoErp10
  /** El número de la actividad en ERP10 (la 2 de la autónoma). */
  actividad: string | null
  /** El grupo de ingresos de ERP10: «*» el de todas las series; una serie que va en otro, el suyo. */
  grupos: Record<string, string>
  cambiadoPor: string | null
  cambiadoEn: string | null
}

export const PLAN_GENERAL: ModoSalida = { modo: 'plan_general', actividad: null, grupos: {}, cambiadoPor: null, cambiadoEn: null }

/** Lo que devuelve la base (una fila de conta_erp10_libro_ingresos, o nada). */
export function aModoSalida(x: Record<string, unknown> | null | undefined): ModoSalida {
  if (!x) return PLAN_GENERAL
  const g = x.grupos && typeof x.grupos === 'object' && !Array.isArray(x.grupos) ? (x.grupos as Record<string, unknown>) : {}
  const txt = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
  return {
    modo: x.modo === 'libro_ingresos' ? 'libro_ingresos' : 'plan_general',
    actividad: txt(x.actividad),
    grupos: Object.fromEntries(Object.entries(g).filter(([, v]) => typeof v === 'string' && v.trim()).map(([k, v]) => [k, String(v).trim()])),
    cambiadoPor: txt(x.cambiado_por_nombre), cambiadoEn: txt(x.cambiado_en),
  }
}

/** El grupo de ingresos de una serie: el suyo o el de todas. Null si no hay ninguno. */
export const grupoDeLaSerie = (m: Pick<ModoSalida, 'grupos'>, serie: string): string | null => m.grupos[serie] ?? m.grupos['*'] ?? null

// ── Las columnas ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Cada columna del Excel (1 = A): qué lleva y su campo en la configuración de ERP10 (null: sin medir, se asigna a mano). */
export const COLUMNAS_LIBRO: readonly { col: number; que: string; campo: string | null }[] = [
  { col: 1, que: 'Fecha introducción', campo: '001' },
  { col: 2, que: 'Fecha factura', campo: '002' },
  { col: 3, que: 'Nº factura', campo: '006' },
  { col: 4, que: 'Actividad', campo: null },
  { col: 5, que: 'Grupo ingresos', campo: null },
  { col: 6, que: 'N.I.F.', campo: '003' },
  { col: 7, que: 'Nombre', campo: '005' },
  { col: 8, que: 'Cliente/proveedor', campo: null },
  { col: 9, que: 'Base I.V.A. 1', campo: '010' }, { col: 10, que: '% I.V.A. 1', campo: '011' }, { col: 11, que: 'Cuota I.V.A. 1', campo: '012' },
  { col: 12, que: 'Base I.V.A. 2', campo: '013' }, { col: 13, que: '% I.V.A. 2', campo: '014' }, { col: 14, que: 'Cuota I.V.A. 2', campo: '015' },
  { col: 15, que: 'Base I.V.A. 3', campo: '016' }, { col: 16, que: '% I.V.A. 3', campo: '017' }, { col: 17, que: 'Cuota I.V.A. 3', campo: '018' },
  { col: 18, que: 'Base I.V.A. 4', campo: '019' }, { col: 19, que: '% I.V.A. 4', campo: '020' }, { col: 20, que: 'Cuota I.V.A. 4', campo: '021' },
  { col: 21, que: 'Tipo retención', campo: '034' },
  { col: 22, que: 'Base retención', campo: '035' },
  { col: 23, que: '% retención', campo: '036' },
  { col: 24, que: 'Cuota retención', campo: '037' },
  { col: 25, que: 'Total factura', campo: '045' },
  { col: 26, que: 'Descripción factura', campo: null },
  { col: 27, que: 'Url documento', campo: null },
  { col: 28, que: 'Serie (solo para leer)', campo: null },
]
export const ANCHO_LIBRO = COLUMNAS_LIBRO.length

/** La letra de una columna (1 → A, 27 → AA). */
export function letra(col: number): string {
  let s = ''
  for (let n = col; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}

/** Las columnas que se asignan a mano en Configurar Excel (sin campo medido), en palabras. */
export const A_MANO = COLUMNAS_LIBRO.filter((c) => c.campo === null && c.col !== 28).map((c) => ({ que: c.que, letra: letra(c.col) }))

/**
 * La configuración que se carga en ERP10 (Configurar Excel › Configuración, «Facturas emitidas»): la de expedidas de
 * ERP10 (la misma raíz, Configuracion_Excel_Expedidas, y su Configuracion2 con la retención PRO del X36c), con SOLO los
 * campos medidos, cada uno en su columna del libro de ingresos. Sin subcuentas (ni la del cliente, ni ingresos, ni la
 * de la retención): el libro de ingresos no las tiene. SIN PROBAR EN ERP10: se prueba en la empresa de pruebas.
 */
export const XML_LIBRO_INGRESOS = (() => {
  const campos = COLUMNAS_LIBRO.filter((c) => c.campo).map((c) => `    <Campo${c.campo}>${c.col}</Campo${c.campo}>`).join('\n')
  const conf2 = XML_EXPEDIDAS_ERP10.match(/ {2}<Configuracion2>[\s\S]*<\/Configuracion2>\n/)?.[0] ?? ''
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Configuracion_Excel_Expedidas xmlns="Configuracion_Excel_Expedidas">\n  <Configuracion>\n${campos}\n  </Configuracion>\n${conf2}</Configuracion_Excel_Expedidas>\n`
})()

export const FICHERO_LIBRO = 'libro-de-ingresos.xlsx'
export const FICHERO_CONFIGURACION_LIBRO = 'ConfiguracionLibroIngresos.XML'

// ── Las facturas ─────────────────────────────────────────────────────────────────────────────────────────────────

export type LineaLibro = { concepto: string; base: number; ivaPct: number; cuota: number; retencionPct: number | null }

/** Una factura de venta de Sumied, como la lee el servicio (importes en euros, como en la base). */
export type FacturaLibro = {
  id: string
  entryId: string | null
  estado: string
  tipo: string
  rectifica: boolean
  ejercicio: number | null
  serie: string
  numero: number | null
  numeroTexto: string | null
  fecha: string
  nif: string | null
  nombre: string | null
  base: number
  iva: number
  recargo: number
  retencion: number
  suplidos: number
  total: number
  lineas: LineaLibro[]
}

export type LeidaLibro = {
  id: string; entryId: string | null; serie: string; numero: string; fecha: string; nif: string; nombre: string; grupo: string | null
  /** En céntimos. */
  iva: { pct: number; base: number; cuota: number }[]
  retencion: { base: number; pct: number; cuota: number } | null
  base: number; cuotas: number; total: number
  descripcion: string
}
export type NoSaleLibro = { id: string; numero: string; porque: string }

const cent = (x: number) => Math.round(Number(x) * 100)
const eur = (x: number) => x / 100

/** «AAAA/serie/número», como lo escribe ERP10 («2026/1/574»): el de la factura si ya lo es; si no, armado. */
export function numeroLibro(f: Pick<FacturaLibro, 'ejercicio' | 'serie' | 'numero' | 'numeroTexto'>): string {
  const t = (f.numeroTexto ?? '').trim()
  if (/^\d{4}\/[^/\s]+\/\d+$/.test(t)) return t
  if (f.ejercicio && f.serie && f.numero != null) return `${f.ejercicio}/${f.serie}/${f.numero}`
  return t
}

/** El largo que se deja a la descripción (lo que admite ERP10 no está medido: 250, como el concepto de un asiento). */
export const LARGO_DESCRIPCION = 250

/** La descripción de la factura: sus líneas, una detrás de otra. */
export function descripcion(lineas: readonly Pick<LineaLibro, 'concepto'>[]): string {
  const t = lineas.map((l) => l.concepto.replace(/\s+/g, ' ').trim()).filter(Boolean).join(' · ')
  return t.length > LARGO_DESCRIPCION ? `${t.slice(0, LARGO_DESCRIPCION - 1)}…` : t
}

/** Lee una factura para el libro de ingresos. Lo que no puede ir en el Excel devuelve su porqué. */
export function leerFacturaLibro(f: FacturaLibro, m: Pick<ModoSalida, 'grupos'>): LeidaLibro | NoSaleLibro {
  const numero = numeroLibro(f)
  const no = (porque: string): NoSaleLibro => ({ id: f.id, numero, porque })
  if (!numero) return no('No tiene número de factura.')
  if (f.estado === 'borrador') return no('Es un borrador: no está emitida.')
  if (f.rectifica || f.tipo === 'rectificativa') return no('Es una rectificativa, y el Excel no la lleva. Métela a mano en ERP10.')
  if (cent(f.recargo) !== 0) return no('Lleva recargo de equivalencia, y el Excel no lo lleva. Métela a mano en ERP10.')
  if (cent(f.suplidos) !== 0) return no('Lleva suplidos, y el Excel no los lleva. Métela a mano en ERP10.')
  const nif = (f.nif ?? '').trim()
  if (!nif) return no('Al cliente le falta el NIF en la factura. Ponlo en su ficha o métela a mano en ERP10.')
  if (!f.lineas.length) return no('No tiene líneas.')

  const iva = new Map<number, { base: number; cuota: number }>()
  let retBase = 0
  const pcts = new Set<number>()
  for (const l of f.lineas) {
    const x = iva.get(Number(l.ivaPct)) ?? { base: 0, cuota: 0 }
    x.base += cent(l.base); x.cuota += cent(l.cuota)
    iva.set(Number(l.ivaPct), x)
    if (l.retencionPct != null) { retBase += cent(l.base); pcts.add(Number(l.retencionPct)) }
  }
  if (iva.has(0)) return no('Lleva una línea sin IVA (exenta o no sujeta), y el Excel no dice por qué. Métela a mano en ERP10.')
  if (iva.size > 4) return no(`Lleva ${iva.size} tipos de IVA y el Excel admite 4. Métela a mano en ERP10.`)
  const ivas = [...iva].sort(([a], [b]) => b - a).map(([pct, x]) => ({ pct, base: x.base, cuota: x.cuota }))
  const base = ivas.reduce((t, x) => t + x.base, 0)
  const cuotas = ivas.reduce((t, x) => t + x.cuota, 0)
  if (base !== cent(f.base)) return no(`Sus líneas suman ${importeTxt(base)} € de base y la factura dice ${importeTxt(cent(f.base))} €. No sale.`)
  if (cuotas !== cent(f.iva)) return no(`Sus líneas suman ${importeTxt(cuotas)} € de IVA y la factura dice ${importeTxt(cent(f.iva))} €. No sale.`)

  const cuotaRet = cent(f.retencion)
  let retencion: LeidaLibro['retencion'] = null
  if (cuotaRet !== 0 || retBase !== 0) {
    if (pcts.size !== 1) return no('Lleva retención con más de un %, y el Excel admite uno. Métela a mano en ERP10.')
    const pct = [...pcts][0]
    if (!(pct > 0) || retBase <= 0) return no('Lleva retención sin su base o su %. No sale.')
    // Cada línea redondea la suya: un céntimo de margen por línea como mucho.
    if (Math.abs(Math.round((retBase * pct) / 100) - cuotaRet) > Math.max(1, f.lineas.length)) return no(`La retención no es el ${pct} % de su base. No sale.`)
    retencion = { base: retBase, pct, cuota: cuotaRet }
  }
  if (base + cuotas - cuotaRet !== cent(f.total)) {
    return no(cuotaRet ? 'El total no es base más IVA menos la retención. No sale.' : 'El total no es base más IVA. No sale.')
  }
  if (cent(f.total) <= 0) return no('El total de la factura no es positivo.')
  return {
    id: f.id, entryId: f.entryId, serie: f.serie, numero, fecha: f.fecha, nif, nombre: (f.nombre ?? '').trim(), grupo: grupoDeLaSerie(m, f.serie),
    iva: ivas, retencion, base, cuotas, total: cent(f.total), descripcion: descripcion(f.lineas),
  }
}

/** La fila del Excel de una factura leída: cada dato en su columna (COLUMNAS_LIBRO). */
export function filaLibro(x: LeidaLibro, o: { actividad: string | null; url?: string | null }): (string | number)[] {
  const f: (string | number)[] = Array(ANCHO_LIBRO).fill('')
  const poner = (col: number, v: string | number | null | undefined) => { f[col - 1] = v ?? '' }
  const dia = `${x.fecha}T12:00:00.000Z`
  poner(1, dia); poner(2, dia); poner(3, x.numero)
  poner(4, o.actividad ? Number(o.actividad) : ''); poner(5, x.grupo ?? '')
  poner(6, x.nif); poner(7, x.nombre)
  x.iva.forEach((i, k) => { poner(9 + k * 3, eur(i.base)); poner(10 + k * 3, i.pct); poner(11 + k * 3, eur(i.cuota)) })
  if (x.retencion) { poner(21, 'PRO'); poner(22, eur(x.retencion.base)); poner(23, x.retencion.pct); poner(24, eur(x.retencion.cuota)) }
  poner(25, eur(x.total)); poner(26, x.descripcion); poner(27, o.url ?? ''); poner(28, x.serie)
  return f
}

// ── El mes ───────────────────────────────────────────────────────────────────────────────────────────────────────

export type TotalSerie = { serie: string; n: number; base: number; iva: number; retencion: number; total: number; primero: string; ultimo: string }

export type LibroDelMes = {
  leidas: LeidaLibro[]
  noSalen: NoSaleLibro[]
  /** Las series con su recuento y sus sumas (en céntimos), en orden. */
  series: TotalSerie[]
  /** Las series que no tienen grupo de ingresos (ni el suyo ni el de todas). */
  sinGrupo: string[]
}

const porNumero = (a: string, b: string) => a.localeCompare(b, 'es', { numeric: true })

/** Las facturas del mes para el libro de ingresos: las que salen, las que no y las sumas de cada serie. */
export function libroDelMes(facturas: readonly FacturaLibro[], m: Pick<ModoSalida, 'grupos'>): LibroDelMes {
  const leidas: LeidaLibro[] = []
  const noSalen: NoSaleLibro[] = []
  for (const f of facturas) {
    const x = leerFacturaLibro(f, m)
    if ('porque' in x) noSalen.push(x); else leidas.push(x)
  }
  leidas.sort((a, b) => porNumero(a.serie, b.serie) || a.fecha.localeCompare(b.fecha) || porNumero(a.numero, b.numero))
  noSalen.sort((a, b) => porNumero(a.numero, b.numero))
  const mapa = new Map<string, TotalSerie>()
  for (const x of leidas) {
    const t = mapa.get(x.serie) ?? { serie: x.serie, n: 0, base: 0, iva: 0, retencion: 0, total: 0, primero: x.numero, ultimo: x.numero }
    t.n++; t.base += x.base; t.iva += x.cuotas; t.retencion += x.retencion?.cuota ?? 0; t.total += x.total; t.ultimo = x.numero
    mapa.set(x.serie, t)
  }
  const series = [...mapa.values()].sort((a, b) => porNumero(a.serie, b.serie))
  const sinGrupo = series.filter((s) => !grupoDeLaSerie(m, s.serie)).map((s) => s.serie)
  return { leidas, noSalen, series, sinGrupo }
}

/** Si el mes no puede bajarse, por qué (en palabras); null si se puede. Va entero o no va. */
export function porQueNoSale(l: LibroDelMes, m: Pick<ModoSalida, 'actividad'>): string | null {
  if (!m.actividad) return 'Falta la actividad de ERP10. Ponla en Ajustes › Ejercicio › Salida a ERP10.'
  if (l.sinGrupo.length) {
    return `Falta el grupo de ingresos de ${l.sinGrupo.length === 1 ? `la serie ${l.sinGrupo[0]}` : `las series ${l.sinGrupo.join(', ')}`}. Ponlo en Ajustes › Ejercicio › Salida a ERP10.`
  }
  if (l.noSalen.length) {
    const una = (x: NoSaleLibro) => `${x.numero || 'sin número'}: ${x.porque}`
    return l.noSalen.length === 1 ? `No sale nada: la factura ${una(l.noSalen[0])}`
      : `No sale nada: ${l.noSalen.length} facturas no pueden ir en el Excel (${l.noSalen.slice(0, 3).map(una).join(' · ')}${l.noSalen.length > 3 ? '…' : ''}).`
  }
  if (!l.leidas.length) return 'Este mes no hay facturas emitidas.'
  return null
}

/** 1234.5 € en céntimos → «1.234,50». */
export function importeTxt(cents: number): string {
  const c = Math.round(Math.abs(cents))
  return `${cents < 0 ? '−' : ''}${String(Math.floor(c / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${String(c % 100).padStart(2, '0')}`
}

const facturasTxt = (n: number) => `${n} ${n === 1 ? 'factura' : 'facturas'}`

/** Lo que hay que ver en ERP10 de cada serie, en una frase: «Serie 1: 58 facturas, de la 2026/1/574 a la 2026/1/631, total 5.621,20 €». */
export function fraseSerie(t: TotalSerie): string {
  const rango = t.n === 1 ? `la ${t.primero}` : `de la ${t.primero} a la ${t.ultimo}`
  return `Serie ${t.serie}: ${facturasTxt(t.n)}, ${rango}, base ${importeTxt(t.base)} €, IVA ${importeTxt(t.iva)} €${t.retencion ? `, retención ${importeTxt(t.retencion)} €` : ''}, total ${importeTxt(t.total)} €`
}

/** La hoja de comprobación: una fila por serie y la suma, con títulos. */
export function hojaComprobacion(l: LibroDelMes): (string | number)[][] {
  const filas: (string | number)[][] = [['Serie', 'Facturas', 'Primera', 'Última', 'Base', 'IVA', 'Retención', 'Total']]
  for (const t of l.series) filas.push([t.serie, t.n, t.primero, t.ultimo, eur(t.base), eur(t.iva), eur(t.retencion), eur(t.total)])
  const s = l.series.reduce((a, t) => ({ n: a.n + t.n, base: a.base + t.base, iva: a.iva + t.iva, ret: a.ret + t.retencion, total: a.total + t.total }), { n: 0, base: 0, iva: 0, ret: 0, total: 0 })
  filas.push(['Todas', s.n, '', '', eur(s.base), eur(s.iva), eur(s.ret), eur(s.total)])
  return filas
}
