// src/modules/conta/gestoria/r23/relacion.ts
//
// R23f · Respuesta 4 al R23, puntos B y C · «Cobros y facturas del mes». Puro: sin base ni pantalla. Lo que devuelve la
// base (conta_qbo_relacion_del_mes, la 1600), en palabras de un administrativo, y las filas del Excel y del PDF:
//   · cada cobro, con dónde ha acabado: en su factura nueva, pagando una factura que ya existía, o «falta saber de quién
//     es» (se factura en este mismo mes cuando QBO lo diga);
//   · la línea de arriba: «Cobrado X · con factura Y · pendiente de aplicar Z · diferencia 0,00»;
//   · las facturas del mes, las de Sumied y las de Cegid, con su número y su fecha (la lista de QBO para su control).
// Lo prueba tests/unit/modules/conta/r23/relacion.test.ts.

import { euros } from '../../../../../supabase/functions/_shared/factura/facturarMes'

export type QueParte = 'nueva' | 'existente' | 'pendiente' | 'suplido_recibido'
export interface ParteCobro { que: QueParte; cent: number; factura: string | null; porque: string; propuesta: string | null
  /** R23m · Un suplido recibido: su 555 y a nombre de quién. */
  cuenta?: string | null
  titular?: string | null
  /** R23n · Un suplido recibido: su asiento (propuesto o validado). */
  asiento?: AsientoBreve | null
  /** R23n · En una factura simplificada (serie S). */
  simplificada?: boolean
  serie?: string | null
  /** R23x · El pago de una cuota de GoCardless devuelta: se factura en el mes en que se cobra (regla de QBO del 01/12). */
  devuelta?: boolean }
/** R23n · Un asiento, en breve: su estado, su número (si lo tiene), su día y su importe. */
export interface AsientoBreve { id: string; estado: string; numero: number | null; fecha: string | null; cent: number }
export type Donde = 'nueva' | 'existente' | 'pendiente' | 'suplido_recibido' | 'varias' | 'no_cuadra' | 'fuera'
export interface CobroRelacion {
  clave: string
  /** AAAA-MM-DD */
  fecha: string
  via: string
  cliente: number | null
  nombre: string | null
  importeCent: number
  nuevaCent: number
  existenteCent: number
  pendienteCent: number
  /** R23m · Lo que es un suplido recibido (va a la 555). */
  suplidoRecibidoCent: number
  diferenciaCent: number
  donde: Donde
  partes: ParteCobro[]
}
export interface FueraRelacion { clave: string; fecha: string; via: string; importeCent: number; porque: string }
export interface FacturaRelacion {
  numero: string | null
  fecha: string | null
  cliente: number | null
  nombre: string | null
  totalCent: number
  origen: 'sumied' | 'cegid'
  estado: 'emitida' | 'prueba' | 'por_emitir'
  serie: string | null
  /** R23n · Una factura simplificada (serie S, sin destinatario): su cobro y la nota interna de QBO (no sale en la factura). */
  simplificada?: boolean
  cobro?: { fecha: string; via: string; cent: number } | null
  nota?: string | null
}
/** R23m · Una factura que ya existía y se paga en parte este mes: su total, lo pagado este mes, lo de antes y lo que le queda. */
export interface PagoACuenta { factura: string; cliente: number | null; nombre: string | null; totalCent: number | null; pagadoMesCent: number; pagadoAntesCent: number; quedaCent: number | null
  /**
   * R23n · Si se sabe lo pagado antes: de una factura de antes del banco en Sumied, solo si QBO lo comprobó (con su nota). Si
   * no, `quedaCent` es null y `antesNota` lo dice («Pagos anteriores al 01/11/2026: no están en Sumied.»).
   */
  antesConocido: boolean
  antesNota: string | null
  fechaFactura: string | null }
export interface Relacion {
  mes: string
  cobradoCent: number
  nuevaCent: number
  existenteCent: number
  pendienteCent: number
  /** R23m · Suplidos recibidos: a la 555 de su titular; ni factura ni pago de factura. */
  suplidoRecibidoCent: number
  diferenciaCent: number
  cuadra: boolean
  totalFacturasCent: number
  cobros: CobroRelacion[]
  fuera: FueraRelacion[]
  facturas: FacturaRelacion[]
  /** R23m · Los pagos a cuenta de facturas que ya existían (Julio, 30/11: «la factura que paga, lo pagado este mes y lo que le queda»). */
  pagosACuenta: PagoACuenta[]
  frase: string
  leidoAt: string | null
}

type Fila = Record<string, unknown>
const num = (v: unknown) => Number(v ?? 0)
const txt = (v: unknown) => (v == null || v === '' ? null : String(v))

