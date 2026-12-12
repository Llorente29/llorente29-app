// src/modules/conta/gestoria/r23/lote.ts
//
// R23g · Emitir el mes de QBO de una vez, en segundo plano, con las series de Cegid. Puro: sin base ni pantalla.
//   · paraPedir: el lote de la serie 1 que ve QBO en pantalla, con lo que pinta el PDF de cada factura (sus filas, la forma de
//     pago y el cobro). La base lo comprueba contra las líneas y lo guarda con la factura: el PDF se hace después con eso.
//   · fraseConfirmar: lo que se pregunta antes de emitir, en una frase: «Vas a emitir 196 facturas, de la 2026/1/2750 a la
//     2026/1/2936 y de la 2026/3/135 a la 2026/3/143, por 20.485,30 €, con fecha 30/11/2026. ¿Emitir?».
//   · A20a · fechaDeEmision: la fecha que llevan las facturas del mes, la misma que pone la base (_conta_qbo_fecha_emision): el
//     último día del mes (o hoy, si aún no ha acabado). Si ya no se puede emitir con ella, lo dice la base al comprobar.
//   · avanceDeLaBase y lineaDeAvance: cómo va el trabajo (conta_qbo_emision_avance), en la barra y en una línea.
//   · datosDeEmitida: los datos del PDF de una factura emitida, de lo guardado en ella (su número, su fecha, su cliente, sus
//     cifras y lo guardado al emitir), nunca de la revisión del navegador. Con el periodo del servicio. A14 (02/12): la
//     retención con su porcentaje de verdad (el de la factura o el de sus líneas, de conta_qbo_pdf_de_emitidas); antes iba
//     un 0 escrito a mano y el PDF decía «Retención IRPF 0 %». Sin porcentaje, o con dos distintos, no hay PDF.
//   · A32 (Julio, 06/12) · mesSinCegid, anioDeNumeracion, soloLoNuevo y textoEmitirLoNuevo: desde diciembre de 2026, «Emitir lo
//     nuevo» del mes tantas veces como haga falta, sin retirar de Cegid ni visto bueno del mes entero; lo de diciembre, también
//     en enero (con la numeración de 2026).
// Lo prueba tests/unit/modules/conta/r23/lote.test.ts.

import type { Borrador } from '@/modules/conta/gestoria/r22/borradores'
import { pagoDe } from '@/modules/conta/gestoria/r22/pdf'
import { euros } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import { periodoDelServicio, type DatosFacturaQbo, type FilaQbo } from '../../../../../supabase/functions/_shared/facturaQboPdf'
import type { FacturaAEmitir, FacturaFuera } from './emitir'
import { numeroQbo, type NumeracionSumied } from './numeracion'
import { DESDE_SIN_CEGID, mesSinCegid } from '../../../../../supabase/functions/_shared/cegidMandar'

/** Lo que pinta el PDF de una factura y se guarda con ella al emitirla. */
export interface PdfGuardado { filas: FilaQbo[]; pago: DatosFacturaQbo['pago']; pagado: DatosFacturaQbo['pagado'] }
export interface FacturaParaPedir {
  cliente: number
  nombre: string
  total_cent: number
  cobros: string[]
  lineas: FacturaAEmitir['lineas']
  suplidos: { frase: string; cent: number; cuenta_id: string | null }[]
  pdf: PdfGuardado
}

/** Lo que pinta el PDF de un borrador de la revisión. */
export const pdfDeBorrador = (f: Borrador): PdfGuardado => ({
  filas: f.filas.map((x) => x.fila),
  pago: pagoDe(f),
  pagado: f.pagadoEl ? { fecha: f.pagadoEl, cent: f.totalCent } : null,
})

/** Las facturas del lote de la serie 1, como las pide la base, con lo que pinta su PDF. */
export function paraPedir(facturas: readonly FacturaAEmitir[], borradores: readonly Borrador[], cuentas521: ReadonlyMap<number, string> = new Map()): FacturaParaPedir[] {
  return facturas.map((f) => {
    const b = borradores.find((x) => x.cliente.codigo === f.cliente)
    if (!b) throw new Error(`No encuentro en la revisión la factura de ${f.nombre}.`)
    return { cliente: f.cliente, nombre: f.nombre, total_cent: f.total_cent, cobros: f.cobros, lineas: f.lineas,
      suplidos: f.suplidos.map((x) => ({ frase: x.frase, cent: x.cent, cuenta_id: cuentas521.get(f.cliente) ?? null })), pdf: pdfDeBorrador(b) }
  })
}
export const fueraParaPedir = (fuera: readonly FacturaFuera[]) => fuera.map((f) => ({ cliente: f.cliente, nombre: f.nombre, total_cent: f.total_cent, porque: f.porque }))

