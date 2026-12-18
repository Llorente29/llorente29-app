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
// ERP10 no tiene dónde leer otra cosa, y así se importa una vez y se comprueba una vez.
//
// Los importes salen de la factura de venta de Sumied (customer_invoice) y de sus líneas, en céntimos, y se comprueban:
// las líneas suman la base y el IVA de la factura, y el total es base + IVA − retención. Una factura que no cuadra o que
// el Excel no puede llevar (suplidos, sin NIF; RECT1: más de un tipo de IVA, línea al 0 % o recargo, que sí van por la API)
// no sale y se dice por qué; mientras haya una así, no se baja nada del mes (va entero o no va, como en el X36c).
//
// Las columnas, en el orden que midió Julio, y su configuración (XML_LIBRO_INGRESOS), la que exportó él de ERP10. El PDF
// no tiene campo en esta importación: se adjunta aparte, en un ZIP con un PDF por factura nombrado por su número.
//
// Puro: sin red ni base.

import { huellaFila } from './erp10Ficheros.ts'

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
//
// El orden que midió Julio el 02/12 en Configurar Excel de la importación de facturas del libro de ingresos (la de la
// empresa del autónomo; su configuración es otra, «Configuracion_Excel_EST», y NO tiene campo para el PDF). Los códigos
// de cada campo, los de XML_LIBRO_INGRESOS (abajo).

/** Cada columna del Excel (1 = A), con el nombre del campo tal como sale en Configurar Excel. */
export const COLUMNAS_LIBRO: readonly { col: number; campo: string; grupo: string }[] = [
  { col: 1, campo: 'Fecha introducción', grupo: 'Datos factura' },
  { col: 2, campo: 'Fecha factura', grupo: 'Datos factura' },
  { col: 3, campo: 'Nº factura', grupo: 'Datos factura' },
  { col: 4, campo: 'Actividad', grupo: 'Datos factura' },
  { col: 5, campo: 'N.I.F.', grupo: 'Datos factura' },
  { col: 6, campo: 'Nombre', grupo: 'Datos factura' },
  { col: 7, campo: 'Grupo ingresos/gastos', grupo: 'Datos factura' },
  { col: 8, campo: 'Base (I.V.A. 1)', grupo: 'Datos I.V.A.' },
  { col: 9, campo: '% (I.V.A. 1)', grupo: 'Datos I.V.A.' },
  { col: 10, campo: 'Cuota (I.V.A. 1)', grupo: 'Datos I.V.A.' },
  { col: 11, campo: 'Tipo retención', grupo: 'Datos retención' },
  { col: 12, campo: 'Base (retención)', grupo: 'Datos retención' },
  { col: 13, campo: '% (retención)', grupo: 'Datos retención' },
  { col: 14, campo: 'Cuota (retención)', grupo: 'Datos retención' },
  { col: 15, campo: 'Total factura', grupo: 'Datos factura' },
  { col: 16, campo: 'Descripción factura', grupo: 'Otros datos de la factura' },
]
export const ANCHO_LIBRO = COLUMNAS_LIBRO.length

