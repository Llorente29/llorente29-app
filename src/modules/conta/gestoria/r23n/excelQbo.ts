// src/modules/conta/gestoria/r23n/excelQbo.ts
//
// R23v (Julio, 01/12: «el Excel es muy malo»; QBO quiere ver sobre todo los CONCEPTOS de cada factura) · El Excel de «Lo que
// se factura en <mes>», para QBO: presentable y cómodo para revisar. Un libro con varias hojas:
//   · Resumen: la empresa y el mes, cuándo se hizo, el cuadre (las mismas líneas y cifras que la pantalla) y los totales por serie.
//   · Facturas: una fila por factura (nº, serie, cliente, NIF, base, IVA, total, líneas y si está revisada).
//   · Conceptos: una fila por LÍNEA de factura, con el texto tal como sale en la factura y de qué cobro viene.
//   · Por concepto: cuántas líneas y cuánto se factura de cada concepto.
//   · Simplificadas, Suplidos, Pagos anteriores y Pendientes (esta, solo si los hay).
// R23w (Julio, 01/12: QBO ha visto errores) · Lo cobrado por GoCardless, aparte de lo del banco y la tarjeta: en «Resumen», la
// tabla «Cobrado por» con el subtotal de cada vía; la hoja «Cobros», un cobro por fila con su columna «Cobrado por» (se filtra
// por ella y el total del pie suma lo filtrado); y en «Facturas», de dónde vienen los cobros de cada una («GoCardless y banco»).
// Solo presenta: NO calcula ninguna cifra nueva. El cuadre es el de resumen.ts; las facturas y sus líneas, las de la revisión
// (r22/borradores.ts), las mismas del PDF de las facturas y del Excel de «Revisar las facturas». Cada hoja: cabecera en negrita
// con el color de Sumied y congelada, filtros, anchos ajustados, importes «#.##0,00 €», fechas dd/mm/aaaa y el total al pie.
// Puro salvo la librería (exceljs, que se carga solo al bajar): devuelve los bytes. Lo prueba
// tests/unit/modules/conta/r23n/excelQbo.test.ts, que abre el libro y lo lee hoja a hoja.

import { euros } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import type { Borrador } from '../r22/borradores'
import { estadoDe, type Revisiones } from '../r22/revision'
import type { Relacion } from '../r23/relacion'
import { apartadoDeParte, claveDelCobro, filasPorVia, lineasCuadre, TEXTO_SUPLIDO, tituloVia, viasEnPalabras, type ApartadoCobro, type ResumenMes } from './resumen'