/** Una serie del lote: cuántas facturas y por cuánto. */
export interface SerieDelLote { serie: string; nombre: string; facturas: number; cent: number }

/** «de la 2026/1/2750 a la 2026/1/2936» (o «la 2026/3/135» si es una), con la numeración de cada serie. */
export function tramo(n: NumeracionSumied, serie: string, cuantas: number): string | null {
  const s = n.series.find((x) => x.serie === serie)
  if (!s || cuantas <= 0) return null
  return cuantas === 1 ? `la ${s.siguienteTexto}` : `de la ${s.siguienteTexto} a la ${numeroQbo(n.ejercicio, serie, s.siguiente + cuantas - 1)}`
}

/** A20a · La fecha de las facturas del mes `mes` (AAAA-MM) emitidas `hoy` (AAAA-MM-DD, Madrid): el último día del mes, o hoy si aún no ha acabado. */
export function fechaDeEmision(mes: string, hoy: string): string {
  const [a, m] = mes.split('-').map(Number)
  const fin = `${mes}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, '0')}`
  return hoy < fin ? hoy : fin
}
/**
 * A32 (Julio, 06/12) · Desde diciembre de 2026 «Facturar el mes» emite sin el plan Cegid (la base: _conta_qbo_sin_cegid): sin
 * retirar de Cegid, sin visto bueno del mes entero y «Emitir lo nuevo» tantas veces como haga falta, con varias facturas de un
 * cliente en el mes. Hasta noviembre, como era. El corte está en un solo sitio (_shared/cegidMandar.ts), el de las funciones.
 */
export { DESDE_SIN_CEGID, mesSinCegid }
/**
 * A32 · El ejercicio de la numeración con que se emite el mes `mes` (AAAA-MM) emitido `hoy` (AAAA-MM-DD): desde diciembre de 2026,
 * el del mes (lo de diciembre emitido en enero va con la numeración de 2026 y fecha 31/12); hasta noviembre, el de hoy.
 */
export const anioDeNumeracion = (mes: string, hoy: string) => Number((mesSinCegid(mes) ? mes : hoy).slice(0, 4))
/** A32 · Lo nuevo del mes: las líneas cuyo cobro aún no está en ninguna factura (lo ya emitido no se vuelve a revisar ni a emitir). */
export const soloLoNuevo = <T extends { gcCobroId: string }>(lineas: readonly T[], facturados: ReadonlySet<string>): T[] => lineas.filter((l) => !facturados.has(l.gcCobroId))
/** A32 · El botón: «Emitir lo nuevo: 3 facturas, 1.234,50 €» (cuántas y por cuánto, antes de confirmar). */
export const textoEmitirLoNuevo = (n: number, cent: number) => `Emitir lo nuevo: ${n} ${n === 1 ? 'factura' : 'facturas'}, ${euros(cent)}`