/** La letra de una columna (1 → A, 27 → AA). */
export function letra(col: number): string {
  let s = ''
  for (let n = col; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}

/** La tabla «campo → columna» para asignarla a mano en Configurar Excel. */
export const CAMPO_A_COLUMNA = COLUMNAS_LIBRO.map((c) => ({ campo: c.campo, grupo: c.grupo, letra: letra(c.col) }))

/**
 * La configuración de la importación del libro de ingresos, TAL CUAL la exportó Julio de ERP10 el 02/12, rellena con
 * estas columnas (Campo001 Fecha introducción … Campo048 Descripción). La retención: ERP10 corta el tipo a 10 letras y
 * guardó «Profesiona» (Configuracion2 › Campo029): la columna K lleva exactamente eso.
 */
export const XML_LIBRO_INGRESOS = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<Configuracion_Excel_EST xmlns=\"Configuracion_Excel_EST\">\n  <Configuracion>\n    <Campo001>1</Campo001>\n    <Campo002>2</Campo002>\n    <Campo003>5</Campo003>\n    <Campo005>6</Campo005>\n    <Campo006>3</Campo006>\n    <Campo007>7</Campo007>\n    <Campo034>15</Campo034>\n    <Campo033>4</Campo033>\n    <Campo029>11</Campo029>\n    <Campo030>12</Campo030>\n    <Campo031>13</Campo031>\n    <Campo032>14</Campo032>\n    <Campo048>16</Campo048>\n    <Campo009>8</Campo009>\n    <Campo010>9</Campo010>\n    <Campo011>10</Campo011>\n  </Configuracion>\n  <Configuracion2>\n    <Campo008><Emitidas/><Recibidas/></Campo008>\n    <Campo029>\n      <Situacion><Valor01>0</Valor01><Valor02>0</Valor02><Valor03>Profesiona</Valor03></Situacion>\n      <Valor01>Profesiona</Valor01>\n    </Campo029>\n    <Campo047><TipoIdentificacion/></Campo047>\n    <Campo050><Emitidas/><Recibidas/></Campo050>\n    <Campo051><TipoExencion/></Campo051>\n    <Campo055><TipoFacturaRectificativa/></Campo055>\n    <Campo056><TipoRectificacion/></Campo056>\n  </Configuracion2>\n</Configuracion_Excel_EST>\n"

/** El tipo de retención de profesionales, como lo guarda ERP10 (cortado a 10 letras). */
export const RETENCION_PROFESIONALES = 'Profesiona'

export const FICHERO_CONFIGURACION_LIBRO = 'ConfiguracionLibroIngresos.XML'
export const FICHERO_LIBRO = 'libro-de-ingresos.xlsx'
export const FICHERO_PDFS = 'pdf-libro-de-ingresos.zip'

/** El nombre del PDF de una factura en el ZIP: su número con «_» («2026/1/574» → «2026_1_574.pdf»). */
export const nombrePdfLibro = (numero: string) => `${numero.replace(/[\\/:*?"<>|\s]+/g, '_')}.pdf`

// ── Las facturas ─────────────────────────────────────────────────────────────────────────────────────────────────

/** RECT1 · `recargoPct`: el % del recargo de equivalencia de la línea (customer_invoice_line.surcharge_pct); 0 o nada, sin recargo. */
export type LineaLibro = { concepto: string; base: number; ivaPct: number; cuota: number; retencionPct: number | null; recargoPct?: number | null }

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
  /** La ruta del PDF de la factura en el almacén (conta-documentos); null si no lo tiene. */
  pdf: string | null
  lineas: LineaLibro[]
  /** ACT1 · Entró por una importación (no la emitió Sumied): su actividad no la decide la serie ni el catálogo. */
  importada?: boolean
  /** RECT1 · La factura que corrige una rectificativa (su serie y su número): su grupo de ingresos es el de esa serie. */
  corrige?: { serie: string; numero: string | null } | null
}

