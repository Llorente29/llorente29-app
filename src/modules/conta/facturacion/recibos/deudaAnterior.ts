// src/modules/conta/facturacion/recibos/deudaAnterior.ts
//
// DA1 (16/12) · «Deuda anterior» en «Recibos y cobros» (Julio, 16/12 11:11): lo que un cliente debe de antes del 01/11/2026
// (meses que Sumied no tiene, un impuesto, un IRPF…) se apunta a mano, cliente a cliente, con su concepto, y se suma a su
// recobro como lo devuelto: la base lo pone en sus recibos desde diciembre (conta_recibos_control_igualar) y en
// conta_impagados, así que «Te deben», el informe y los avisos lo cuentan sin saber nada más.
// Nombres dentro de cadena (regla 40), de la 20261216T1720_da1_deuda_anterior: conta_deuda_anterior_lista(p_company),
// conta_deuda_anterior_guardar(p_company, p_party, p_concepto, p_origen, p_importe, p_factura, p_nota),
// conta_deuda_anterior_quitar(p_company, p_id, p_motivo), conta_deuda_anterior_cobrada(p_company, p_id, p_via, p_fecha,
// p_nota) y, para deshacer el cobro, conta_gc_cobro_otra_via_quitar(p_company, p_gc_cobro) con «deuda:<id>».

import { rpc } from '@/modules/conta/services/bd'

export interface DeudaAnterior {
  id: string
  partyId: string
  cliente: string
  nif: string | null
  concepto: string
  /** El día de origen (AAAA-MM-DD), antes del 01/11/2026. */
  origen: string
  cent: number
  factura: string | null
  nota: string | null
  creadoAt: string
  creadoPor: string | null
  quitadaAt: string | null
  quitadaPor: string | null
  quitadaMotivo: string | null
  cobradaEl: string | null
  cobradaVia: string | null
  cobradaPor: string | null
}
export interface ClienteDeuda { id: string; nombre: string; nif: string | null }
export interface ListaDeuda { deudas: DeudaAnterior[]; clientes: ClienteDeuda[] }

export type EstadoDeuda = 'debe' | 'cobrada' | 'quitada'
export const estadoDeuda = (d: DeudaAnterior): EstadoDeuda => (d.quitadaAt ? 'quitada' : d.cobradaEl ? 'cobrada' : 'debe')

/** El primer día que ya no es «anterior»: desde ahí lo sabe Sumied por GoCardless y el banco. */
export const DEUDA_HASTA = '2026-11-01'

type Fila = Record<string, unknown>
const txt = (x: unknown) => (typeof x === 'string' && x ? x : null)

export function aLista(d: Fila | null | undefined): ListaDeuda {
  const lista = (x: unknown): Fila[] => (Array.isArray(x) ? (x as Fila[]) : [])
  return {
    deudas: lista(d?.deudas).map((x) => ({
      id: String(x.id), partyId: String(x.party_id), cliente: String(x.cliente ?? ''), nif: txt(x.nif), concepto: String(x.concepto ?? ''),
      origen: String(x.origen ?? ''), cent: Number(x.cent ?? 0), factura: txt(x.factura), nota: txt(x.nota), creadoAt: String(x.creado_at ?? ''),
      creadoPor: txt(x.creado_por), quitadaAt: txt(x.quitada_at), quitadaPor: txt(x.quitada_por), quitadaMotivo: txt(x.quitada_motivo),
      cobradaEl: txt(x.cobrada_el), cobradaVia: txt(x.cobrada_via), cobradaPor: txt(x.cobrada_por),
    })),
    clientes: lista(d?.clientes).map((c) => ({ id: String(c.id), nombre: String(c.nombre ?? ''), nif: txt(c.nif) })),
  }
}

/** Lo que se debe hoy de deuda anterior (sin cobrar ni quitar), en céntimos. */
export const totalDebe = (ds: readonly DeudaAnterior[]) => ds.filter((d) => estadoDeuda(d) === 'debe').reduce((t, d) => t + d.cent, 0)

const sinAcentos = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
/** Los clientes que casan con lo escrito (nombre o NIF), los ocho primeros. */
export function buscarClientes(cs: readonly ClienteDeuda[], q: string, max = 8): ClienteDeuda[] {
  const palabras = sinAcentos(q).split(/\s+/).filter(Boolean)
  if (!palabras.length) return []
  return cs.filter((c) => { const h = sinAcentos(`${c.nombre} ${c.nif ?? ''}`); return palabras.every((p) => h.includes(p)) }).slice(0, max)
}

/** «1.234,56» o «1234.56» o «1234,5» a céntimos; null si no es un importe. */
export function leerImporte(s: string): number | null {
  const t = s.trim().replace(/\s|€/g, '')
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+([.,]\d{1,2})?$/.test(t)) return null
  const n = /,/.test(t) ? Number(t.replace(/\./g, '').replace(',', '.')) : Number(t)
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null
}

/** Por qué no se puede guardar todavía, o null si se puede. */
export function faltaParaGuardar(f: { cliente: string | null; concepto: string; origen: string; importe: string }): string | null {
  if (!f.cliente) return 'Elige el cliente.'
  if (!f.concepto.trim()) return 'Di de qué es la deuda.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.origen)) return 'Di de cuándo es.'
  if (f.origen >= DEUDA_HASTA) return 'Desde el 01/11/2026 ya lo trae GoCardless y el banco: aquí solo va lo de antes.'
  if (leerImporte(f.importe) === null) return 'El importe, en euros (por ejemplo 345,20).'
  return null
}

async function llamar<T>(nombre: string, args: Record<string, unknown>): Promise<T> {
  try { return await rpc<T>(nombre, args) } catch (e) {
    throw new Error((e instanceof Error ? e.message : String(e)).replace(`${nombre}: `, ''), { cause: e })
  }
}

export const leerDeuda = async (empresa: string) => aLista(await llamar<Fila>('conta_deuda_anterior_lista', { p_company: empresa }))

export async function guardarDeuda(empresa: string, f: { cliente: string; concepto: string; origen: string; importe: string; factura: string; nota: string }): Promise<string> {
  const cent = leerImporte(f.importe)
  if (cent === null) throw new Error('El importe no se entiende.')
  const r = await llamar<{ frase: string }>('conta_deuda_anterior_guardar', {
    p_company: empresa, p_party: f.cliente, p_concepto: f.concepto.trim(), p_origen: f.origen, p_importe: cent / 100,
    p_factura: f.factura.trim() || null, p_nota: f.nota.trim() || null,
  })
  return r?.frase ?? ''
}

export async function quitarDeuda(empresa: string, id: string, motivo: string): Promise<string> {
  return (await llamar<{ frase: string }>('conta_deuda_anterior_quitar', { p_company: empresa, p_id: id, p_motivo: motivo }))?.frase ?? ''
}

export async function deudaCobrada(empresa: string, id: string, via: 'transferencia' | 'efectivo', fecha: string, nota: string): Promise<string> {
  return (await llamar<{ frase: string }>('conta_deuda_anterior_cobrada', { p_company: empresa, p_id: id, p_via: via, p_fecha: fecha, p_nota: nota.trim() || null }))?.frase ?? ''
}

export async function deshacerCobro(empresa: string, id: string): Promise<string> {
  await llamar<{ frase: string }>('conta_gc_cobro_otra_via_quitar', { p_company: empresa, p_gc_cobro: `deuda:${id}` })
  return 'Deshecho: esa deuda vuelve a contar en «Te deben» y en sus avisos.'
}
