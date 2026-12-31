// src/modules/conta/nucleo/emitida/modificar.ts
//
// E8 · Modificar una factura emitida (Julio, 09/12; maqueta E8 aprobada): lo que lee y guarda la ficha en «Modificar»
// y las cuentas que hace en vivo (los importes y el asiento que se genera, como _conta_venta_e8_apuntes en la base).
// Nombres dentro de cadenas (regla 40), comprobados contra el esquema el 11/12: customer_invoice (party_id, customer,
// issue_date, due_date, payment_method_id, location_id, notes, withholding_rate_id, number_text, total, base, tax,
// withholding_amount, suplidos, entry_id, company_id), customer_invoice_line (position, concept, quantity, unit_price,
// discount_pct, tax_rate_id, tax_pct, revenue_account_id, amount, withholding_rate_id), customer_invoice_suplido
// (position, concept, amount, company_account_id), customer_invoice_event (invoice_id, kind, at, text, detail,
// by_name), party (id, account_id, name, tax_id), customer_fiscal (party_id, legal_name, fiscal_street,
// fiscal_postal_code, fiscal_city), company_account (id, company_id, code, name, status), company_account_link
// (company_id, entity, entity_id, role, company_account_id), tax_rate (id, name, rate, treatment, company_id,
// valid_from, valid_to), withholding_rate (id, name, rate, company_id), payment_method (id, name, company_id,
// account_id); y las RPC de la 1530: conta_venta_se_puede_modificar, conta_venta_modificar_emitida,
// conta_venta_erp10_ya_cambiada.

import { buscarFichas } from '@/modules/conta/services/clientesDeEmpresaService'
import { leerTodas } from '@/modules/conta/lib/leerTodas'
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import { aTipoVenta, dePorque, type PorqueSinIva } from '@/modules/conta/lib/ventasSinIva'
import { leerErp10ParaUna } from '@/modules/conta/services/antesDeEmitirService'
import { trasEmitir } from '@/modules/conta/services/trasEmitirService'
import { datosDelPdf, empresaDelPdf, leerFactura, pdfDeLaFactura, type FacturaGuardada } from '@/modules/conta/services/ventasService'
import { redondeoComoLaBase, venceCon } from '@/modules/conta/lib/facturasVenta'
import { retieneQ10 } from '@/modules/conta/gestoria/q10/serie'
import { deLaBase, type SerieParaEmitir } from './serieAlEmitir'

type Fila = Record<string, unknown>
const n = (x: unknown): number => (x === null || x === undefined || x === '' ? 0 : Number(x))
const s = (x: unknown): string => (x === null || x === undefined ? '' : String(x))
export const redondear = (x: number): number => Math.round((x + Number.EPSILON) * 100) / 100

// ── Lo que dice la base: ¿se puede? ──────────────────────────────────────────────────────────────────────────────────
export type SePuede = {
  puede: boolean; porque: string | null; motivo: string | null
  condiciones: { verifactu: { ok: boolean; cuando: string | null }; trimestre: { ok: boolean; periodo: string | null }; enviada: { ok: boolean; cuando: string | null } }
  rectificativa: boolean; erp10: boolean; diez: boolean; erp10PorCambiar: boolean
  modificada: { cuando: string; quien: string } | null
  cobros: { asiento: string; serie: number; numero: number; fecha: string; importe: number }[]
  pagador: { gc: string; nombre: string | null }[]
  asiento: { id: string | null; serie: number | null; numero: number | null }
  /** 1700 · Lo que se le cobra cada mes al cliente de la factura (pasa al nuevo con la casilla) y su recibo. */
  cuotas: Cuota[]
  recibo: { mes: string; estado: string } | null
}
export type Cuota = { clase: 'linea' | 'tarifa'; id: string; servicio: string | null; detalle: string | null; importe: number | null; periodo: string | null }

export async function sePuedeModificar(facturaId: string): Promise<SePuede> {
  const r = await rpc<Fila>('conta_venta_se_puede_modificar', { p_id: facturaId })
  const c = (r.condiciones ?? {}) as Record<string, Fila>
  return {
    puede: !!r.puede, porque: (r.porque as string) ?? null, motivo: (r.motivo as string) ?? null,
    condiciones: {
      verifactu: { ok: !!c.verifactu?.ok, cuando: (c.verifactu?.cuando as string) ?? null },
      trimestre: { ok: !!c.trimestre?.ok, periodo: (c.trimestre?.periodo as string) ?? null },
      enviada: { ok: !!c.enviada?.ok, cuando: (c.enviada?.cuando as string) ?? null },
    },
    rectificativa: !!r.rectificativa, erp10: !!r.erp10, diez: !!r.diez, erp10PorCambiar: !!r.erp10_por_cambiar,
    modificada: r.modificada ? { cuando: s((r.modificada as Fila).cuando), quien: s((r.modificada as Fila).quien) } : null,
    cobros: ((r.cobros_detalle ?? []) as Fila[]).map((x) => ({ asiento: s(x.asiento), serie: n(x.serie), numero: n(x.numero), fecha: s(x.fecha), importe: n(x.importe) })),
    pagador: ((r.pagador ?? []) as Fila[]).map((x) => ({ gc: s(x.gc), nombre: (x.nombre as string) ?? null })),
    cuotas: ((r.cuotas ?? []) as Fila[]).map((x) => ({ clase: x.clase === 'tarifa' ? 'tarifa' : 'linea', id: s(x.id), servicio: (x.servicio as string) ?? null, detalle: (x.detalle as string) ?? null,
      importe: x.importe === null || x.importe === undefined ? null : n(x.importe), periodo: (x.periodo as string) ?? null })),
    recibo: r.recibo ? { mes: s((r.recibo as Fila).mes), estado: s((r.recibo as Fila).estado) } : null,
    asiento: { id: ((r.asiento as Fila | undefined)?.id as string) ?? null, serie: (r.asiento as Fila | undefined)?.serie as number ?? null, numero: (r.asiento as Fila | undefined)?.numero as number ?? null },
  }
}

// ── La factura tal como está ─────────────────────────────────────────────────────────────────────────────────────────
export type Linea = { concepto: string; cantidad: number; precio: number; descuento: number; tipoId: string; pct: number; cuentaId: string; retencionId: string | null }
export type Suplido = { concepto: string; importe: number; cuentaId: string }
export type Cliente = { id: string; nombre: string; nif: string; calle: string; cp: string; ciudad: string; cuenta: string | null
  /** El país de su ficha: de él depende por qué puede ir una venta sin IVA. */
  pais?: string | null
  /** TER1 · Solo está en otra empresa del despacho: ha salido por escribir su NIF entero. */
  deOtra?: boolean }