/** «30/11/2026». */
export const fechaEnPalabras = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`

/** Lo que se pregunta antes de emitir, en una frase. A20a · Con la fecha que llevarán las facturas. */
export function fraseConfirmar(n: NumeracionSumied, series: readonly SerieDelLote[], fecha?: string, fechas?: readonly FechasDeSerie[]): string {
  const con = series.filter((s) => s.facturas > 0)
  const total = con.reduce((t, s) => t + s.facturas, 0)
  const cent = con.reduce((t, s) => t + s.cent, 0)
  const tramos = con.map((s) => tramo(n, s.serie, s.facturas)).filter((x): x is string => !!x)
  const lista = tramos.length <= 1 ? tramos.join('') : `${tramos.slice(0, -1).join(', ')} y ${tramos.at(-1)}`
  // A32 · Desde diciembre de 2026, con la fecha de su cobro (lo que dice la base, conta_qbo_fechas_del_lote).
  if (fechas) {
    const f = frasesDeFechas(fechas)
    return `Vas a emitir ${total} ${total === 1 ? 'factura' : 'facturas'}, ${lista}, por ${euros(cent)}${f.fechas}.${f.aviso ? ` ${f.aviso}` : ''} ¿Emitir?`
  }
  return `Vas a emitir ${total} ${total === 1 ? 'factura' : 'facturas'}, ${lista}, por ${euros(cent)}${fecha ? `, con fecha ${fechaEnPalabras(fecha)}` : ''}. ¿Emitir?`
}

/**
 * A32 (Julio, 06/12, decisión 2) · Las fechas de una serie del lote, como las da la base (conta_qbo_fechas_del_lote): cada factura
 * lleva la fecha de su cobro (la del último, si junta varios); en cada serie los números van en el orden de las fechas, así que la
 * que tiene un cobro anterior a la última factura de la serie lleva la fecha de esa última (`arrastradas`, con fecha `ultima`).
 */
export interface FechasDeSerie { serie: string; n: number; desde: string; hasta: string; arrastradas: number; ultima: string | null }
/** «06/12». */
const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
/**
 * A32 · Lo que se dice de las fechas antes de confirmar, en palabras llanas: «, con la fecha de su cobro (del 02/12/2026 al
 * 05/12/2026)» y, si hace falta, «3 facturas llevan fecha 06/12 y no la de su cobro, porque ya hay facturas de esa serie con fecha
 * 06/12.» (con varias series, cuál).
 */
export function frasesDeFechas(fechas: readonly FechasDeSerie[]): { fechas: string; aviso: string | null } {
  const con = fechas.filter((s) => s.n > 0)
  if (!con.length) return { fechas: '', aviso: null }
  const desde = con.map((s) => s.desde).sort()[0], hasta = con.map((s) => s.hasta).sort().at(-1)!
  const rango = desde === hasta ? `, con fecha ${fechaEnPalabras(desde)}` : `, con la fecha de su cobro (del ${fechaEnPalabras(desde)} al ${fechaEnPalabras(hasta)})`
  const avisos = con.filter((s) => s.arrastradas > 0 && s.ultima).map((s) =>
    `${s.arrastradas === 1 ? '1 factura' : `${s.arrastradas} facturas`}${con.length > 1 ? ` de la serie ${s.serie}` : ''} ${s.arrastradas === 1 ? 'lleva' : 'llevan'} fecha ${diaMes(s.ultima!)} y no la de su cobro, porque ya hay facturas de esa serie con fecha ${diaMes(s.ultima!)}.`)
  return { fechas: rango, aviso: avisos.length ? avisos.join(' ') : null }
}
/** A32 · Lo que dice la pantalla de la fecha antes de pulsar, desde diciembre de 2026. */
export const TEXTO_FECHA_DEL_COBRO = 'Cada factura lleva la fecha de su cobro (si junta varios, la del último). Si alguna no puede llevarla, porque ya hay facturas de su serie con una fecha posterior, lleva la de esa última, y se dice antes de emitir.'

/** Cómo va el trabajo de emitir, como lo da la base. */
export type EstadoEmision = 'nada' | 'comprobando' | 'emitiendo' | 'hecho' | 'fallo'
export interface AvanceSerie { serie: string; n: number; hechas: number; cent: number; primera: string | null; ultima: string | null }
export interface AvanceEmision { estado: EstadoEmision; n: number; hechas: number; series: AvanceSerie[]; texto: string | null; terminadoEn: string | null; segundos: number | null }

type Fila = Record<string, unknown>
export function avanceDeLaBase(r: Fila | null | undefined): AvanceEmision {
  const estados: EstadoEmision[] = ['nada', 'comprobando', 'emitiendo', 'hecho', 'fallo']
  const estado = estados.includes(String(r?.estado) as EstadoEmision) ? (String(r?.estado) as EstadoEmision) : 'nada'
  const series = Array.isArray(r?.series) ? (r!.series as Fila[]) : []
  return {
    estado, n: Number(r?.n ?? 0), hechas: Number(r?.hechas ?? 0), texto: r?.texto == null ? null : String(r.texto),
    terminadoEn: r?.terminado_en == null ? null : String(r.terminado_en), segundos: r?.segundos == null ? null : Number(r.segundos),
    series: series.map((s) => ({ serie: String(s.serie), n: Number(s.n ?? 0), hechas: Number(s.hechas ?? 0), cent: Number(s.cent ?? 0),
      primera: s.primera == null ? null : String(s.primera), ultima: s.ultima == null ? null : String(s.ultima) })),
  }
}

const NOMBRE_SERIE: Record<string, string> = { '1': 'serie 1', '3': 'Contasimple (serie 3)' }
export const nombreSerie = (serie: string) => NOMBRE_SERIE[serie] ?? `serie ${serie}`

/** Lo que dice la barra, en una línea. */
export function lineaDeAvance(a: AvanceEmision): string {
  if (a.estado === 'comprobando') return `Comprobando las ${a.n} facturas antes de emitir…`
  const porSerie = a.series.filter((s) => s.hechas > 0).map((s) => `${nombreSerie(s.serie)}: ${s.hechas === 1 ? `la ${s.primera}` : `de la ${s.primera} a la ${s.ultima}`}`).join(' · ')
  if (a.estado === 'emitiendo') return `Emitiendo: ${a.hechas} de ${a.n} facturas${porSerie ? ` (${porSerie})` : ''}…`
  if (a.estado === 'hecho') return `Emitidas las ${a.hechas} facturas${porSerie ? `: ${porSerie}` : ''}.`
  if (a.estado === 'fallo') return a.texto ?? 'Se ha parado.'
  return ''
}
/** De 0 a 100. La comprobación cuenta como el primer 5 %. */
export const porcentaje = (a: AvanceEmision) => (a.estado === 'hecho' ? 100 : a.n <= 0 ? 0 : a.estado === 'comprobando' ? 2 : Math.min(99, 5 + Math.round((a.hechas / a.n) * 95)))

/** Una factura emitida, como la da conta_qbo_pdf_de_emitidas (todo de lo guardado). */
export interface EmitidaGuardada {
  invoiceId: string
  serie: string
  cliente: number
  numero: string
  fecha: string
  conPdf: boolean
  customer: Fila
  baseCent: number
  ivaCent: number
  totalCent: number
  retencionCent: number
  /** A14 · El porcentaje de la retención (15 = 15 %); null si la factura no lo tiene o sus líneas llevan más de uno. */
  retencionPct: number | null
  /** A14 · Cuántos porcentajes de retención distintos llevan sus líneas (más de uno: no se hace el PDF). */
  retencionTipos: number
  suplidos: { frase: string; cent: number }[]
  datos: { filas: FilaQbo[]; pago: DatosFacturaQbo['pago'] | null; pagado: DatosFacturaQbo['pagado']; mes_servicio: string | null } | null
}
export function emitidaDeLaBase(x: Fila): EmitidaGuardada {
  const d = (x.datos ?? null) as Fila | null
  return {
    invoiceId: String(x.invoice_id), serie: String(x.serie), cliente: Number(x.cliente), numero: String(x.numero ?? ''), fecha: String(x.fecha ?? ''), conPdf: x.con_pdf === true,
    customer: (x.customer ?? {}) as Fila, baseCent: Number(x.base_cent ?? 0), ivaCent: Number(x.iva_cent ?? 0), totalCent: Number(x.total_cent ?? 0), retencionCent: Number(x.retencion_cent ?? 0),
    retencionPct: x.retencion_pct == null ? null : Number(x.retencion_pct), retencionTipos: Number(x.retencion_tipos ?? 0),
    suplidos: ((x.suplidos ?? []) as Fila[]).map((s) => ({ frase: String(s.frase), cent: Number(s.cent) })),
    datos: d ? { filas: (d.filas ?? []) as FilaQbo[], pago: (d.pago ?? null) as DatosFacturaQbo['pago'] | null, pagado: (d.pagado ?? null) as DatosFacturaQbo['pagado'],
      mes_servicio: d.mes_servicio == null ? null : String(d.mes_servicio) } : null,
  }
}

const t = (v: unknown) => (v == null || String(v).trim() === '' ? null : String(v).trim())
/**
 * Los datos del PDF de una factura emitida, de lo guardado: el cliente es el de la factura (la ficha de Sumied, la misma que
 * la factura registrada); las cifras, las de la factura; las filas, la forma de pago y el cobro, los guardados al emitirla.
 * Sin lo guardado, lanza: un PDF no se hace con la revisión del navegador.
 */
export function datosDeEmitida(e: EmitidaGuardada, emisor: DatosFacturaQbo['emisor']): DatosFacturaQbo {
  if (!e.datos || !e.datos.filas.length) throw new Error(`La ${e.numero} no tiene guardado lo que pinta su PDF: no se hace con la revisión.`)
  if (e.retencionCent && e.retencionTipos > 1) throw new Error(`La ${e.numero} lleva líneas con retenciones de porcentajes distintos: su PDF no se hace hasta aclararlo.`)
  if (e.retencionCent && !(e.retencionPct != null && e.retencionPct > 0)) throw new Error(`La ${e.numero} lleva retención y no se sabe su porcentaje: su PDF no se hace.`)
  const c = e.customer
  const ciudad = [t(c.cp), t(c.ciudad)].filter(Boolean).join(' ')
  const prov = t(c.provincia)
  return {
    emisor,
    numero: e.numero,
    fecha: e.fecha,
    periodo: periodoDelServicio(e.datos.filas, e.datos.mes_servicio),
    cliente: { nombre: t(c.nombre) ?? `Cliente ${e.cliente}`, nif: t(c.nif), codigo: e.cliente,
      direccion: [t(c.calle), ciudad + (prov && prov !== t(c.ciudad) ? ` (${prov})` : '')].filter((x): x is string => !!x && x.trim() !== '') },
    filas: e.datos.filas,
    pago: e.datos.pago ?? { forma: 'Domiciliación bancaria SEPA', detalle: null },
    porTipo: [{ tipo: 21, baseCent: e.baseCent, ivaCent: e.ivaCent }],
    baseCent: e.baseCent,
    ivaCent: e.ivaCent,
    retencion: e.retencionCent ? { pct: e.retencionPct as number, cent: e.retencionCent } : null,
    suplidos: e.suplidos,
    totalCent: e.totalCent,
    pagado: e.datos.pagado,
    pie: { registro: null, datos: null },
  }
}