const asientoDe = (x: unknown): AsientoBreve | null => {
  if (!x || typeof x !== 'object') return null
  const a = x as Fila
  return { id: String(a.id ?? ''), estado: String(a.estado ?? ''), numero: a.numero == null ? null : num(a.numero), fecha: txt(a.fecha)?.slice(0, 10) ?? null, cent: num(a.cent) }
}

/** Lo que devuelve la base, con sus nombres. Lanza si no tiene la forma acordada con el X36. */
export function relacionDe(x: unknown): Relacion {
  const r = (x ?? {}) as Fila
  if (!Array.isArray(r.facturas) || r.total_facturas == null || r.total_cobros == null) throw new Error('La relación de la base no tiene la forma de siempre (facturas, total_facturas y total_cobros).')
  return {
    mes: String(r.mes ?? ''),
    cobradoCent: num(r.cobrado_cent ?? r.total_cobros), nuevaCent: num(r.con_factura_nueva_cent), existenteCent: num(r.con_factura_existente_cent),
    pendienteCent: num(r.pendiente_cent), suplidoRecibidoCent: num(r.suplido_recibido_cent), diferenciaCent: num(r.diferencia_cent), cuadra: r.cuadra === true, totalFacturasCent: num(r.total_facturas),
    cobros: ((r.cobros ?? []) as Fila[]).map((c) => ({
      clave: String(c.clave), fecha: String(c.fecha ?? '').slice(0, 10), via: String(c.via ?? ''), cliente: c.cliente == null ? null : num(c.cliente), nombre: txt(c.nombre),
      importeCent: num(c.importe_cent), nuevaCent: num(c.nueva_cent), existenteCent: num(c.existente_cent), pendienteCent: num(c.pendiente_cent), suplidoRecibidoCent: num(c.suplido_recibido_cent), diferenciaCent: num(c.diferencia_cent),
      donde: String(c.donde ?? 'pendiente') as Donde,
      partes: ((c.partes ?? []) as Fila[]).map((p) => ({ que: String(p.que) as QueParte, cent: num(p.cent), factura: txt(p.factura), porque: String(p.porque ?? ''), propuesta: txt(p.propuesta),
        cuenta: txt(p.cuenta), titular: txt(p.titular), asiento: asientoDe(p.asiento), simplificada: p.simplificada === true, serie: txt(p.serie), devuelta: p.devuelta === true })),
    })),
    fuera: ((r.fuera ?? []) as Fila[]).map((f) => ({ clave: String(f.clave), fecha: String(f.fecha ?? '').slice(0, 10), via: String(f.via ?? ''), importeCent: num(f.importe_cent), porque: String(f.porque ?? '') })),
    facturas: (r.facturas as Fila[]).map((f) => ({
      numero: txt(f.numero), fecha: txt(f.fecha)?.slice(0, 10) ?? null, cliente: f.cliente == null ? null : num(f.cliente), nombre: txt(f.nombre), totalCent: num(f.total_cent),
      origen: f.origen === 'cegid' ? 'cegid' : 'sumied', estado: f.estado === 'por_emitir' ? 'por_emitir' : f.estado === 'prueba' ? 'prueba' : 'emitida', serie: txt(f.serie),
      simplificada: f.simplificada === true, nota: txt(f.nota),
      cobro: f.cobro && typeof f.cobro === 'object' ? { fecha: String((f.cobro as Fila).fecha ?? '').slice(0, 10), via: String((f.cobro as Fila).via ?? ''), cent: num((f.cobro as Fila).cent) } : null,
    })),
    pagosACuenta: ((r.pagos_a_cuenta ?? []) as Fila[]).map((x) => ({
      factura: String(x.factura ?? ''), cliente: x.cliente == null ? null : num(x.cliente), nombre: txt(x.nombre),
      totalCent: x.total_cent == null ? null : num(x.total_cent), pagadoMesCent: num(x.pagado_mes_cent), pagadoAntesCent: num(x.pagado_antes_cent),
      quedaCent: x.queda_cent == null ? null : num(x.queda_cent), antesConocido: x.antes_conocido !== false, antesNota: txt(x.antes_nota),
      fechaFactura: txt(x.fecha_factura)?.slice(0, 10) ?? null })),
    frase: String(r.frase ?? ''),
    leidoAt: txt(r.leido_at),
  }
}

/** «04/11/2026» de «2026-11-04». */
export const fechaCorta = (f: string | null) => (f && /^\d{4}-\d{2}-\d{2}/.test(f) ? `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}` : '—')