export type Emitida = {
  id: string; companyId: string; numero: string; fecha: string; vence: string | null; formaCobroId: string | null; retencionId: string | null
  cliente: Cliente; lineas: Linea[]; suplidos: Suplido[]; total: number; entryId: string | null
  /** E8d · Lo demás de la factura guardada: su estado, su serie, lo que no se ve en la ficha (se conserva al guardar) y, si es
   *  rectificativa, a cuál corrige, cómo y por qué; y el porqué de las líneas sin IVA. */
  estado?: 'borrador' | 'emitida' | 'anulada'; serie?: string | null; notas?: string | null; localId?: string | null; correo?: string | null
  /** REQ2 · Lleva recargo de equivalencia (el cliente es un minorista en ese régimen). */
  recargo?: boolean
  rectifica?: { id: string; numero: string; tipo: 'importes' | 'anular' | 'datos'; motivo: string; lineas: Linea[] } | null
  /** E8e · De dónde viene (la resumen de un cierre no rectifica datos del cliente) y el nombre de su serie. */
  origen?: string | null; serieNombre?: string | null
  porque?: PorqueSinIva | null
  pdf?: boolean
  /** btgor2 · La fecha de operación, si no es la de la factura (null = la de la factura). */
  fechaOperacion?: string | null
}
export type Catalogos = {
  tipos: { id: string; nombre: string; pct: number; exento: boolean; /** El % de recargo de equivalencia del tipo (5,2 con el 21). */ recargo?: number | null }[]
  cuentasVenta: { id: string; codigo: string; nombre: string }[]
  cuentasSuplido: { id: string; codigo: string; nombre: string }[]
  retenciones: { id: string; nombre: string; pct: number }[]
  formas: { id: string; nombre: string; code: string }[]
  nombres: Map<string, string>
}

const aLinea = (y: Fila): Linea => ({ concepto: s(y.concept), cantidad: n(y.quantity), precio: n(y.unit_price), descuento: n(y.discount_pct),
  tipoId: s(y.tax_rate_id), pct: n(y.tax_pct), cuentaId: s(y.revenue_account_id), retencionId: (y.withholding_rate_id as string) ?? null })

export async function leerEmitida(accountId: string, facturaId: string): Promise<Emitida> {
  const [f, l, su] = await Promise.all([
    tabla('customer_invoice').select('id, company_id, party_id, customer, number_text, issue_date, due_date, payment_method_id, withholding_rate_id, total, entry_id, status, doc_type, origin, series_code, notes, location_id, email_to, surcharge, corrects_id, correction_kind, correction_reason, pdf_path, operation_date')
      .eq('account_id', accountId).eq('id', facturaId).maybeSingle(),
    tabla('customer_invoice_line').select('position, concept, quantity, unit_price, discount_pct, tax_rate_id, tax_pct, revenue_account_id, withholding_rate_id')
      .eq('account_id', accountId).eq('invoice_id', facturaId).order('position'),
    tabla('customer_invoice_suplido').select('position, concept, amount, company_account_id').eq('account_id', accountId).eq('invoice_id', facturaId).order('position'),
  ])
  if (f.error || !f.data) throw new Error(mensaje('No he podido leer la factura', f.error))
  if (l.error) throw new Error(mensaje('No he podido leer sus líneas', l.error))
  if (su.error) throw new Error(mensaje('No he podido leer sus suplidos', su.error))
  const x = f.data as Fila
  const c = (x.customer ?? {}) as Fila
  const [cuenta, orig, origL, ser, op] = await Promise.all([cuentaDelCliente(s(x.company_id), s(x.party_id)),
    x.corrects_id ? tabla('customer_invoice').select('number_text').eq('id', s(x.corrects_id)).maybeSingle() : Promise.resolve({ data: null }),
    x.corrects_id ? tabla('customer_invoice_line').select('position, concept, quantity, unit_price, discount_pct, tax_rate_id, tax_pct, revenue_account_id, withholding_rate_id')
      .eq('invoice_id', s(x.corrects_id)).order('position') : Promise.resolve({ data: [] }),
    tabla('invoice_series').select('name').eq('company_id', s(x.company_id)).eq('code', s(x.series_code)).maybeSingle(),
    tabla('verifactu_operacion').select('calificacion, exenta').eq('invoice_id', facturaId).maybeSingle()])
  const o = op.data as Fila | null
  return {
    estado: (s(x.status) || 'emitida') as Emitida['estado'], serie: (x.series_code as string) ?? null, notas: (x.notes as string) ?? null, localId: (x.location_id as string) ?? null,
    correo: (x.email_to as string) ?? null, pdf: !!x.pdf_path, recargo: x.surcharge === true, porque: o ? dePorque(o.calificacion as string, o.exenta as string) : null,
    rectifica: x.doc_type === 'rectificativa' && x.corrects_id ? { id: s(x.corrects_id), numero: s((orig.data as Fila | null)?.number_text), tipo: (s(x.correction_kind) || 'importes') as 'importes' | 'anular' | 'datos', motivo: s(x.correction_reason), lineas: ((origL.data ?? []) as Fila[]).map(aLinea) } : null,
    origen: (x.origin as string) ?? null, serieNombre: ((ser.data as Fila | null)?.name as string) ?? null,
    id: s(x.id), companyId: s(x.company_id), numero: s(x.number_text), fecha: s(x.issue_date), vence: (x.due_date as string) ?? null,
    fechaOperacion: (x.operation_date as string) ?? null,
    formaCobroId: (x.payment_method_id as string) ?? null, retencionId: (x.withholding_rate_id as string) ?? null, total: n(x.total), entryId: (x.entry_id as string) ?? null,
    cliente: { id: s(x.party_id), nombre: s(c.nombre), nif: s(c.nif), calle: s(c.calle), cp: s(c.cp), ciudad: s(c.ciudad), cuenta, pais: s(c.pais) || null },
    lineas: ((l.data ?? []) as Fila[]).map(aLinea),
    suplidos: ((su.data ?? []) as Fila[]).map((y) => ({ concepto: s(y.concept), importe: n(y.amount), cuentaId: s(y.company_account_id) })),
  }
}

/** La 430 principal del cliente en la empresa (la que lleva su factura), o null si aún no tiene. */
export async function cuentaDelCliente(companyId: string, partyId: string): Promise<string | null> {
  if (!partyId) return null
  const { data, error } = await tabla('company_account_link').select('company_account:company_account_id(code)')
    .eq('company_id', companyId).eq('entity', 'customer').eq('entity_id', partyId).eq('role', 'principal').limit(1)
  if (error) throw new Error(mensaje('No he podido leer la cuenta del cliente', error))
  const fila = ((data ?? []) as Fila[])[0]
  return fila ? s((fila.company_account as Fila | null)?.code) || null : null
}

export async function leerCatalogos(accountId: string, companyId: string, fecha: string): Promise<Catalogos> {
  const [t, c, w, p] = await Promise.all([
    tabla('tax_rate').select('id, name, rate, surcharge_rate, treatment, company_id, valid_from, valid_to').in('treatment', ['taxed', 'exempt']),
    // 17/12 · TODAS, por páginas (leerTodas): la API corta cada lectura en 1.000 filas, y en QBO (1.339 del grupo 4) las 5 y
    // las 7 quedaban detrás del corte: «Subcuenta de ingreso» vacía en Nueva factura y el asiento sin su 477.
    leerTodas<Fila>((a, b) => tabla('company_account').select('id, code, name, status').eq('company_id', companyId).eq('status', 'activa')
      .or('code.like.7%,code.like.5%,code.like.4%').order('code').order('id').range(a, b), 'las cuentas de la empresa').then((data) => ({ data, error: null }), (e: unknown) => ({ data: null, error: { message: e instanceof Error ? e.message : String(e) } })),
    tabla('withholding_rate').select('id, name, rate, company_id'),
    tabla('payment_method').select('id, name, code, company_id, account_id').order('sort_order'),
  ])
  for (const r of [t, c, w, p]) if (r.error) throw new Error(mensaje('No he podido leer las listas de la ficha', r.error))
  const vale = (y: Fila) => (!y.valid_from || s(y.valid_from) <= fecha) && (!y.valid_to || s(y.valid_to) >= fecha)
  const cuentas = (c.data ?? []) as Fila[]
  return {
    tipos: ((t.data ?? []) as Fila[]).filter((y) => (!y.company_id || y.company_id === companyId) && vale(y))
      .map((y) => ({ id: s(y.id), nombre: s(y.name), pct: n(y.rate), exento: y.treatment === 'exempt', recargo: y.surcharge_rate === null ? null : n(y.surcharge_rate) })).sort((a, b) => b.pct - a.pct),
    cuentasVenta: cuentas.filter((y) => s(y.code).startsWith('7')).map((y) => ({ id: s(y.id), codigo: s(y.code), nombre: s(y.name) })),
    cuentasSuplido: cuentas.filter((y) => s(y.code).startsWith('5')).map((y) => ({ id: s(y.id), codigo: s(y.code), nombre: s(y.name) })),
    retenciones: ((w.data ?? []) as Fila[]).filter((y) => !y.company_id || y.company_id === companyId).map((y) => ({ id: s(y.id), nombre: s(y.name), pct: n(y.rate) })),
    formas: ((p.data ?? []) as Fila[]).filter((y) => (!y.company_id || y.company_id === companyId) && (!y.account_id || y.account_id === accountId)).map((y) => ({ id: s(y.id), nombre: s(y.name), code: s(y.code) })),
    nombres: new Map(cuentas.map((y) => [s(y.code), s(y.name)])),
  }
}