export type LeidaLibro = {
  id: string; entryId: string | null; serie: string; numero: string; fecha: string; nif: string; nombre: string; grupo: string | null
  /** En céntimos. RECT1 · El recargo de equivalencia va en su tramo (`recargoPct` y `recargo`, solo si lo lleva). */
  iva: { pct: number; base: number; cuota: number; recargoPct?: number; recargo?: number }[]
  retencion: { base: number; pct: number; cuota: number } | null
  base: number; cuotas: number; total: number
  descripcion: string
  pdf: string | null
  /** RECT1 · Es una rectificativa: va con sus importes con signo (la que resta, en negativo). Solo si lo es. */
  rectificativa?: boolean
  /** RECT1 · La suma del recargo de equivalencia, en céntimos. Solo si lo lleva. */
  recargo?: number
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

/**
 * Lee una factura para el libro de ingresos. Lo que no puede ir a ERP10 devuelve su porqué.
 *
 * RECT1 (18/12) · Antes también se paraban aquí la rectificativa, el recargo de equivalencia, la línea al 0 % y la factura con
 * más de un tipo de I.V.A., porque el Excel no los lleva. La API sí (FacturaEmitida: Base1..4, BaseRecargo1..4 y
 * FacturaRectificativa, medido en la 99999), así que aquí solo queda lo que no puede ir por ningún camino; lo que solo el Excel
 * no lleva lo dice porQueNoVaEnExcel. Una rectificativa va con su signo, como ERP10 guarda las de la serie 2 de la autónoma
 * (la que resta, en negativo), y con el grupo de ingresos de la serie de la factura que corrige.
 */
export function leerFacturaLibro(f: FacturaLibro, m: Pick<ModoSalida, 'grupos'>): LeidaLibro | NoSaleLibro {
  const numero = numeroLibro(f)
  const no = (porque: string): NoSaleLibro => ({ id: f.id, numero, porque })
  const rectificativa = f.rectifica || f.tipo === 'rectificativa'
  if (!numero) return no('No tiene número de factura.')
  if (f.estado === 'borrador') return no('Es un borrador: no está emitida.')
  if (cent(f.suplidos) !== 0) return no('Lleva suplidos, y ERP10 no los lleva en el libro de ingresos. Métela a mano en ERP10.')
  const nif = (f.nif ?? '').trim()
  if (!nif) return no('Al cliente le falta el NIF en la factura. Ponlo en su ficha o métela a mano en ERP10.')
  if (!f.lineas.length) return no('No tiene líneas.')
  if (!f.pdf) return no('No tiene su PDF en Sumied, y el PDF se adjunta en ERP10. Genéralo en la factura.')

  const iva = new Map<number, { base: number; cuota: number; recargoPct: number; recargo: number }>()
  // 18/12 · Las líneas guardan el % de recargo de su tipo (customer_invoice_line.surcharge_pct: 5,20 en las 92 líneas de las 58
  // de diciembre de la autónoma) aunque el cliente no esté en recargo de equivalencia; el que se cobra es el de la factura
  // (surcharge_amount). Sin recargo en la factura, el de las líneas no cuenta (si no, las 58 salían como «han cambiado»).
  const conRecargo = cent(f.recargo) !== 0
  let retBase = 0
  const pcts = new Set<number>()
  for (const l of f.lineas) {
    const pct = Number(l.ivaPct)
    const x = iva.get(pct) ?? { base: 0, cuota: 0, recargoPct: 0, recargo: 0 }
    x.base += cent(l.base); x.cuota += cent(l.cuota)
    const rp = conRecargo ? Number(l.recargoPct ?? 0) : 0
    if (rp) {
      if (x.recargoPct && x.recargoPct !== rp) return no(`Lleva dos % de recargo en el tipo del ${pct} %. No sale.`)
      x.recargoPct = rp
    }
    iva.set(pct, x)
    if (l.retencionPct != null) { retBase += cent(l.base); pcts.add(Number(l.retencionPct)) }
  }
  if (iva.size > 4) return no(`Lleva ${iva.size} tipos de I.V.A., y ERP10 admite 4 por factura. Métela a mano en ERP10.`)
  // El recargo de cada tramo: su % de la base del tramo, como lo calcula la factura (customer_invoice.surcharge_amount).
  for (const x of iva.values()) if (x.recargoPct) x.recargo = Math.round((x.base * x.recargoPct) / 100)
  const ivas = [...iva].sort(([a], [b]) => b - a).map(([pct, x]) => ({ pct, base: x.base, cuota: x.cuota, ...(x.recargoPct ? { recargoPct: x.recargoPct, recargo: x.recargo } : {}) }))
  const base = ivas.reduce((t, x) => t + x.base, 0)
  const cuotas = ivas.reduce((t, x) => t + x.cuota, 0)
  const recargo = ivas.reduce((t, x) => t + (x.recargo ?? 0), 0)
  if (base !== cent(f.base)) return no(`Sus líneas suman ${importeTxt(base)} € de base y la factura dice ${importeTxt(cent(f.base))} €. No sale.`)
  if (cuotas !== cent(f.iva)) return no(`Sus líneas suman ${importeTxt(cuotas)} € de IVA y la factura dice ${importeTxt(cent(f.iva))} €. No sale.`)
  // Un céntimo de margen por tramo en el recargo (cada línea redondea el suyo).
  if (Math.abs(recargo - cent(f.recargo)) > ivas.length) {
    return no(`Sus líneas dan ${importeTxt(recargo)} € de recargo y la factura dice ${importeTxt(cent(f.recargo))} €. No sale.`)
  }
  // El recargo, el de la factura: el céntimo de redondeo va al primer tramo que lo lleva.
  if (recargo !== cent(f.recargo)) {
    const t = ivas.find((x) => x.recargo)
    if (!t) return no(`La factura dice ${importeTxt(cent(f.recargo))} € de recargo y ninguna línea lo lleva. No sale.`)
    t.recargo = (t.recargo ?? 0) + cent(f.recargo) - recargo
  }
  const recargoFactura = cent(f.recargo)

  const cuotaRet = cent(f.retencion)
  let retencion: LeidaLibro['retencion'] = null
  if (cuotaRet !== 0 || retBase !== 0) {
    if (pcts.size !== 1) return no('Lleva retención con más de un %, y ERP10 admite uno. Métela a mano en ERP10.')
    const pct = [...pcts][0]
    // La base de la retención va con el signo de la factura (en una rectificativa que resta, en negativo).
    if (!(pct > 0) || retBase === 0 || (cuotaRet !== 0 && Math.sign(cuotaRet) !== Math.sign(retBase))) return no('Lleva retención sin su base o su %. No sale.')
    // Cada línea redondea la suya: un céntimo de margen por línea como mucho.
    if (Math.abs(Math.round((retBase * pct) / 100) - cuotaRet) > Math.max(1, f.lineas.length)) return no(`La retención no es el ${pct} % de su base. No sale.`)
    retencion = { base: retBase, pct, cuota: cuotaRet }
  }
  if (base + cuotas + recargoFactura - cuotaRet !== cent(f.total)) {
    return no(recargoFactura ? 'El total no es base más IVA y recargo menos la retención. No sale.' : cuotaRet ? 'El total no es base más IVA menos la retención. No sale.' : 'El total no es base más IVA. No sale.')
  }
  if (!rectificativa && cent(f.total) <= 0) return no('El total de la factura no es positivo.')
  if (rectificativa && cent(f.total) === 0 && base === 0) return no('Es una rectificativa sin importes (corrige solo datos): en el libro de ingresos no hay nada que apuntar.')
  const grupo = rectificativa && f.corrige?.serie ? grupoDeLaSerie(m, f.corrige.serie) : grupoDeLaSerie(m, f.serie)
  return {
    id: f.id, entryId: f.entryId, serie: f.serie, numero, fecha: f.fecha, nif, nombre: (f.nombre ?? '').trim(), grupo,
    iva: ivas, retencion, base, cuotas, total: cent(f.total), descripcion: descripcion(f.lineas), pdf: f.pdf,
    ...(rectificativa ? { rectificativa: true } : {}), ...(recargoFactura ? { recargo: recargoFactura } : {}),
  }
}

/**
 * RECT1 · Lo que el Excel del libro de ingresos (X39) no puede llevar, aunque la API sí: sus columnas son las que midió Julio el
 * 02/12 (un tipo de I.V.A., sin recargo, sin causa de exención). Null si cabe en el Excel. La rectificativa cabe: va en negativo
 * en las mismas columnas, como las de la serie 2 que ya tiene ERP10.
 */
export function porQueNoVaEnExcel(x: LeidaLibro): string | null {
  if (x.iva.length > 1) return `Lleva ${x.iva.length} tipos de IVA y el Excel lleva uno: mándala con «Mandar a ERP10».`
  if (x.iva.some((i) => i.pct === 0)) return 'Lleva una línea sin IVA (exenta o no sujeta), y el Excel no dice por qué: mándala con «Mandar a ERP10».'
  if (x.recargo) return 'Lleva recargo de equivalencia, y el Excel no lo lleva: mándala con «Mandar a ERP10».'
  return null
}

/** La fila del Excel de una factura leída: cada dato en su columna (COLUMNAS_LIBRO, A a P). */
export function filaLibro(x: LeidaLibro, o: { actividad: string | null }): (string | number)[] {
  const f: (string | number)[] = Array(ANCHO_LIBRO).fill('')
  const poner = (col: number, v: string | number | null | undefined) => { f[col - 1] = v ?? '' }
  const dia = `${x.fecha}T12:00:00.000Z`
  poner(1, dia); poner(2, dia); poner(3, x.numero)
  poner(4, o.actividad ? Number(o.actividad) : ''); poner(5, x.nif); poner(6, x.nombre); poner(7, x.grupo ?? '')
  const i = x.iva[0]
  if (i) { poner(8, eur(i.base)); poner(9, i.pct); poner(10, eur(i.cuota)) }
  if (x.retencion) { poner(11, RETENCION_PROFESIONALES); poner(12, eur(x.retencion.base)); poner(13, x.retencion.pct); poner(14, eur(x.retencion.cuota)) }
  poner(15, eur(x.total)); poner(16, x.descripcion)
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

/**
 * Las facturas del mes para el libro de ingresos: las que salen, las que no y las sumas de cada serie. RECT1 · `via`: por la API
 * (lo que admite FacturaEmitida) o por el Excel (además, porQueNoVaEnExcel). Sin decirlo, el Excel, que es lo más estricto.
 */
export function libroDelMes(facturas: readonly FacturaLibro[], m: Pick<ModoSalida, 'grupos'>, via: 'api' | 'excel' = 'excel'): LibroDelMes {
  const leidas: LeidaLibro[] = []
  const noSalen: NoSaleLibro[] = []
  for (const f of facturas) {
    const x = leerFacturaLibro(f, m)
    const enExcel = 'porque' in x || via === 'api' ? null : porQueNoVaEnExcel(x)
    if ('porque' in x) noSalen.push(x)
    else if (enExcel) noSalen.push({ id: x.id, numero: x.numero, porque: enExcel })
    else leidas.push(x)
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
      : `No sale nada: ${l.noSalen.length} facturas no pueden ir (${l.noSalen.slice(0, 3).map(una).join(' · ')}${l.noSalen.length > 3 ? '…' : ''}).`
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

// ── SAL1 · Lo que ya salió ───────────────────────────────────────────────────────────────────────────────────────
//
// Hasta el SAL1 (16/12) lo que salía por aquí no quedaba apuntado («si lo bajas dos veces, impórtalo una sola»). Ahora cada
// factura que sale queda apuntada en la base (conta_erp10_libro_salida y su _factura, con la huella de su fila) y el mes se
// reparte en tres: lo que ERP10 ya tiene (la última lectura de ERP10 la casó con la factura de Sumied:
// conta_estimacion_erp10, «ya_guardada»), lo que ya salió por aquí y ERP10 todavía no ha devuelto, y lo que falta por salir.
// El Excel lleva solo lo que falta. Una salida que no se llegó a importar se deshace, con su motivo, y vuelve a faltar.

/** Una salida del libro de ingresos (conta_erp10_libro_salida). Importes en euros, como en la base. */
export type SalidaLibro = {
  id: string
  mes: string
  via: 'excel' | 'api'
  fichero: string | null
  facturas: number
  total: number
  creadoPor: string | null
  creadoEn: string
  retiradaEn: string | null
  retiradaPor: string | null
  retiradaMotivo: string | null
}

/** Una factura viva de una salida (conta_erp10_libro_salida_factura, estado «salida»). */
export type SalidaFacturaLibro = { salidaId: string; invoiceId: string; numero: string; huella: string }

export type RepartoDelMes = {
  /** Las que faltan por salir: las que lleva el Excel. */
  porSalir: FacturaLibro[]
  /** Las que ya salieron por aquí y ERP10 todavía no ha devuelto en una lectura. */
  salidas: { factura: FacturaLibro; salida: SalidaLibro }[]
  /** Las que ERP10 ya tiene (vistas en la última lectura de ERP10), hayan salido por aquí o no. */
  enErp10: FacturaLibro[]
}

/** Reparte las facturas del mes: ya en ERP10, ya salidas por aquí o por salir. Lo que ERP10 tiene manda sobre lo apuntado. */
export function repartoDelMes(
  facturas: readonly FacturaLibro[], salidas: readonly SalidaLibro[], vivas: readonly SalidaFacturaLibro[], enErp10: ReadonlySet<string>,
): RepartoDelMes {
  const porId = new Map(salidas.map((s) => [s.id, s]))
  const viva = new Map(vivas.map((v) => [v.invoiceId, v]))
  const r: RepartoDelMes = { porSalir: [], salidas: [], enErp10: [] }
  for (const f of facturas) {
    if (enErp10.has(f.id)) { r.enErp10.push(f); continue }
    const v = viva.get(f.id)
    const s = v ? porId.get(v.salidaId) : undefined
    if (s && !s.retiradaEn) r.salidas.push({ factura: f, salida: s }); else r.porSalir.push(f)
  }
  return r
}

/**
 * La huella de la fila de una factura en el Excel (SHA-256 de la fila, la misma que se apunta al salir). RECT1 · Una que solo
 * sale por la API (más de un tipo de I.V.A. o recargo) lleva detrás los tramos que la fila no tiene, para que un cambio en ellos
 * se vea; la de un solo tipo sin recargo, la de siempre (las huellas ya apuntadas no cambian).
 */
export function huellaLibro(x: LeidaLibro, o: { actividad: string | null }): Promise<string> {
  const fila = filaLibro(x, o)
  if (x.iva.length > 1 || x.recargo) for (const i of x.iva) fila.push(i.pct, eur(i.base), eur(i.cuota), i.recargoPct ?? 0, eur(i.recargo ?? 0))
  return huellaFila(fila)
}

/**
 * Las facturas que han cambiado desde que salieron: la fila que saldría hoy ya no es la que salió (o ya no podría salir).
 * ERP10 tiene la de entonces: hay que corregirla allí a mano. Devuelve su número y qué pasa, en orden.
 */
export async function cambiadasTrasSalir(
  facturas: readonly FacturaLibro[], vivas: readonly SalidaFacturaLibro[], m: Pick<ModoSalida, 'grupos' | 'actividad'>,
): Promise<{ numero: string; porque: string }[]> {
  const viva = new Map(vivas.map((v) => [v.invoiceId, v]))
  const out: { numero: string; porque: string }[] = []
  for (const f of facturas) {
    const v = viva.get(f.id)
    if (!v) continue
    const x = leerFacturaLibro(f, m)
    if ('porque' in x) { out.push({ numero: v.numero, porque: `Ha cambiado desde que salió y ya no podría salir: ${x.porque}` }); continue }
    if ((await huellaLibro(x, m)) !== v.huella) out.push({ numero: v.numero, porque: 'Ha cambiado desde que salió: ERP10 tiene la de antes. Corrígela allí.' })
  }
  return out.sort((a, b) => porNumero(a.numero, b.numero))
}

/** «16/12/2026 a las 09:12» de una fecha ISO, en hora de Madrid. */
export function cuandoTxt(iso: string): string {
  const d = new Date(iso)
  const p = Object.fromEntries(new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
    .formatToParts(d).map((x) => [x.type, x.value]))
  return `${p.day}/${p.month}/${p.year} a las ${p.hour}:${p.minute}`
}

/** Una salida en una frase: «16/12/2026 a las 09:12, Julio: 58 facturas, 6.123,45 € (libro-de-ingresos.xlsx)». */
export function fraseSalida(s: SalidaLibro): string {
  const donde = s.via === 'api' ? 'por la API' : (s.fichero ?? 'Excel')
  return `${cuandoTxt(s.creadoEn)}${s.creadoPor ? `, ${s.creadoPor}` : ''}: ${facturasTxt(s.facturas)}, ${importeTxt(cent(s.total))} € (${donde})`
}