/** La línea de arriba, como la pide QBO: «Cobrado X · con factura Y · pendiente de aplicar Z · diferencia 0,00». */
export function lineaCuadre(r: Relacion): string {
  return `Cobrado ${euros(r.cobradoCent)} · con factura ${euros(r.nuevaCent + r.existenteCent)}${r.suplidoRecibidoCent ? ` · suplidos recibidos ${euros(r.suplidoRecibidoCent)}` : ''} · pendiente de aplicar ${euros(r.pendienteCent)} · diferencia ${euros(r.diferenciaCent)}`
}

/** R23x · El motivo de facturar el pago de una cuota devuelta, en palabras de oficina (el mismo que da la base). */
export const DEVUELTA = 'Pago de una cuota devuelta: se factura en el mes en que se cobra.'

/** Una parte de un cobro, en palabras. */
export function parteEnPalabras(p: ParteCobro): string {
  if (p.que === 'nueva' && p.simplificada) return p.factura ? `En la factura simplificada ${p.factura}` : 'En una factura simplificada (serie S, sin destinatario), por emitir'
  if (p.que === 'nueva' && p.devuelta) return `${p.factura ? `En la factura ${p.factura}` : 'En su factura de este mes (aún sin número: se pone al emitir)'}. ${DEVUELTA}`
  if (p.que === 'pendiente' && p.devuelta) return `${DEVUELTA} Aún no está en la factura del mes: se añade en «Facturar el mes».`
  if (p.que === 'nueva') return p.factura ? `En la factura ${p.factura}` : 'En su factura de este mes (aún sin número: se pone al emitir)'
  if (p.que === 'existente') return p.factura ? `Paga la ${p.factura}, que ya existía` : `Paga una factura que ya existía. ${p.porque}`
  if (p.que === 'suplido_recibido') return `Suplido recibido: a la ${p.cuenta ?? '555'}${p.titular ? ` de ${p.titular}` : ''} (no se factura hasta que acabe el trámite)`
  return `Falta saber de quién es o qué paga${p.porque ? `: ${p.porque}` : ''}${p.propuesta ? ` Puede ser la ${p.propuesta}.` : ''}`
}

/** Dónde ha acabado un cobro, en una frase (si va a dos sitios, los dos con su importe). */
export function dondeEnPalabras(c: CobroRelacion): string {
  if (c.donde === 'no_cuadra') return `No cuadra: lo que va en facturas pasa de lo cobrado en ${euros(-c.diferenciaCent)}.`
  if (c.partes.length === 1) return parteEnPalabras(c.partes[0])
  const juntas = new Map<string, ParteCobro>()
  for (const p of c.partes) {
    const k = `${p.que}|${p.factura ?? ''}`
    const ya = juntas.get(k)
    juntas.set(k, ya ? { ...ya, cent: ya.cent + p.cent } : p)
  }
  if (juntas.size === 1) return parteEnPalabras([...juntas.values()][0])
  return [...juntas.values()].map((p) => `${euros(p.cent)}: ${parteEnPalabras(p)}`).join(' · ')
}

/** El filtro de la lista de cobros. */
export type FiltroCobros = 'todos' | 'nueva' | 'existente' | 'suplido_recibido' | 'pendiente'
export const FILTROS: readonly { que: FiltroCobros; texto: string }[] = [
  { que: 'todos', texto: 'Todos' },
  { que: 'nueva', texto: 'En una factura de este mes' },
  { que: 'existente', texto: 'Pagan una factura que ya existía' },
  { que: 'suplido_recibido', texto: 'Suplidos recibidos' },
  { que: 'pendiente', texto: 'Falta saber de quién son' },
]
export function filtrarCobros(cs: readonly CobroRelacion[], f: FiltroCobros, busca = ''): CobroRelacion[] {
  const b = busca.trim().toLowerCase()
  return cs.filter((c) => (f === 'todos' || (f === 'nueva' ? c.nuevaCent > 0 : f === 'existente' ? c.existenteCent > 0 : f === 'suplido_recibido' ? c.suplidoRecibidoCent > 0 : c.pendienteCent > 0 || c.donde === 'no_cuadra'))
    && (!b || `${c.nombre ?? ''} ${c.cliente ?? ''} ${c.partes.map((p) => p.factura ?? '').join(' ')}`.toLowerCase().includes(b)))
}
export const cuantos = (cs: readonly CobroRelacion[], f: FiltroCobros) => filtrarCobros(cs, f).length

/** Cómo se cobró, en palabras. */
export const viaEnPalabras = (v: string) => (v === 'GoCardless' ? 'Recibo (GoCardless)' : v === 'Banco' ? 'Transferencia al banco' : v === 'Tarjeta' ? 'Tarjeta' : v)
const cliente = (nombre: string | null, codigo: number | null) => (nombre ? `${nombre}${codigo != null ? ` (${codigo})` : ''}` : codigo != null ? `Cliente ${codigo}` : 'Sin cliente')