/** Clientes que encajan con lo escrito (nombre o NIF), con los datos fiscales de su ficha. TER1: en un despacho, los de esta empresa. */
export async function buscarClientes(accountId: string, companyId: string, q: string): Promise<Cliente[]> {
  const t = q.trim().replace(/[%,()*]/g, ' ').trim().replace(/\s+/g, '%')
  if (t.length < 2) return []
  const suyos = await buscarFichas(companyId, q, 12)
  if (suyos && !suyos.length) return []
  const fichas = tabla('party').select('id, name, tax_id, customer_fiscal(legal_name, fiscal_street, fiscal_postal_code, fiscal_city, country_code)').eq('account_id', accountId)
  const { data, error } = await (suyos ? fichas.in('id', suyos.map((x) => x.id)) : fichas.or(`name.ilike.%${t}%,tax_id.ilike.%${t}%`).order('name').limit(12))
  if (error) throw new Error(mensaje('No he podido buscar el cliente', error))
  const orden = new Map((suyos ?? []).map((x, i) => [x.id, i]))
  const deOtra = new Set((suyos ?? []).filter((x) => x.de_otra).map((x) => x.id))
  const filas = ((data ?? []) as Fila[]).sort((a, b) => (orden.get(s(a.id)) ?? 0) - (orden.get(s(b.id)) ?? 0))
  return Promise.all(filas.map(async (y) => {
    const fx = (Array.isArray(y.customer_fiscal) ? y.customer_fiscal[0] : y.customer_fiscal) as Fila | null
    return { id: s(y.id), nombre: s(fx?.legal_name) || s(y.name), nif: s(y.tax_id), calle: s(fx?.fiscal_street), cp: s(fx?.fiscal_postal_code), ciudad: s(fx?.fiscal_city),
             pais: s(fx?.country_code) || null, cuenta: await cuentaDelCliente(companyId, s(y.id)), ...(deOtra.has(s(y.id)) ? { deOtra: true } : {}) }
  }))
}

// ── Las cuentas en vivo ─────────────────────────────────────────────────────────────────────────────────────────────
export const importeLinea = (l: Linea): number => redondear(l.cantidad * l.precio * (1 - l.descuento / 100))

export type Cifras = { base: number; iva: number; recargo: number; retencion: number; suplidos: number; total: number; porTipo: { pct: number; base: number; iva: number; recargo: number; exento: boolean }[] }

/** REQ2 · El recargo de un tipo, como la base: en céntimos y centésimas de %, con el medio hacia fuera del cero. */
const recargoDe = (base: number, pct: number): number => redondeoComoLaBase(Math.round(base * 100) * Math.round(pct * 100), 10000) / 100

export function cifras(lineas: readonly Linea[], suplidos: readonly Suplido[], retencionPct: number | null, retencionLinea: (id: string) => number, cat: Pick<Catalogos, 'tipos'>,
  conRecargo = false): Cifras {
  const porTipo = new Map<string, { pct: number; rec: number; base: number; exento: boolean }>()
  for (const l of lineas) {
    const t = cat.tipos.find((x) => x.id === l.tipoId)
    const k = l.tipoId || String(l.pct)
    const e = porTipo.get(k) ?? { pct: t?.pct ?? l.pct, rec: t?.recargo ?? 0, base: 0, exento: !!t?.exento }
    e.base = redondear(e.base + importeLinea(l))
    porTipo.set(k, e)
  }
  const tipos = [...porTipo.values()].map(({ rec, ...x }) => ({ ...x, iva: x.exento ? 0 : redondear(x.base * x.pct / 100), recargo: conRecargo && !x.exento ? recargoDe(x.base, rec) : 0 })).sort((a, b) => b.pct - a.pct)
  const base = redondear(tipos.reduce((a, x) => a + x.base, 0))
  const iva = redondear(tipos.reduce((a, x) => a + x.iva, 0))
  const recargo = redondear(tipos.reduce((a, x) => a + x.recargo, 0))
  const retencion = retencionPct !== null ? redondear(base * retencionPct / 100)
    : redondear(lineas.reduce((a, l) => a + (l.retencionId ? redondear(importeLinea(l) * retencionLinea(l.retencionId) / 100) : 0), 0))
  const sup = redondear(suplidos.reduce((a, x) => a + x.importe, 0))
  return { base, iva, recargo, retencion, suplidos: sup, total: redondear(base + iva + recargo - retencion + sup), porTipo: tipos }
}

export type Apunte = { cuenta: string; nombre: string; concepto: string; debe: number; haber: number; antes?: string | null }