/** Lo que hace falta para el Excel. Sin `facturas` (la revisión aún no se ha podido armar), salen las facturas del resumen. */
export interface DatosExcelQbo {
  /** El nombre de la empresa, como sale arriba: «QBO INTEGRITY S.L.». */
  empresa: string
  /** AAAA-MM */
  mes: string
  hecho: Date
  resumen: ResumenMes
  /** La relación del mes (para la hoja de pendientes). */
  relacion?: Relacion | null
  /** Las claves de los cobros de Contasimple y de los cobros por añadir: no son pendientes (como en resumen.ts). */
  noPendientes?: { contasimple: readonly string[]; porAnadir: readonly string[] }
  /** Las facturas con sus líneas (las que se emiten), en el orden de la revisión. R23u · De todas las series: la 1, Contasimple
   *  (serie 3) y las simplificadas (serie S). */
  facturas?: readonly Borrador[] | null
  revisiones?: Revisiones | null
  /** R23u · El número y la fecha de cada una ya emitida, por la clave de su factura («1|54», «3|54», «S|<cobro>»). */
  emitidas?: ReadonlyMap<string, { numero: string | null; fecha: string | null }> | null
  /** El día de cada cobro (AAAA-MM-DD), por su clave. */
  fechas?: ReadonlyMap<string, string | null> | null
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
export const mesEnPalabras = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1] ?? mes} de ${mes.slice(0, 4)}`

/** El color de Sumied (el azul de su marca), para las cabeceras. */
const COLOR = 'FF0E2240'
const SUAVE = 'FFE8ECF3'
const EUROS = '#,##0.00 "€";-#,##0.00 "€"'
const FECHA = 'dd/mm/yyyy'
const PCT = '0" %"'
export const SE_PONE_AL_EMITIR = 'Se pone al emitir'

type Celda = string | number | Date | null
interface Col { titulo: string; tipo?: 'euros' | 'fecha' | 'pct' | 'num'; ancho?: number; sumar?: boolean }
export interface HojaExcel { nombre: string; columnas: Col[]; filas: Celda[][]; nota?: string }

const e = (c: number) => Math.round(c) / 100
/** AAAA-MM-DD → fecha (a mediodía UTC: sin saltos de día por la zona horaria). Sin fecha válida, null. */
export const fechaDe = (f: string | null | undefined): Date | null => (f && /^\d{4}-\d{2}-\d{2}/.test(f) ? new Date(`${f.slice(0, 10)}T12:00:00Z`) : null)
/** De dónde viene un cobro: GoCardless, el banco o la tarjeta. */
export const viaDe = (origen: string | null) => (origen == null ? 'GoCardless' : origen.startsWith('tpv:') ? 'Tarjeta' : origen.startsWith('mov:') ? 'Banco' : 'Otro')
const quitarCodigo = (nombre: string, codigo: number | null) => (codigo != null ? nombre.replace(new RegExp(`\\s*\\(${codigo}\\)$`), '') : nombre)

/** Cómo está revisada una factura: revisada, revisada al decidir, con error o sin revisar. */
export function estadoEnPalabras(f: Borrador, revisiones: Revisiones | null | undefined): string {
  const s = estadoDe(f, revisiones ?? new Map())
  if (s.que === 'bien') return s.porDecision ? 'Revisada al decidir' : 'Revisada'
  if (s.que === 'error') return `Con error${s.frase ? `: ${s.frase}` : ''}`
  if (s.que === 'cambiada') return 'Sin revisar (cambió después de revisarla)'
  return 'Sin revisar'
}

/** El nº de una factura de la serie 1: el de Sumied si ya está emitida; si no, «Se pone al emitir». */
function numeroDe(r: ResumenMes, serie: string, cliente: number): string {
  const s = r.normales.find((x) => x.serie === serie)
  return s?.facturas.find((f) => f.cliente === cliente && f.numero)?.numero ?? SE_PONE_AL_EMITIR
}

/** R23u · Cómo se nombra cada serie en el Excel. */
const NOMBRE_SERIE_EXCEL: Record<string, string> = { '1': '1', '3': '3 · Contasimple', S: 'S · Simplificada' }
/** R23u · El nº de una factura de la revisión: el de la emitida (por su clave) o, en la serie 1 y la 3, el del resumen. */
function numeroDeFactura(d: DatosExcelQbo, f: Borrador): string {
  const em = d.emitidas?.get(f.clave)?.numero
  if (em) return em
  return f.serie === 'S' ? SE_PONE_AL_EMITIR : numeroDe(d.resumen, f.serie, f.cliente.codigo)
}

/** Las hojas del libro (sin formato): lo que se prueba. */
export interface TotalSerie { n: number; base: number | null; iva: number | null; sup: number | null; total: number }
export function hojasExcelQbo(d: DatosExcelQbo): { hojas: HojaExcel[]; series: [string, TotalSerie][] } {
  const r = d.resumen
  const fs = d.facturas ?? null
  const hojas: HojaExcel[] = []

  // ── Facturas ──
  const facturas: Celda[][] = []
  const porSerie = new Map<string, TotalSerie>()
  const sumar = (serie: string, base: number | null, iva: number | null, sup: number | null, total: number) => {
    const x = porSerie.get(serie) ?? { n: 0, base: 0, iva: 0, sup: 0, total: 0 }
    porSerie.set(serie, { n: x.n + 1, base: base == null || x.base == null ? null : x.base + base, iva: iva == null || x.iva == null ? null : x.iva + iva,
      sup: sup == null || x.sup == null ? null : x.sup + sup, total: x.total + total })
  }
  // R23u · Las de la revisión van con su base, su IVA y sus líneas; del resumen, solo las que no están en ella.
  const enFs = new Set((fs ?? []).map((f) => f.clave))
  for (const s of r.normales) {
    if (s.serie === '1' && fs) continue
    for (const f of s.facturas) {
      if (enFs.has(`${s.serie}|${f.cliente}`)) continue
      facturas.push([f.numero ?? SE_PONE_AL_EMITIR, s.serie === '3' ? '3 · Contasimple' : s.serie, f.cliente, quitarCodigo(f.nombre, f.cliente), null, null, null, e(f.totalCent), null,
        viasEnPalabras(r.porVia.viasDeFactura.get(`${s.serie}|${f.cliente}`)), s.serie === '3' ? 'Contasimple: no se revisa aquí' : '—'])
      sumar(s.serie, null, null, null, f.totalCent)
    }
  }
  if (fs) {
    const filas1: Celda[][] = fs.map((f) => {
      const sup = f.suplidos.reduce((t, x) => t + x.cent, 0)
      sumar(f.serie, f.baseCent, f.ivaCent, sup, f.totalCent)
      return [numeroDeFactura(d, f), NOMBRE_SERIE_EXCEL[f.serie] ?? f.serie, f.serie === 'S' ? null : f.cliente.codigo, f.cliente.nombre, f.cliente.nif ?? '', e(f.baseCent), e(f.ivaCent),
        e(f.totalCent), f.lineas.length, viasEnPalabras(r.porVia.viasDeFactura.get(f.clave) ?? [...new Set(f.lineas.map((l) => viaDe(l.origen)))]), estadoEnPalabras(f, d.revisiones)]
    })
    facturas.unshift(...filas1)
  }
  hojas.push({ nombre: 'Facturas', filas: facturas,
    nota: fs ? undefined : 'La base, el IVA y las líneas de cada factura salen al bajar el Excel desde «Revisar las facturas».',
    columnas: [{ titulo: 'Nº de factura', ancho: 18 }, { titulo: 'Serie', ancho: 16 }, { titulo: 'Código cliente', tipo: 'num', ancho: 10 }, { titulo: 'Cliente (nombre fiscal)', ancho: 42 },
      { titulo: 'NIF', ancho: 13 }, { titulo: 'Base', tipo: 'euros', sumar: true }, { titulo: 'IVA', tipo: 'euros', sumar: true }, { titulo: 'Total', tipo: 'euros', sumar: true },
      { titulo: 'Nº de líneas', tipo: 'num', ancho: 9, sumar: true }, { titulo: 'Cobrado por', ancho: 18 }, { titulo: 'Revisión', ancho: 30 }] })

  // ── R23w · Cobros: uno por fila, con «Cobrado por» (GoCardless, banco o tarjeta) y en qué apartado acaba cada euro ──
  if (d.relacion) {
    const cs3 = new Set(d.noPendientes?.contasimple ?? [])
    const anadir = new Set((d.noPendientes?.porAnadir ?? []).map(claveDelCobro))
    const orden = (v: string) => (v === 'GoCardless' ? 0 : v === 'Banco' ? 1 : v === 'Tarjeta' ? 2 : 3)
    const cobros = [...d.relacion.cobros].sort((a, b) => orden(a.via) - orden(b.via) || a.via.localeCompare(b.via) || a.fecha.localeCompare(b.fecha) || a.clave.localeCompare(b.clave))
    const COLS: ApartadoCobro[] = ['normales', 'simplificadas', 'suplidos', 'pagos', 'porAnadir', 'pendientes']
    const filas: Celda[][] = cobros.map((c) => {
      const por = new Map<ApartadoCobro, number>()
      const facturasDelCobro: string[] = []
      for (const p of c.partes) {
        const ap = apartadoDeParte(c.clave, p, cs3, anadir)
        por.set(ap, (por.get(ap) ?? 0) + p.cent)
        if (p.factura && !facturasDelCobro.includes(p.factura)) facturasDelCobro.push(p.factura)
      }
      return [tituloVia(c.via || 'Otra'), fechaDe(c.fecha), c.nombre ?? (c.cliente != null ? `Cliente ${c.cliente}` : 'Sin cliente'), c.cliente, e(c.importeCent),
        ...COLS.map((k) => e(por.get(k) ?? 0)), facturasDelCobro.join(', ')]
    })
    hojas.push({ nombre: 'Cobros', filas,
      nota: 'Un cobro por fila. Filtra «Cobrado por» para ver solo GoCardless, solo banco o solo tarjeta: el total del pie suma lo que se ve.',
      columnas: [{ titulo: 'Cobrado por', ancho: 13 }, { titulo: 'Fecha del cobro', tipo: 'fecha', ancho: 12 }, { titulo: 'Cliente', ancho: 36 }, { titulo: 'Código cliente', tipo: 'num', ancho: 10 },
        { titulo: 'Importe', tipo: 'euros', sumar: true }, { titulo: 'Facturas nuevas', tipo: 'euros', sumar: true }, { titulo: 'Simplificadas', tipo: 'euros', sumar: true },
        { titulo: 'Suplidos', tipo: 'euros', sumar: true }, { titulo: 'Pagos de facturas anteriores', tipo: 'euros', sumar: true }, { titulo: 'Por añadir a una factura', tipo: 'euros', sumar: true },
        { titulo: 'Pendientes', tipo: 'euros', sumar: true }, { titulo: 'Factura', ancho: 18 }] })
  }

  // ── Conceptos: una fila por línea de factura ──
  const conceptos: Celda[][] = []
  const porConcepto = new Map<string, { nombre: string; n: number; base: number; iva: number; sup: number; total: number }>()
  for (const f of fs ?? []) {
    const numero = numeroDeFactura(d, f)
    for (const l of f.lineas) {
      const sup = l.suplido?.cent ?? 0
      const iva = l.totalCent - l.baseCent - sup
      const fila = f.filas.find((x) => x.claves.includes(l.gcCobroId))
      const enFactura = fila ? `${fila.fila.nombre}${fila.fila.mes ? ` · ${fila.fila.mes}` : ''}` : l.texto
      const trabajadores = fila && fila.fila.tipo === 'grupo'
        ? [...new Set(fila.claves.map((k, i) => (k === l.gcCobroId ? (fila.fila as { trabajadores: { nombre: string }[] }).trabajadores[i]?.nombre : null)).filter((x): x is string => !!x))].join(', ')
        : ''
      conceptos.push([numero, f.serie === 'S' ? null : f.cliente.codigo, f.cliente.nombre, f.cliente.nif ?? '', l.concepto.codigo, l.concepto.nombre ?? '', enFactura, trabajadores,
        e(l.baseCent), l.ivaPct, e(iva), sup ? e(sup) : 0, e(l.totalCent), viaDe(l.origen), fechaDe(d.fechas?.get(l.gcCobroId) ?? null), l.texto])
      const k = l.concepto.codigo
      const x = porConcepto.get(k) ?? { nombre: l.concepto.nombre ?? '', n: 0, base: 0, iva: 0, sup: 0, total: 0 }
      porConcepto.set(k, { nombre: x.nombre, n: x.n + 1, base: x.base + l.baseCent, iva: x.iva + iva, sup: x.sup + sup, total: x.total + l.totalCent })
    }
  }
  hojas.push({ nombre: 'Conceptos', filas: conceptos,
    nota: fs ? undefined : 'Las líneas de cada factura salen al bajar el Excel desde «Revisar las facturas».',
    columnas: [{ titulo: 'Nº de factura', ancho: 18 }, { titulo: 'Código cliente', tipo: 'num', ancho: 10 }, { titulo: 'Cliente', ancho: 36 }, { titulo: 'NIF', ancho: 13 },
      { titulo: 'Código concepto', ancho: 11 }, { titulo: 'Concepto', ancho: 30 }, { titulo: 'Texto en la factura', ancho: 44 }, { titulo: 'Trabajador', ancho: 28 },
      { titulo: 'Base', tipo: 'euros', sumar: true }, { titulo: '% IVA', tipo: 'pct', ancho: 8 }, { titulo: 'Cuota IVA', tipo: 'euros', sumar: true },
      { titulo: 'Suplido (sin IVA)', tipo: 'euros', sumar: true }, { titulo: 'Total', tipo: 'euros', sumar: true },
      { titulo: 'Cobro', ancho: 12 }, { titulo: 'Fecha del cobro', tipo: 'fecha', ancho: 12 }, { titulo: 'Texto del cobro', ancho: 44 }] })

  // ── Por concepto ──
  const pc: Celda[][] = [...porConcepto.entries()].sort(([, a], [, b]) => b.total - a.total)
    .map(([k, x]) => [k, x.nombre, x.n, e(x.base), e(x.iva), e(x.sup), e(x.total)])
  const cs = r.normales.find((s) => s.serie === '3')
  if (cs?.facturas.length) pc.push(['Serie 3', 'Contasimple (una factura por cliente)', cs.facturas.length, null, null, null, e(cs.totalCent)])
  hojas.push({ nombre: 'Por concepto', filas: pc,
    columnas: [{ titulo: 'Código concepto', ancho: 12 }, { titulo: 'Concepto', ancho: 40 }, { titulo: 'Nº de líneas', tipo: 'num', ancho: 10, sumar: true },
      { titulo: 'Base', tipo: 'euros', sumar: true }, { titulo: 'IVA', tipo: 'euros', sumar: true }, { titulo: 'Suplidos (sin IVA)', tipo: 'euros', sumar: true },
      { titulo: 'Total', tipo: 'euros', sumar: true }] })

  // ── Simplificadas ──
  hojas.push({ nombre: 'Simplificadas', nota: 'Cobros sin destinatario (serie S). La nota es interna de QBO: no sale en la factura.',
    filas: r.simplificadas.lista.map((x) => [x.numero ? `${x.numero}${x.previsto ? ' (previsto)' : ''}` : SE_PONE_AL_EMITIR, x.cobro, x.concepto, e(x.cent), x.nota ?? 'Sin nota']),
    columnas: [{ titulo: 'Nº de factura', ancho: 20 }, { titulo: 'Cobro', ancho: 40 }, { titulo: 'Concepto', ancho: 34 }, { titulo: 'Importe', tipo: 'euros', sumar: true },
      { titulo: 'Quién pagó y por qué es simplificada (nota interna)', ancho: 60 }] })
  sumarSimplificadas(porSerie, r)

  // ── Suplidos sin factura ──
  hojas.push({ nombre: 'Suplidos sin factura', nota: `${TEXTO_SUPLIDO}. Van a su cuenta 555.`,
    filas: r.suplidos.lista.map((x) => [x.titular, fechaDe(x.fecha), e(x.cent), x.cuenta, x.asiento]),
    columnas: [{ titulo: 'Cliente o titular', ancho: 36 }, { titulo: 'Fecha del cobro', tipo: 'fecha', ancho: 12 }, { titulo: 'Importe', tipo: 'euros', sumar: true },
      { titulo: 'Cuenta 555', ancho: 30 }, { titulo: 'Asiento', ancho: 60 }] })

  // ── Pagos de facturas anteriores ──
  hojas.push({ nombre: 'Pagos de facturas anteriores', nota: 'Cobros que pagan una factura de antes, entera o en parte.',
    filas: r.pagos.lista.map((x) => [x.factura, x.nombre, e(x.pagadoMesCent), x.queda]),
    columnas: [{ titulo: 'Factura', ancho: 16 }, { titulo: 'Cliente', ancho: 40 }, { titulo: 'Pagado este mes', tipo: 'euros', sumar: true }, { titulo: 'Le queda', ancho: 60 }] })

  // ── Pendientes (solo si los hay): los mismos cobros que cuenta resumen.ts ──
  if (r.cuadre.pendientesCent && d.relacion) {
    const cs3 = new Set(d.noPendientes?.contasimple ?? [])
    const anadir = new Set((d.noPendientes?.porAnadir ?? []).map(claveDelCobro))
    const filas: Celda[][] = []
    for (const c of d.relacion.cobros) {
      if (cs3.has(c.clave) || anadir.has(claveDelCobro(c.clave))) continue
      for (const p of c.partes) if (p.que === 'pendiente' && p.cent) filas.push([fechaDe(c.fecha), c.via || '—', c.nombre ?? (c.cliente != null ? `Cliente ${c.cliente}` : 'Sin cliente'), e(p.cent), p.porque || '—'])
    }
    hojas.push({ nombre: 'Pendientes', nota: 'Cobros de los que aún falta saber de quién son.', filas,
      columnas: [{ titulo: 'Fecha del cobro', tipo: 'fecha', ancho: 12 }, { titulo: 'Cobro', ancho: 14 }, { titulo: 'Cliente', ancho: 36 }, { titulo: 'Importe', tipo: 'euros', sumar: true },
        { titulo: 'Por qué está pendiente', ancho: 60 }] })
  }

  // Los totales por serie, para la hoja «Resumen» (va la primera).
  const series = [...porSerie.entries()].sort(([a], [b]) => a.localeCompare(b, 'es', { numeric: true }))
  return { hojas, series }
}

function sumarSimplificadas(porSerie: Map<string, TotalSerie>, r: ResumenMes) {
  // R23u · Si ya vienen de la revisión (con su base y su IVA), se quedan esas.
  if (!r.simplificadas.lista.length || porSerie.has('S')) return
  porSerie.set('S', { n: r.simplificadas.lista.length, base: null, iva: null, sup: null, total: r.simplificadas.totalCent })
}

const nombreSerie = (s: string) => (s === '1' ? 'Serie 1' : s === '3' ? 'Serie 3 · Contasimple' : s === 'S' ? 'Serie S · Simplificadas' : `Serie ${s}`)
const hechoEl = (d: Date) => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d)
/** El nombre del fichero: «Facturas-de-noviembre-2026-QBO-INTEGRITY-S-L.xlsx». */
export const ficheroExcelQbo = (empresa: string, mes: string) =>
  `Facturas de ${mesEnPalabras(mes).replace(' de ', ' ')} ${empresa}`.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 -]+/g, ' ').trim().replace(/\s+/g, '-') + '.xlsx'

/** El libro, con su formato: los bytes del .xlsx. */
export async function excelQbo(d: DatosExcelQbo): Promise<Uint8Array> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Sumied'; wb.created = d.hecho
  const { hojas, series } = hojasExcelQbo(d)
  const titulo = `${d.empresa} · Facturas de ${mesEnPalabras(d.mes)}`
  type Ws = ReturnType<typeof wb.addWorksheet>
  const cabecera = (ws: Ws, fila: number, n: number) => {
    const row = ws.getRow(fila)
    for (let i = 1; i <= n; i++) {
      const c = row.getCell(i)
      c.font = { bold: true, color: { argb: 'FFFFFFFF' } }
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR } }
      c.alignment = { vertical: 'middle', wrapText: true }
      c.border = { bottom: { style: 'thin', color: { argb: COLOR } } }
    }
    row.height = 30
  }
  const formato = (t?: Col['tipo']) => (t === 'euros' ? EUROS : t === 'fecha' ? FECHA : t === 'pct' ? PCT : t === 'num' ? '0' : undefined)
  const arriba = (ws: Ws, sub: string) => {
    ws.getCell('A1').value = titulo; ws.getCell('A1').font = { bold: true, size: 14, color: { argb: COLOR } }
    ws.getCell('A2').value = sub; ws.getCell('A2').font = { italic: true, color: { argb: 'FF555555' } }
  }

  // Resumen
  const res = wb.addWorksheet('Resumen', { views: [{ showGridLines: false }] })
  res.columns = [{ width: 62 }, { width: 16 }, { width: 16 }, { width: 16 }, { width: 18 }, { width: 16 }, { width: 18 }, { width: 14 }, { width: 14 }, { width: 14 }]
  arriba(res, `Hecho el ${hechoEl(d.hecho)} · para QBO`)
  let f = 4
  res.getCell(`A${f}`).value = 'El cuadre: todo lo cobrado del mes está en uno de estos apartados'; res.getCell(`A${f}`).font = { bold: true, size: 12 }
  f++
  res.getRow(f).values = ['', 'Importe']; cabecera(res, f, 2); f++
  const lineas = lineasCuadre(d.resumen)
  lineas.forEach(([t, c], i) => {
    const ultima = i === lineas.length - 1
    const row = res.getRow(f)
    row.getCell(1).value = t.replace(/^− /, '')
    row.getCell(2).value = e(c); row.getCell(2).numFmt = EUROS
    if (i === 0 || ultima) { row.font = { bold: true }; row.getCell(1).fill = row.getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUAVE } } }
    if (ultima) row.getCell(2).font = { bold: true, color: { argb: d.resumen.cuadre.cuadra ? 'FF1B7F3B' : 'FFB42318' } }
    f++
  })
  res.getCell(`A${f}`).value = d.resumen.cuadre.cuadra ? 'Cuadra al céntimo.' : 'No cuadra: hasta que la diferencia sea 0,00 €, no se emite.'
  res.getCell(`A${f}`).font = { italic: true, color: { argb: d.resumen.cuadre.cuadra ? 'FF1B7F3B' : 'FFB42318' } }
  f += 2
  // R23w · Cobrado por: GoCardless, banco y tarjeta, con el subtotal de banco y tarjeta y el total.
  res.getCell(`A${f}`).value = 'Cobrado por: GoCardless, banco y tarjeta'; res.getCell(`A${f}`).font = { bold: true, size: 12 }; f++
  const cabVia = ['Cobrado por', 'Cobros', 'Importe', 'Facturas nuevas', 'Simplificadas', 'Suplidos', 'Pagos de facturas anteriores', 'Por añadir', 'Pendientes', 'En cuántas facturas']
  res.getRow(f).values = cabVia; cabecera(res, f, cabVia.length); f++
  for (const x of filasPorVia(d.resumen.porVia)) {
    const v = x.v
    const row = res.getRow(f)
    row.values = [x.titulo, v.cobros, e(v.cent), e(v.normalesCent), e(v.simplificadasCent), e(v.suplidosCent), e(v.pagosCent), e(v.porAnadirCent), e(v.pendientesCent), v.facturas]
    for (let i = 3; i <= 9; i++) row.getCell(i).numFmt = EUROS
    if (x.tipo !== 'via') { row.font = { bold: true }; for (let i = 1; i <= cabVia.length; i++) { row.getCell(i).border = { top: { style: 'thin' } }; row.getCell(i).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUAVE } } } }
    f++
  }
  const pv = d.resumen.porVia
  res.getCell(`A${f}`).value = `Diferencia: ${pv.diferenciaCent === 0 ? '0,00 €, cuadra al céntimo' : `${euros(pv.diferenciaCent)}, no cuadra`}.`
    + (pv.mixtas.length ? ` ${pv.mixtas.length} ${pv.mixtas.length === 1 ? 'factura lleva' : 'facturas llevan'} cobros de GoCardless y de banco o tarjeta: en el total cuentan una vez (en la hoja «Facturas», columna «Cobrado por»).` : '')
  res.getCell(`A${f}`).font = { italic: true, color: { argb: pv.cuadra ? 'FF1B7F3B' : 'FFB42318' } }
  f += 2
  res.getCell(`A${f}`).value = 'Totales por serie'; res.getCell(`A${f}`).font = { bold: true, size: 12 }; f++
  res.getRow(f).values = ['Serie', 'Facturas', 'Base', 'IVA', 'Suplidos (sin IVA)', 'Total']; cabecera(res, f, 6); f++
  const tot = { n: 0, total: 0 }
  for (const [s, x] of series) {
    const row = res.getRow(f)
    row.values = [nombreSerie(s), x.n, x.base == null ? '—' : e(x.base), x.iva == null ? '—' : e(x.iva), x.sup == null ? '—' : e(x.sup), e(x.total)]
    for (const i of [3, 4, 5, 6]) { row.getCell(i).numFmt = EUROS; row.getCell(i).alignment = { horizontal: 'right' } }
    tot.n += x.n; tot.total += x.total; f++
  }
  const rt = res.getRow(f)
  rt.values = ['Total', tot.n, '', '', '', e(tot.total)]; rt.font = { bold: true }; rt.getCell(6).numFmt = EUROS
  for (let i = 1; i <= 6; i++) rt.getCell(i).border = { top: { style: 'thin' } }
  f += 2
  if (series.some(([, x]) => x.base == null)) {
    res.getCell(`A${f}`).value = '«—»: la base y el IVA de esa serie no están en Sumied hasta que se emite; su total sí.'
    res.getCell(`A${f}`).font = { italic: true, color: { argb: 'FF555555' } }; f++
  }
  res.getCell(`A${f}`).value = 'En las demás hojas: cada factura (y cómo se cobró), cada cobro con «Cobrado por», cada línea con su concepto, lo facturado por concepto, las simplificadas, los suplidos y los pagos de facturas anteriores.'
  res.getCell(`A${f}`).font = { color: { argb: 'FF555555' } }

  // Las demás hojas: una tabla cada una.
  for (const h of hojas) {
    const ws = wb.addWorksheet(h.nombre.slice(0, 31))
    arriba(ws, h.nota ?? `${h.nombre} · hecho el ${hechoEl(d.hecho)}`)
    const fc = 4
    const n = h.columnas.length
    ws.getRow(fc).values = h.columnas.map((c) => c.titulo)
    cabecera(ws, fc, n)
    ws.views = [{ state: 'frozen', ySplit: fc, xSplit: 0, showGridLines: true }]
    h.columnas.forEach((c, i) => {
      const largo = Math.max(c.titulo.length * 0.9, ...h.filas.map((x) => String(x[i] instanceof Date ? '00/00/0000' : x[i] ?? '').length))
      ws.getColumn(i + 1).width = c.tipo === 'euros' ? 15 : Math.min(Math.max(c.ancho ?? 10, Math.min(largo + 2, 60)), 70)
    })
    h.filas.forEach((x, j) => {
      const row = ws.getRow(fc + 1 + j)
      x.forEach((v, i) => {
        const c = row.getCell(i + 1)
        c.value = v ?? null
        const nf = formato(h.columnas[i]?.tipo)
        if (nf) c.numFmt = nf
        if (typeof v === 'string' && v.length > 60) c.alignment = { wrapText: true, vertical: 'top' }
        else c.alignment = { vertical: 'top' }
      })
      if (j % 2 === 1) for (let i = 1; i <= n; i++) row.getCell(i).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF6F8FB' } }
    })
    const ultima = fc + h.filas.length
    ws.autoFilter = { from: { row: fc, column: 1 }, to: { row: Math.max(ultima, fc), column: n } }
    // El total al pie: SUBTOTAL, para que sume solo lo que se ve al filtrar.
    const pie = ws.getRow(ultima + 1)
    pie.getCell(1).value = h.filas.length ? `Total (${h.filas.length.toLocaleString('es-ES')} ${h.filas.length === 1 ? 'fila' : 'filas'})` : 'Ninguna este mes.'
    h.columnas.forEach((c, i) => {
      if (!c.sumar || !h.filas.length || i === 0) return
      const L = ws.getColumn(i + 1).letter
      const suma = Math.round(h.filas.reduce((t, x) => t + (typeof x[i] === 'number' ? (x[i] as number) * 100 : 0), 0)) / 100
      const cell = pie.getCell(i + 1)
      cell.value = { formula: `SUBTOTAL(9,${L}${fc + 1}:${L}${ultima})`, result: suma }
      cell.numFmt = formato(c.tipo) ?? '0'
    })
    pie.font = { bold: true }
    for (let i = 1; i <= n; i++) { pie.getCell(i).border = { top: { style: 'medium', color: { argb: COLOR } } }; pie.getCell(i).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUAVE } } }
  }
  const buf = await wb.xlsx.writeBuffer()
  return new Uint8Array(buf as ArrayBuffer)
}