/** El Excel y el PDF de la relación: una línea por cobro, con fecha, vía, cliente, importe y número de factura o motivo. */
export const COLUMNAS_COBROS = ['Fecha', 'Cómo se cobró', 'Cliente', 'Importe', 'Dónde está', 'Factura'] as const
export function filasCobros(r: Relacion): (string | number)[][] {
  return r.cobros.map((c) => [fechaCorta(c.fecha), viaEnPalabras(c.via), cliente(c.nombre, c.cliente), c.importeCent / 100,
    c.donde === 'nueva' ? 'En una factura de este mes' : c.donde === 'existente' ? 'Paga una factura que ya existía' : c.donde === 'suplido_recibido' ? 'Suplido recibido (555)' : c.donde === 'pendiente' ? 'Falta saber de quién es'
      : c.donde === 'no_cuadra' ? 'No cuadra' : 'En varias',
    dondeEnPalabras(c)])
}

/** R23n · El cobro de una simplificada, en palabras: «Tarjeta · 16/11/2026 · 96,80 €». */
export const cobroEnPalabras = (c: { fecha: string; via: string; cent: number } | null | undefined) => (c ? `${viaEnPalabras(c.via)} · ${fechaCorta(c.fecha)} · ${euros(c.cent)}` : '')

/**
 * Las facturas del mes, para QBO: número, fecha, cliente, total y quién la hizo. R23n · Y, de una simplificada, su cobro y la
 * nota interna de QBO (lo que se sabe de quién pagó: no sale en la factura).
 */
export const COLUMNAS_FACTURAS = ['Número', 'Fecha', 'Cliente', 'Total', 'Hecha en', 'Cobro', 'Nota interna (no sale en la factura)'] as const
export function filasFacturas(r: Relacion): (string | number)[][] {
  return r.facturas.map((f) => [f.numero ?? (f.simplificada ? 'Por emitir (serie S)' : 'Por emitir'), f.estado === 'por_emitir' ? '—' : fechaCorta(f.fecha), cliente(f.nombre, f.cliente), f.totalCent / 100,
    f.origen === 'cegid' ? 'Cegid' : f.estado === 'prueba' ? 'Sumied (prueba)' : 'Sumied', f.simplificada ? cobroEnPalabras(f.cobro) : '', f.simplificada ? f.nota ?? '' : ''])
}

/** R23m · Un pago a cuenta, en palabras: «Pagado este mes 100,00 € · le quedan 21,00 €». */
export function pagoACuentaEnPalabras(x: PagoACuenta): string {
  // R23n · Sin saber lo pagado antes del banco en Sumied, no se dice lo que le queda (ni se enseña deuda): se dice por qué.
  if (!x.antesConocido) return `Pago a cuenta: este mes ${euros(x.pagadoMesCent)} · ${x.antesNota ?? 'los pagos de antes no están en Sumied'}`
  return `Pago a cuenta: este mes ${euros(x.pagadoMesCent)}${x.pagadoAntesCent ? ` · antes ${euros(x.pagadoAntesCent)}` : ''}`
    + (x.quedaCent == null ? ' · no se sabe su total' : x.quedaCent > 0 ? ` · le quedan ${euros(x.quedaCent)}` : ' · ya está pagada entera')
    + (x.antesNota ? ` (${x.antesNota})` : '')
}
/** Las filas de los pagos a cuenta, detrás de las facturas del mes en el Excel y el PDF para QBO. */
export function filasPagosACuenta(r: Relacion): (string | number)[][] {
  return r.pagosACuenta.map((x) => [x.factura, '—', cliente(x.nombre, x.cliente), (x.totalCent ?? 0) / 100, pagoACuentaEnPalabras(x), '', ''])
}

/** Cuántas facturas y cuánto, de Sumied (emitidas y por emitir) y de Cegid. */
export function resumenFacturas(r: Relacion): { sumied: number; sumiedCent: number; porEmitir: number; porEmitirCent: number; cegid: number; cegidCent: number } {
  const de = (p: (f: FacturaRelacion) => boolean) => r.facturas.filter(p)
  const s = de((f) => f.origen === 'sumied' && f.estado !== 'por_emitir'), pe = de((f) => f.estado === 'por_emitir'), c = de((f) => f.origen === 'cegid')
  const t = (xs: FacturaRelacion[]) => xs.reduce((a, f) => a + f.totalCent, 0)
  return { sumied: s.length, sumiedCent: t(s), porEmitir: pe.length, porEmitirCent: t(pe), cegid: c.length, cegidCent: t(c) }
}