/** El asiento que se genera, como _conta_venta_e8_apuntes: 430 por el total; 70x por cuenta; 477 por tipo; 473; 521. */
export function asientoEnVivo(o: {
  numero: string; cuenta430: string; nombreCliente: string; lineas: readonly Linea[]; suplidos: readonly Suplido[]; c: Cifras
  codigoDe: (cuentaId: string) => string; nombreDe: (codigo: string) => string; cuenta477: (pct: number) => string; cuenta473: string | null
}): Apunte[] {
  const conc = `Factura ${o.numero}`
  const sal: Apunte[] = [{ cuenta: o.cuenta430, nombre: o.nombreCliente, concepto: conc, debe: o.c.total, haber: 0 }]
  const porCuenta = new Map<string, number>()
  for (const l of o.lineas) porCuenta.set(l.cuentaId, redondear((porCuenta.get(l.cuentaId) ?? 0) + importeLinea(l)))
  for (const [id, base] of [...porCuenta.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (!base) continue
    const cod = o.codigoDe(id)
    sal.push({ cuenta: cod, nombre: o.nombreDe(cod), concepto: conc, debe: Math.max(-base, 0), haber: Math.max(base, 0) })
  }
  for (const x of o.suplidos) { const cod = o.codigoDe(x.cuentaId); sal.push({ cuenta: cod, nombre: o.nombreDe(cod), concepto: `Suplidos factura ${o.numero} · ${x.concepto}`, debe: 0, haber: x.importe }) }
  for (const t of o.c.porTipo) {
    if (t.exento || !t.iva) continue
    const cod = o.cuenta477(t.pct)
    sal.push({ cuenta: cod, nombre: o.nombreDe(cod), concepto: `IVA factura ${o.numero}`, debe: Math.max(-t.iva, 0), haber: Math.max(t.iva, 0) })
    // REQ2 · El recargo, a la misma 477 y sin libro, como la base.
    if (t.recargo) sal.push({ cuenta: cod, nombre: o.nombreDe(cod), concepto: `Recargo de equivalencia factura ${o.numero}`, debe: Math.max(-t.recargo, 0), haber: Math.max(t.recargo, 0) })
  }
  if (o.c.retencion) sal.push({ cuenta: o.cuenta473 ?? '473…', nombre: o.cuenta473 ? o.nombreDe(o.cuenta473) : 'Retenciones que te hacen tus clientes', concepto: `Retención factura ${o.numero}`, debe: o.c.retencion, haber: 0 })
  return sal
}

/** El asiento de una rectificativa: la DIFERENCIA entre lo que dice la factura corregida y la que corrige, por cuenta y por tipo.
 *  Lo que sube va como una factura (430 al debe); lo que baja, al otro lado. Sin diferencia («datos»), sin asiento. */
export function asientoDiferencia(o: {
  numero: string; cuenta430: string; nombreCliente: string; antes: readonly Linea[]; ahora: readonly Linea[]; cat: Pick<Catalogos, 'tipos'>; recargo: boolean
  codigoDe: (cuentaId: string) => string; nombreDe: (codigo: string) => string; cuenta477: (pct: number) => string
}): Apunte[] {
  const conc = `Factura ${o.numero}`
  const a = cifras(o.antes, [], null, () => 0, o.cat, o.recargo)
  const d = cifras(o.ahora, [], null, () => 0, o.cat, o.recargo)
  const total = redondear(d.total - a.total)
  const sal: Apunte[] = []
  const lado = (cuenta: string, concepto: string, importe: number, alDebeSiPositivo: boolean): void => {
    if (!importe) return
    const alDebe = alDebeSiPositivo ? importe > 0 : importe < 0
    sal.push({ cuenta, nombre: o.nombreDe(cuenta), concepto, debe: alDebe ? Math.abs(importe) : 0, haber: alDebe ? 0 : Math.abs(importe) })
  }
  if (total) sal.push({ cuenta: o.cuenta430, nombre: o.nombreCliente, concepto: conc, debe: Math.max(total, 0), haber: Math.max(-total, 0) })
  const porCuenta = new Map<string, number>()
  for (const [ls, k] of [[o.antes, -1], [o.ahora, 1]] as const) for (const l of ls) porCuenta.set(l.cuentaId, redondear((porCuenta.get(l.cuentaId) ?? 0) + k * importeLinea(l)))
  for (const [id, dif] of [...porCuenta.entries()].sort((x, y) => x[0].localeCompare(y[0]))) lado(o.codigoDe(id), conc, dif, false)
  const pcts = new Set([...a.porTipo, ...d.porTipo].map((t) => t.pct))
  for (const pct of [...pcts].sort((x, y) => y - x)) {
    const de = (c: Cifras, k: 'iva' | 'recargo') => c.porTipo.filter((t) => t.pct === pct && !t.exento).reduce((n, t) => n + t[k], 0)
    const cod = o.cuenta477(pct)
    lado(cod, `IVA factura ${o.numero}`, redondear(de(d, 'iva') - de(a, 'iva')), false)
    lado(cod, `Recargo de equivalencia factura ${o.numero}`, redondear(de(d, 'recargo') - de(a, 'recargo')), false)
  }
  return sal
}

// ── Lo que cambia, en palabras (para la confirmación y el historial) ─────────────────────────────────────────────────
export type Cambio = { campo: string; rotulo: string; antes: string; despues: string; antesDetalle?: string; despuesDetalle?: string }

const euros = (x: number) => `${x.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
const fechaEs = (iso: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—')

export function loQueCambia(antes: Emitida, ahora: { cliente: Cliente; fecha: string; lineas: readonly Linea[]; suplidos: readonly Suplido[]; retencionId: string | null; formaCobroId: string | null }, totalNuevo: number,
  nombres: { forma: (id: string | null) => string; retencion: (id: string | null) => string }): Cambio[] {
  const c: Cambio[] = []
  if (ahora.cliente.id !== antes.cliente.id) {
    c.push({ campo: 'cliente', rotulo: 'Cliente', antes: antes.cliente.nombre, despues: ahora.cliente.nombre,
      antesDetalle: [antes.cliente.nif, antes.cliente.cuenta].filter(Boolean).join(' · '), despuesDetalle: [ahora.cliente.nif, ahora.cliente.cuenta].filter(Boolean).join(' · ') })
    const dA = [antes.cliente.calle, antes.cliente.cp, antes.cliente.ciudad].filter(Boolean).join(', ')
    const dD = [ahora.cliente.calle, ahora.cliente.cp, ahora.cliente.ciudad].filter(Boolean).join(', ')
    if (dA !== dD) c.push({ campo: 'direccion', rotulo: 'Dirección fiscal', antes: dA || '—', despues: dD || '—' })
  }
  if (ahora.fecha !== antes.fecha) c.push({ campo: 'fecha', rotulo: 'Fecha', antes: fechaEs(antes.fecha), despues: fechaEs(ahora.fecha) })
  const txt = (ls: readonly Linea[]) => ls.map((l) => `${l.concepto} ${euros(importeLinea(l))} (${l.pct} %)`).join(' · ')
  if (JSON.stringify(ahora.lineas) !== JSON.stringify(antes.lineas)) c.push({ campo: 'lineas', rotulo: 'Conceptos', antes: txt(antes.lineas) || '—', despues: txt(ahora.lineas) || '—' })
  const sup = (ls: readonly Suplido[]) => ls.map((x) => `${x.concepto} ${euros(x.importe)}`).join(' · ') || 'ninguno'
  if (JSON.stringify(ahora.suplidos) !== JSON.stringify(antes.suplidos)) c.push({ campo: 'suplidos', rotulo: 'Suplidos', antes: sup(antes.suplidos), despues: sup(ahora.suplidos) })
  if (ahora.retencionId !== antes.retencionId) c.push({ campo: 'retencion', rotulo: 'Retención', antes: nombres.retencion(antes.retencionId), despues: nombres.retencion(ahora.retencionId) })
  if (ahora.formaCobroId !== antes.formaCobroId) c.push({ campo: 'forma', rotulo: 'Forma de pago', antes: nombres.forma(antes.formaCobroId), despues: nombres.forma(ahora.formaCobroId) })
  if (redondear(totalNuevo) !== redondear(antes.total)) c.push({ campo: 'total', rotulo: 'Total', antes: euros(antes.total), despues: euros(totalNuevo) })
  return c
}

// ── Guardar ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export async function guardarModificacion(o: {
  facturaId: string; antes: Emitida; cliente: Cliente; fecha: string; lineas: readonly Linea[]; suplidos: readonly Suplido[]
  retencionId: string | null; formaCobroId: string | null; pagador: boolean; quien: string | null
  otros?: { vence: string | null; notas: string | null; localId: string | null; correo: string | null }
}): Promise<{ texto: string; erp10: boolean; nada: boolean }> {
  const datos: Record<string, unknown> = {}
  // E8e · Lo demás de la factura (vencimiento, notas, local, correo), si cambia.
  if (o.otros) {
    if (o.otros.vence !== (o.antes.vence ?? null)) datos.vence = o.otros.vence
    if (o.otros.notas !== (o.antes.notas ?? null)) datos.notas = o.otros.notas
    if (o.otros.localId !== (o.antes.localId ?? null)) datos.local_id = o.otros.localId
    if (o.otros.correo !== (o.antes.correo ?? null)) datos.correo = o.otros.correo
  }
  if (o.cliente.id !== o.antes.cliente.id) datos.cliente_id = o.cliente.id
  if (o.fecha !== o.antes.fecha) datos.fecha = o.fecha
  if (o.retencionId !== o.antes.retencionId) datos.retencion_id = o.retencionId
  if (o.formaCobroId !== o.antes.formaCobroId) datos.forma_cobro_id = o.formaCobroId
  const lineasCambian = JSON.stringify(o.lineas) !== JSON.stringify(o.antes.lineas)
  const suplidosCambian = JSON.stringify(o.suplidos) !== JSON.stringify(o.antes.suplidos)
  const r = await rpc<Fila>('conta_venta_modificar_emitida', {
    p_id: o.facturaId, p_datos: datos,
    p_lineas: lineasCambian ? o.lineas.map((l) => ({ concepto: l.concepto, cantidad: l.cantidad, precio: l.precio, descuento: l.descuento, tipo_id: l.tipoId, cuenta_id: l.cuentaId, retencion_id: l.retencionId })) : null,
    p_suplidos: suplidosCambian ? o.suplidos.map((x) => ({ concepto: x.concepto, importe: x.importe, cuenta_id: x.cuentaId })) : null,
    p_pagador: o.pagador, p_quien_nombre: o.quien,
  })
  return { texto: s(r.texto), erp10: !!r.erp10, nada: !!r.nada }
}

/** TXT1 · Corregir solo el TEXTO de una factura emitida (aunque ya se enviara): conta_venta_se_puede_corregir_texto y conta_venta_corregir_texto (20261219T0030). */
export type SePuedeTexto = { puede: boolean; porque: string | null; enviada: boolean; corregida: { cuando: string; quien: string } | null }
export async function sePuedeCorregirTexto(facturaId: string): Promise<SePuedeTexto> {
  const r = await rpc<Fila>('conta_venta_se_puede_corregir_texto', { p_id: facturaId })
  const c = r.corregida as Fila | null
  return { puede: !!r.puede, porque: (r.porque as string) ?? null, enviada: !!r.enviada, corregida: c ? { cuando: s(c.cuando), quien: s(c.quien) } : null }
}
export async function lineasParaTexto(accountId: string, facturaId: string): Promise<{ posicion: number; concepto: string }[]> {
  const { data, error } = await tabla('customer_invoice_line').select('position, concept').eq('account_id', accountId).eq('invoice_id', facturaId).order('position')
  if (error) throw new Error(mensaje('No he podido leer los conceptos', error))
  return ((data ?? []) as Fila[]).map((x) => ({ posicion: n(x.position), concepto: s(x.concept) }))
}
export async function corregirTexto(facturaId: string, lineas: { posicion: number; concepto: string }[], motivo: string, quien: string | null): Promise<{ texto: string; nada: boolean }> {
  const r = await rpc<Fila>('conta_venta_corregir_texto', { p_id: facturaId, p_lineas: lineas, p_motivo: motivo, p_quien_nombre: quien })
  const sin = Array.isArray(r.pdf_qbo_sin_cambiar) ? (r.pdf_qbo_sin_cambiar as unknown[]).map(String) : []
  return { texto: s(r.texto) + (sin.length ? ` OJO: en el PDF de QBO no he encontrado la fila «${sin.join('», «')}»: ese texto del PDF no ha cambiado.` : ''), nada: !!r.nada }
}

export const erp10YaCambiada = (facturaId: string, quien: string | null) => rpc<{ texto: string }>('conta_venta_erp10_ya_cambiada', { p_id: facturaId, p_quien_nombre: quien })

// ── El historial ────────────────────────────────────────────────────────────────────────────────────────────────────
export type Evento = { cuando: string; quien: string; tipo: string; texto: string; cambios: { campo: string; antes: unknown; ahora: unknown }[]; erp10: boolean }

export async function historialDe(accountId: string, facturaId: string): Promise<Evento[]> {
  const { data, error } = await tabla('customer_invoice_event').select('at, by_name, kind, text, detail').eq('account_id', accountId).eq('invoice_id', facturaId).order('at', { ascending: false })
  if (error) throw new Error(mensaje('No he podido leer el historial', error))
  return ((data ?? []) as Fila[]).map((y) => {
    const d = (y.detail ?? {}) as Fila
    return { cuando: s(y.at), quien: s(y.by_name), tipo: s(y.kind), texto: s(y.text), cambios: Array.isArray(d.cambios) ? (d.cambios as { campo: string; antes: unknown; ahora: unknown }[]) : [], erp10: !!d.erp10 }
  })
}

/** Un dato del historial, en palabras: el cliente por su nombre, las líneas por su concepto, los importes en euros. */
export function datoEnPalabras(campo: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return '—'
  if (campo === 'cliente' && typeof v === 'object') { const c = v as Fila; return [s(c.nombre), s(c.nif)].filter(Boolean).join(' · ') }
  if (campo === 'lineas' && Array.isArray(v)) return (v as Fila[]).map((l) => `${s(l.concepto)} ${euros(n(l.importe))}`).join(' · ')
  if (campo === 'suplidos' && Array.isArray(v)) return (v as Fila[]).map((l) => `${s(l.concepto)} ${euros(n(l.importe))}`).join(' · ') || 'ninguno'
  if (campo === 'total') return euros(n(v))
  if (campo === 'fecha' || campo === 'vence') return fechaEs(s(v))
  return s(v)
}

export const ROTULO_CAMPO: Record<string, string> = {
  cliente: 'Cliente', fecha: 'Fecha', lineas: 'Conceptos', suplidos: 'Suplidos', total: 'Total', retencion_id: 'Retención', forma_cobro_id: 'Forma de pago',
  vence: 'Vencimiento', notas: 'Notas', correo: 'Correo', local_id: 'Local',
}

// ── Lo que enseña la ficha además: el asiento, el cobro, el saldo y el tipo de operación ─────────────────────────────────
export type DeLaFicha = {
  asiento: { concepto: string; serie: number | null; numero: number | null; fecha: string; validado: boolean } | null
  cobro: { cuenta: string; nombre: string } | null
  saldo: number | null
  operacion: string | null
  correo: string | null
  eventos: number
}

export async function deLaFicha(accountId: string, f: Emitida, cobros: readonly string[], hoy: string): Promise<DeLaFicha> {
  const [e, cf, lin, ev] = await Promise.all([
    f.entryId ? tabla('journal_entry').select('concept, series, number, entry_date, status').eq('account_id', accountId).eq('id', f.entryId).maybeSingle() : Promise.resolve({ data: null, error: null }),
    tabla('customer_fiscal').select('operation_scope, equivalence_surcharge, email').eq('party_id', f.cliente.id).maybeSingle(),
    cobros.length ? tabla('journal_line').select('entry_id, company_account:company_account_id(code, name)').eq('account_id', accountId).in('entry_id', [...cobros]) : Promise.resolve({ data: [], error: null }),
    tabla('customer_invoice_event').select('id', { count: 'exact', head: true }).eq('account_id', accountId).eq('invoice_id', f.id),
  ])
  const ent = e.data as Fila | null
  const fis = cf.data as Fila | null
  const banco = ((lin.data ?? []) as Fila[]).map((x) => x.company_account as Fila).find((a) => a && !s(a.code).startsWith('43'))
  let saldo: number | null = null
  if (f.cliente.cuenta) {
    const { data } = await tabla('company_account').select('id').eq('company_id', f.companyId).eq('code', f.cliente.cuenta).maybeSingle()
    const id = (data as Fila | null)?.id
    if (id) {
      const { data: l } = await tabla('journal_line').select('debit, credit, journal_entry!inner(status, entry_date)').eq('company_account_id', String(id))
        .eq('journal_entry.status', 'validado').lte('journal_entry.entry_date', hoy)
      saldo = redondear(((l ?? []) as Fila[]).reduce((a, x) => a + n(x.debit) - n(x.credit), 0))
    }
  }
  const scope = (fis?.operation_scope as string) ?? 'domestic'
  return {
    asiento: ent ? { concepto: s(ent.concept), serie: ent.series as number ?? null, numero: ent.number as number ?? null, fecha: s(ent.entry_date), validado: ent.status === 'validado' } : null,
    cobro: banco ? { cuenta: s(banco.code), nombre: s(banco.name) } : null,
    saldo,
    operacion: fis?.equivalence_surcharge ? 'Recargo de equivalencia' : scope === 'eu' ? 'Entregas intracomunitarias' : scope === 'export' ? 'Exportaciones' : 'Operaciones interiores',
    correo: (fis?.email as string) ?? null,
    eventos: ev.count ?? 0,
  }
}

/**
 * La vista previa del PDF con los cambios: EL MISMO PDF que se guardará (pdfDeLaFactura, el de «Hacer los PDF que faltan»),
 * hecho aquí con la factura leída y lo que se está cambiando. Devuelve su dirección (blob) para enseñarlo.
 */
export async function vistaPreviaPdf(accountId: string, facturaId: string | null, cambios: { cliente: Cliente; fecha: string; fechaOperacion?: string | null; lineas: readonly Linea[]; c: Cifras; recargo?: boolean; tipos: Catalogos['tipos']; forma: string | null; nueva?: boolean; companyId?: string }): Promise<string> {
  // E8c · La nueva (en blanco o copiada) aún no existe: el PDF sale con sus datos y sin número, como la V01 (id vacío: sin recibo).
  const base = facturaId ? await leerFactura(accountId, facturaId) : null
  if (facturaId && !base) throw new Error('No encuentro la factura.')
  const nueva = !facturaId || cambios.nueva
  const f = base ?? facturaEnBlanco()
  const empresa = await empresaDelPdf(accountId, cambios.companyId ?? await companyDe(accountId, facturaId!))
  const conRecargo = cambios.recargo ?? f.recargo
  const g = {
    ...f, recargo: conRecargo, recargoImporte: cambios.c.recargo, companyId: cambios.companyId ?? f.companyId, id: nueva ? NIL : f.id, numero: nueva ? 'sin número hasta emitirla' : f.numero, estado: nueva ? 'borrador' as const : f.estado, fecha: cambios.fecha, clienteId: cambios.cliente.id,
    ...(cambios.fechaOperacion !== undefined ? { fechaOperacion: cambios.fechaOperacion } : {}),
    cliente: { ...f.cliente, nombre: cambios.cliente.nombre, nif: cambios.cliente.nif, calle: cambios.cliente.calle, cp: cambios.cliente.cp, ciudad: cambios.cliente.ciudad, pais: cambios.cliente.pais ?? f.cliente.pais },
    lineas: cambios.lineas.map((l, i) => {
      const t = cambios.tipos.find((x) => x.id === l.tipoId)
      return { id: `v${i}`, concepto: l.concepto, cantidad: l.cantidad, precio: l.precio, descuento: l.descuento, tipoId: l.tipoId, tipo: t?.exento ? 0 : (t?.pct ?? l.pct), recargo: conRecargo && !t?.exento ? t?.recargo ?? null : null, cuentaId: l.cuentaId, importe: importeLinea(l), cuota: null }
    }),
    base: cambios.c.base, iva: cambios.c.iva, retencion: cambios.c.retencion, total: cambios.c.total, pdf: null,
  }
  // Una rectificativa sale con la que corrige (sus cifras son la diferencia; sin ella no cuadran).
  const orig = f.corrige ? await leerFactura(accountId, f.corrige.id) : null
  if (orig && f.corrige) {
    const k = f.corrige.tipo === 'anular' ? { base: 0, iva: 0, rec: 0 } : f.corrige.tipo === 'datos' ? { base: orig.base, iva: orig.iva, rec: orig.recargoImporte } : { base: cambios.c.base, iva: cambios.c.iva, rec: cambios.c.recargo }
    g.base = redondear(k.base - orig.base); g.iva = redondear(k.iva - orig.iva); g.recargoImporte = redondear(k.rec - orig.recargoImporte); g.total = redondear(g.base + g.iva + g.recargoImporte); g.retencion = 0
  }
  const datos = datosDelPdf(empresa, g, orig, cambios.forma)
  const bytes = await pdfDeLaFactura(accountId, g, datos.cliente.nif ? datos : { ...datos, cliente: { ...datos.cliente, nif: 'consumidor final' } })
  return URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }))
}

async function companyDe(accountId: string, facturaId: string): Promise<string> {
  const { data, error } = await tabla('customer_invoice').select('company_id').eq('account_id', accountId).eq('id', facturaId).maybeSingle()
  if (error || !data) throw new Error(mensaje('No he podido leer la empresa de la factura', error))
  return s((data as Fila).company_id)
}

// ── E8c · Factura nueva (en blanco o copiada), anterior y siguiente ────────────────────────────────────────────────────
const NIL = '00000000-0000-0000-0000-000000000000'
function facturaEnBlanco(): FacturaGuardada {
  return { id: NIL, estado: 'borrador', rectificativa: false, corrige: null, origen: 'manual' as FacturaGuardada['origen'], serie: '', numero: null, fecha: '', fechaOperacion: null, vence: null, clienteId: null,
    cliente: { nombre: null, nif: null, pais: 'ES', calle: null, cp: null, ciudad: null, provincia: null, correo: null, nifComprobado: false }, porque: null, localId: null,
    formaCobroId: null, notas: null, correo: null, retencionId: null, recargo: false, base: 0, iva: 0, recargoImporte: 0, retencion: 0, total: 0, entryId: null, pdf: null,
    enviadaEl: null, emitidaEl: null, emitidaPor: null, creadaPor: null, lineas: [], eventos: [], cobros: [], rectificativas: [], estadoCobro: null }
}

/** La factura nueva de la ficha: copiada de otra (todo igual salvo el número y con fecha de hoy) o en blanco. */
export async function emitidaNueva(accountId: string, companyId: string, copiaDe: string | null, hoy: string, borradorId?: string | null, clienteId?: string | null): Promise<Emitida & { serie: string | null }> {
  // E8d · Un borrador guardado (factura o rectificativa sin emitir) se abre tal cual, para seguir y emitirlo.
  if (borradorId) { const x = await leerEmitida(accountId, borradorId); return { ...x, numero: '', serie: x.serie ?? null } }
  if (copiaDe) {
    const x = await leerEmitida(accountId, copiaDe)
    return { ...x, id: '', numero: '', fecha: hoy, vence: null, entryId: null, estado: 'borrador', rectifica: null, pdf: false, serie: x.serie ?? null }
  }
  // La serie de facturas por defecto de la empresa (Numeración); si no tiene, la 1.
  const { data } = await tabla('invoice_series').select('code, is_default').eq('company_id', companyId).eq('is_active', true).eq('doc_type', 'invoice')
    .order('is_default', { ascending: false }).order('code').limit(1)
  const serie = s(((data ?? []) as Fila[]).find((x) => x.is_default)?.code) || '1'
  const blanca = { id: '', companyId, numero: '', fecha: hoy, vence: null, formaCobroId: null, retencionId: null, recargo: false, total: 0, entryId: null, serie, estado: 'borrador' as const,
    cliente: { id: '', nombre: '', nif: '', calle: '', cp: '', ciudad: '', cuenta: null }, lineas: [], suplidos: [], rectifica: null, porque: null }
  if (!clienteId) return blanca
  // Desde la ficha de un cliente («Hacer la factura»): la nueva, con él y sus condiciones puestos.
  const [cliente, x] = await Promise.all([clientePorId(accountId, companyId, clienteId), condicionesDelCliente(accountId, companyId, clienteId)])
  return { ...blanca, cliente, ...conCondiciones(blanca, x) }
}

/** Lo que la ficha del cliente propone para su factura: su retención, sus días de pago, su forma de cobro, el correo de la última y si va con recargo. */
export type Condiciones = { retencionId: string | null; dias: number | null; formaCobroId: string | null; correo: string | null; recargo: boolean }

/** customer_fiscal guarda la forma de cobro con su palabra (lista cerrada) y payment_method la suya; «prepaid» no tiene. */
const FORMA_DE_LA_FICHA: Record<string, string> = { transfer: 'transferencia', direct_debit: 'domiciliacion', card: 'tarjeta', cash: 'efectivo' }

export async function condicionesDelCliente(accountId: string, companyId: string, partyId: string): Promise<Condiciones> {
  const [f, e, em] = await Promise.all([
    tabla('customer_fiscal').select('withholding_rate_id, payment_method, payment_terms_days, equivalence_surcharge').eq('account_id', accountId).eq('party_id', partyId).maybeSingle(),
    tabla('customer_invoice').select('email_to').eq('account_id', accountId).eq('company_id', companyId).eq('party_id', partyId).not('email_to', 'is', null).order('created_at', { ascending: false }).limit(1),
    tabla('company').select('tax_id').eq('id', companyId).maybeSingle(),
  ])
  for (const r of [f, e, em]) if (r.error) throw new Error(mensaje('No he podido leer las condiciones del cliente', r.error))
  const x = (f.data ?? {}) as Fila
  const [ret, forma] = await Promise.all([
    x.withholding_rate_id ? tabla('withholding_rate').select('id, code').eq('id', s(x.withholding_rate_id)).maybeSingle() : Promise.resolve({ data: null, error: null }),
    FORMA_DE_LA_FICHA[s(x.payment_method)] ? tabla('payment_method').select('id, account_id').eq('code', FORMA_DE_LA_FICHA[s(x.payment_method)]).or(`account_id.is.null,account_id.eq.${accountId}`).order('sort_order').limit(1) : Promise.resolve({ data: [], error: null }),
  ])
  for (const r of [ret, forma]) if (r.error) throw new Error(mensaje('No he podido leer las condiciones del cliente', r.error))
  // RET1 · La retención de profesionales de la ficha solo la trae una empresa persona física: a una sociedad no se le retiene por sus servicios.
  const w = ret.data as Fila | null
  const retiene = !!w && (s(w.code) !== 'profesional' || retieneQ10((em.data as Fila | null)?.tax_id))
  return {
    retencionId: retiene ? s(w!.id) : null, dias: x.payment_terms_days === null || x.payment_terms_days === undefined ? null : n(x.payment_terms_days),
    formaCobroId: s(((forma.data ?? []) as Fila[])[0]?.id) || null, correo: s(((e.data ?? []) as Fila[])[0]?.email_to) || null, recargo: x.equivalence_surcharge === true,
  }
}

/** Las condiciones del cliente sobre lo escrito: solo rellenan lo que está vacío; el recargo, siempre el de su ficha. */
export function conCondiciones(e: { fecha: string; vence?: string | null; formaCobroId: string | null; retencionId: string | null; correo?: string | null }, x: Condiciones):
{ vence: string | null; formaCobroId: string | null; retencionId: string | null; correo: string | null; recargo: boolean } {
  return { vence: e.vence ?? venceCon(e.fecha, x.dias), formaCobroId: e.formaCobroId ?? x.formaCobroId, retencionId: e.retencionId ?? x.retencionId, correo: e.correo || x.correo, recargo: x.recargo }
}

/**
 * La nueva se guarda y se emite con las funciones de siempre: la copiada nace de conta_venta_copiar (sus suplidos y el porqué de lo exento),
 * la de en blanco de conta_venta_guardar; las dos se guardan con lo escrito y se emiten con conta_venta_emitir.
 */
export interface DatosNueva { companyId: string; copiaDe: string | null; borradorId?: string | null; serie: string | null; cliente: Cliente; fecha: string; lineas: readonly Linea[]
  /** btgor2 · La fecha de operación si no es la de la factura; null o vacía = la de la factura. */
  fechaOperacion?: string | null
  formaCobroId: string | null; retencionId: string | null; suplidos: readonly Suplido[]; porque?: PorqueSinIva | null; antes?: Emitida | null; motivo?: string | null
  /** REQ2 · Con recargo de equivalencia. Una rectificativa lleva el de la que corrige: la base no deja elegirlo. */
  recargo?: boolean
  vence?: string | null; notas?: string | null; localId?: string | null; correo?: string | null; enviarA?: string | null
  quien: string | null
  /** En cuanto está guardada en borrador: si algo falla después, el siguiente intento sigue con esa y no hace otra. */
  alGuardarse?: (id: string) => void }

/** Lo que aún no está escrito no se guarda: la línea y el suplido que siguen en blanco. */
export const sinLasVacias = <T extends { concepto: string }>(l: readonly T[], importe: (x: T) => number): T[] => l.filter((x) => x.concepto.trim() !== '' || importe(x) !== 0)

/** Qué le falta a un suplido para poder guardarlo, o null (la base lo pide entero también en borrador). */
export function faltaEnSuplidos(l: readonly Suplido[]): string | null {
  const i = l.findIndex((x) => x.concepto.trim() === '' || !(x.importe > 0) || !x.cuentaId)
  return i < 0 ? null : `Al suplido ${i + 1} le falta su concepto, su importe o su cuenta`
}

/** Guardar la nueva en borrador, sin emitirla: sin número y sin asiento. */
export async function guardarNueva(o: DatosNueva): Promise<{ id: string }> {
  const rect = o.antes?.rectifica ?? null
  let id: string | null = o.borradorId ?? null
  if (!id && o.copiaDe) id = (await rpc<{ id: string }>('conta_venta_copiar', { p_id: o.copiaDe, p_quien_nombre: o.quien })).id
  const g = await rpc<{ id: string }>('conta_venta_guardar', {
    p_company: o.companyId, p_id: id,
    // Todo lo de la factura: conta_venta_guardar escribe la cabecera entera (lo que no se ve en la ficha se conserva).
    p_datos: { cliente_id: o.cliente.id, fecha: o.fecha, fecha_operacion: o.fechaOperacion || null, vence: o.vence ?? null, serie: o.serie, forma_cobro_id: o.formaCobroId, retencion_id: o.retencionId,
      local_id: o.localId ?? null, notas: o.notas ?? null, correo: o.correo ?? null, motivo: o.motivo ?? rect?.motivo ?? null,
      ...(o.recargo !== undefined && !rect ? { recargo: o.recargo } : {}),
      ...(o.porque !== undefined ? { tipo_venta: aTipoVenta(o.porque) } : {}) },
    p_lineas: o.lineas.map((l) => ({ concepto: l.concepto, cantidad: l.cantidad, precio: l.precio, descuento: l.descuento, tipo_id: l.tipoId, cuenta_id: l.cuentaId, retencion_id: l.retencionId })),
    p_quien_nombre: o.quien,
  })
  o.alGuardarse?.(g.id)
  if (!rect) await rpc('conta_venta_suplidos_poner', { p_id: g.id, p_suplidos: o.suplidos.map((x) => ({ concepto: x.concepto, importe: x.importe, cuenta_id: x.cuentaId })) })
  return { id: g.id }
}

/** Emitir la nueva: guardarla con lo escrito y darle su número (conta_venta_emitir). */
export async function emitirNueva(o: DatosNueva & { accountId: string
  /** ha8in7 · La serie elegida lleva la numeración de QBO: antes de numerar, Sumied vuelve a leer ERP10 (como «Facturar el mes»). */
  leerErp10?: boolean
  /** EMI2 · Por dónde va, en palabras, mientras se emite. */
  avance?: (texto: string) => void }): Promise<{ id: string; numero: string; pasos: string[] }> {
  const pasos: string[] = []
  const rect = o.antes?.rectifica ?? null
  o.avance?.('Guardándola…')
  const g = await guardarNueva(o)
  // F27 · Una rectificativa de QBO (serie 2): antes de numerarla, Sumied vuelve a leer ERP10, como hacía su ficha de antes.
  // ha8in7 · Una factura nueva en una serie con la numeración de QBO, igual: lo de ERP10 entra antes de numerar, y la base sigue
  // detrás de lo último de ERP10 (nunca repite). Si ERP10 no se puede leer, no se emite: la factura queda en borrador.
  if ((rect && o.serie === '2') || (!rect && o.leerErp10 && o.serie)) {
    // EMI2 (30/12) · Una sola: dos preguntas a ERP10, no su contabilidad entera (esa, solo si va por delante de Sumied).
    let x: Awaited<ReturnType<typeof leerErp10ParaUna>>
    try { x = await leerErp10ParaUna({ accountId: o.accountId, companyId: o.companyId, serie: rect ? '2' : o.serie!, ejercicio: Number(o.fecha.slice(0, 4)), quien: o.quien }, o.avance) }
    catch (e) { throw new Error(`No se emite: antes de numerar en la serie ${rect ? '2' : o.serie}, Sumied comprueba el número en ERP10 y no ha podido (${e instanceof Error ? e.message.replace(/\.$/, '') : String(e)}). La factura queda en borrador`, { cause: e }) }
    if (x.sinContabilizar) pasos.push(`ERP10 tiene ${x.sinContabilizar} sin contabilizar.`)
    if (x.traidas.length) pasos.push(`Traídas de ERP10 antes de numerar: ${x.traidas.join(', ')}.`)
  }
  o.avance?.('Dándole su número y su asiento…')
  const e = await rpc<{ id: string; numero: string; asiento: string | null }>('conta_venta_emitir', { p_id: g.id, p_quien_nombre: o.quien })
  // EMI3 · Si pasa sola a ERP10 (o, donde está encendido, cómo ha ido a Diez). Con traspaso mensual a Diez va con el mes.
  if (e.asiento) {
    const d = await trasEmitir({ accountId: o.accountId, companyId: o.companyId, entryId: e.asiento, fecha: o.fecha, rectificativa: !!rect })
    if (d) pasos.push(d.texto)
  }
  return { id: g.id, numero: e.numero, pasos }
}

/** Las cifras de unas líneas, sin retención ni suplidos (para la diferencia de una rectificativa). */
export function baseEIva(ls: readonly Linea[], cat: Pick<Catalogos, 'tipos'>, conRecargo = false): { base: number; iva: number; recargo: number } {
  const c = cifras(ls, [], null, () => 0, cat, conRecargo)
  return { base: c.base, iva: c.iva, recargo: c.recargo }
}

/** ha8in7 · Las series que se pueden elegir al emitir en la empresa, con el número que saldría (conta_venta_series_para_emitir). */
export async function seriesParaEmitir(companyId: string, anio: number): Promise<SerieParaEmitir[]> {
  const r = await rpc<Fila[] | null>('conta_venta_series_para_emitir', { p_company: companyId, p_anio: anio })
  return (r ?? []).map(deLaBase)
}

/** La emitida anterior y la siguiente de la misma serie, año y empresa, por número (← →, Re Pág / Av Pág). */
export async function vecinasDeLaSerie(accountId: string, facturaId: string): Promise<{ antes: { id: string; numero: string } | null; despues: { id: string; numero: string } | null }> {
  const { data } = await tabla('customer_invoice').select('company_id, series_code, fiscal_year, number').eq('account_id', accountId).eq('id', facturaId).maybeSingle()
  const f = data as Fila | null
  if (!f || f.number === null) return { antes: null, despues: null }
  const q = () => tabla('customer_invoice').select('id, number_text').eq('account_id', accountId).eq('company_id', s(f.company_id)).eq('series_code', s(f.series_code))
    .eq('fiscal_year', n(f.fiscal_year)).neq('status', 'borrador')
  const [a, d] = await Promise.all([q().lt('number', n(f.number)).order('number', { ascending: false }).limit(1), q().gt('number', n(f.number)).order('number').limit(1)])
  const una = (x: { data: unknown }) => { const r = ((x.data ?? []) as Fila[])[0]; return r ? { id: s(r.id), numero: s(r.number_text) } : null }
  return { antes: una(a), despues: una(d) }
}

/** E8c · La de una nueva (en blanco o copiada): nada que comprobar todavía. */
export const SE_NUEVA: SePuede = {
  puede: true, porque: null, motivo: null, condiciones: { verifactu: { ok: true, cuando: null }, trimestre: { ok: true, periodo: null }, enviada: { ok: true, cuando: null } },
  rectificativa: false, erp10: false, diez: false, erp10PorCambiar: false, modificada: null, cobros: [], pagador: [], asiento: { id: null, serie: null, numero: null }, cuotas: [], recibo: null,
}


/** E8d · Un cliente por su id (el recién dado de alta desde la ficha), con los datos fiscales de su ficha y su 430. */
export async function clientePorId(accountId: string, companyId: string, partyId: string): Promise<Cliente> {
  const { data, error } = await tabla('party').select('id, name, tax_id, customer_fiscal(legal_name, fiscal_street, fiscal_postal_code, fiscal_city, country_code)').eq('account_id', accountId).eq('id', partyId).maybeSingle()
  if (error || !data) throw new Error(mensaje('No he podido leer el cliente nuevo', error))
  const y = data as Fila
  const fx = (Array.isArray(y.customer_fiscal) ? y.customer_fiscal[0] : y.customer_fiscal) as Fila | null
  return { id: s(y.id), nombre: s(fx?.legal_name) || s(y.name), nif: s(y.tax_id), calle: s(fx?.fiscal_street), cp: s(fx?.fiscal_postal_code), ciudad: s(fx?.fiscal_city), pais: s(fx?.country_code) || null, cuenta: await cuentaDelCliente(companyId, s(y.id)) }
}

/** E8d · Lo justo para saber cómo abrir una factura de Facturación en la ficha: su estado y su empresa. */
export async function cabeceraDe(accountId: string, facturaId: string): Promise<{ estado: 'borrador' | 'emitida' | 'anulada'; companyId: string }> {
  const { data, error } = await tabla('customer_invoice').select('status, company_id').eq('account_id', accountId).eq('id', facturaId).maybeSingle()
  if (error || !data) throw new Error(mensaje('Esa factura no está', error))
  return { estado: s((data as Fila).status) as 'borrador' | 'emitida' | 'anulada', companyId: s((data as Fila).company_id) }
}
