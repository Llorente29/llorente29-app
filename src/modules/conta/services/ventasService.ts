// src/modules/conta/services/ventasService.ts
//
// V01 · Entrega 1 · Ventas › Facturas: leer y escribir las facturas de venta.
//
//   · La lista junta las de Sumied (customer_invoice, con sus cobros) y las
//     que ya estaban en el libro de expedidas (los resúmenes del cierre del día
//     y las traídas de Diez), leídas con su servicio de siempre
//     (leerLibroRegistro) y sin las de Sumied, que ya están por su factura.
//     El envío a Diez de cada asiento, de external_send (leerEnviosDiez).
//   · Escribir, solo por las funciones de la base (conta_venta_*): guardar el
//     borrador, borrarlo, emitirlo, corregir, cobrar. El PDF se hace aquí
//     (como el resumen de ventas) y se guarda con conta_venta_pdf_guardar; el
//     correo, por la función del servidor conta-venta-correo; Diez, con
//     enviarADiez (conDiezService), como cualquier asiento validado.
// Todo filtrado por cuenta y empresa (regla 9).

import { supabase } from '@/lib/supabase'
import { rpc, tabla, mensaje } from '@/modules/conta/services/bd'
import { leerTodas } from '@/modules/conta/lib/leerTodas'
import { leerLibroRegistro } from '@/modules/conta/services/librosService'
import { leerEnviosDiez, leerEnvioEmpresa } from '@/modules/conta/services/envioDiezService'
import { MAX_FILAS, facturasDeAnotaciones, mesesDeLaVentana } from '@/modules/conta/facturacion/emitidas'
import type { AnotacionLibro } from '@/modules/conta/lib/libroRegistro'
import { cifrasDe, cifrasGuardadas, conDiasTpv, conLibroTpv, diezDeFactura, diferenciaDe, repetidasDeLaBase, type EstadoCobroBase, type FacturaVenta, type FilaEmitidaTpv, type FilaLibroTpv, type OrigenFactura } from '@/modules/conta/lib/facturasVenta'
import { jsPDF } from 'jspdf'
import { facturaVentaPdf, type DatosFacturaPdf } from '../../../../supabase/functions/_shared/facturaVentaPdf.ts'
import { facturaSumiedPdf, type DatosFacturaSumied } from '../../../../supabase/functions/_shared/facturaSumiedPdf.ts'
import { comprobarFacturaQbo, facturaQboPdf, type DatosFacturaQbo } from '../../../../supabase/functions/_shared/facturaQboPdf.ts'
import { datosQboDeVenta, direccionQbo, guardadoEsLaFactura, pagadoDeCobros } from '../../../../supabase/functions/_shared/factura/qboDeVenta.ts'
import { emisorQbo } from '../../../../supabase/functions/_shared/factura/emisorQbo.ts'
import { datosDeEmitida, emitidaDeLaBase } from '../../../../supabase/functions/_shared/factura/loteQbo/lote.ts'
import { datosQboDeRecibo } from '../../../../supabase/functions/_shared/cobro/qboDeRecibo.ts'
import { idsDeLinea, montarDatosSumied } from '../../../../supabase/functions/_shared/cobro/facturaSumiedDatos.ts'
import { modulosQr } from '@/modules/conta/lib/verifactu/qr'
import { MENCION_SIN_IVA, aTipoVenta, dePorque, type PorqueSinIva } from '@/modules/conta/lib/ventasSinIva'

type Fila = Record<string, unknown>
const s = (v: unknown): string | null => (v === null || v === undefined || v === '' ? null : String(v))
const n = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v))

async function leer(q: PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>, que: string): Promise<Fila[]> {
  const { data, error } = await q
  if (error) throw new Error(mensaje(`No he podido leer ${que}`, error))
  return (data as Fila[] | null) ?? []
}

const COLS = 'id, status, doc_type, origin, series_code, number_text, issue_date, due_date, party_id, customer, location_id, base, tax, total, entry_id, sent_at, corrects_id'

/** Las facturas de Sumied de la empresa (todas: son pocas), sus cobros y su estado de cobro (PC01: de la base, conta_factura_cobro). */
async function deSumied(accountId: string, companyId: string): Promise<{ filas: Fila[]; repetidas: Set<string>; cobros: { factura: string; fecha: string; importe: number }[]; estados: Map<string, EstadoCobroBase> }> {
  const filas = await leer(tabla('customer_invoice').select(COLS).eq('account_id', accountId).eq('company_id', companyId)
    .order('issue_date', { ascending: false }), 'las facturas de venta')
  const [cobros, estados] = filas.length === 0 ? [[], []] : await Promise.all([
    leer(tabla('customer_invoice_payment').select('invoice_id, paid_on, amount').eq('account_id', accountId).eq('company_id', companyId), 'los cobros de las facturas'),
    leer(tabla('conta_factura_cobro').select('invoice_id, estado').eq('account_id', accountId).eq('company_id', companyId), 'el estado de cobro de las facturas'),
  ])
  // X14i · Las repetidas en ERP10 (customer_invoice.import_repeated, de la 20261126T0710). Mientras la base no la tenga, ninguna
  // lo está; otro error se dice, no se esconde.
  const repetidas = new Set<string>()
  if (filas.length) {
    const { data, error } = await tabla('customer_invoice').select('id').eq('account_id', accountId).eq('company_id', companyId).eq('import_repeated', true)
    for (const id of repetidasDeLaBase(data as Fila[] | null, error)) repetidas.add(id)
  }
  return {
    filas,
    repetidas,
    cobros: cobros.map((c) => ({ factura: String(c.invoice_id), fecha: String(c.paid_on), importe: n(c.amount) })),
    estados: new Map(estados.map((e) => [String(e.invoice_id), String(e.estado) as EstadoCobroBase])),
  }
}

/** Las facturas del libro (las que no son de Sumied), juntadas como en Emitidas (facturasDeAnotaciones). */
function delLibro(anot: readonly AnotacionLibro[]): Omit<FacturaVenta, 'diez'>[] {
  const fuente = new Map(anot.map((a) => [a.entryId, a.sourceType]))
  const origen = (entryId: string): OrigenFactura => {
    const t = fuente.get(entryId)
    if (t === 'migrated') return 'traida'
    if (t === 'sales_day' || t === 'sales_adjustment') return 'cierre_dia'
    if (t === 'channel_settlement' || t === 'licensed_settlement') return 'automatica'
    return 'a_mano'
  }
  return facturasDeAnotaciones(anot).map((e) => ({
    id: `libro:${e.id}`, fuente: 'libro' as const, entryId: e.entryId, numero: e.numero, serie: e.numero?.split('-')[0] ?? null, fecha: e.fecha, vence: null,
    cliente: e.cliente, nif: e.nif, origen: origen(e.entryId),
    base: e.base, iva: e.iva, total: e.total, cobrado: 0,
    guardado: e.estado === 'anulada' ? 'anulada' as const : 'emitida' as const, enviada: false, rectificativa: /rectificativa/i.test(e.tipo), localId: null,
    estadoCobro: null,
  }))
}

/**
 * Los días del TPV contabilizados para «Facturas emitidas». R15b: con las filas de su libro de IVA
 * (conta_tpv_emitidas_libro, de la 20261121T2347: por serie, facturas con NIF y devoluciones). Sin ella (antes de
 * aplicarse), los del R15 (conta_tpv_emitidas, de la 20261121T1712); sin ninguna, la lista sale como siempre.
 */
async function leerDiasTpvEmitidos(companyId: string, desde: string, hasta: string): Promise<{ libro: true; filas: FilaLibroTpv[] } | { libro: false; filas: FilaEmitidaTpv[] }> {
  const n = (x: unknown) => Number(x ?? 0)
  try {
    const r = await rpc<FilaLibroTpv[] | null>('conta_tpv_emitidas_libro', { p_company: companyId, p_desde: desde, p_hasta: hasta })
    return { libro: true, filas: (r ?? []).map((x) => ({ ...x, base: n(x.base), cuota: n(x.cuota), total: n(x.total), documentos: n(x.documentos) })) }
  } catch (e) {
    // Solo si la base aún no la tiene; otro error se dice, no se esconde.
    if (!/PGRST202|could not find the function|does not exist/i.test(e instanceof Error ? e.message : String(e))) throw e
    try {
      const r = await rpc<FilaEmitidaTpv[] | null>('conta_tpv_emitidas', { p_company: companyId, p_desde: desde, p_hasta: hasta })
      return { libro: false, filas: (r ?? []).map((x) => ({ ...x, base: n(x.base), cuota: n(x.cuota), total: n(x.total) }) as FilaEmitidaTpv) }
    } catch {
      return { libro: false, filas: [] }
    }
  }
}

export interface DatosFacturas {
  facturas: FacturaVenta[]; cobros: { fecha: string; importe: number }[]; envioEncendido: boolean; alTope: string[]
  /** D2 · Las anotaciones del libro de expedidas de la ventana, ya leídas: la lista de la piel nueva saca de ellas los tipos de IVA, la retención y la operación. */
  anotaciones: AnotacionLibro[]
}

/** La lista entera: las de Sumied y, de la ventana (un mes o los últimos 12), las del libro. */
export async function leerFacturasVenta(accountId: string, companyId: string, desde: string, hasta: string): Promise<DatosFacturas> {
  const [sumied, porMes, envio, tpv] = await Promise.all([
    deSumied(accountId, companyId),
    Promise.all(mesesDeLaVentana(desde, hasta).map(async (m) => ({ m, anot: await leerLibroRegistro(accountId, companyId, ['issued'], m.desde, m.hasta) }))),
    leerEnvioEmpresa(accountId, companyId).catch(() => ({ encendido: false, mensual: false })),
    leerDiasTpvEmitidos(companyId, desde, hasta),
  ])
  const libro = porMes.flatMap((x) => x.anot)
  // Un mes que llega al tope puede tener más: se dice cuál (regla 7).
  const alTope = porMes.filter((x) => x.anot.length >= MAX_FILAS).map((x) => x.m.desde.slice(0, 7))
  const cobradoDe = new Map<string, number>()
  for (const c of sumied.cobros) cobradoDe.set(c.factura, Math.round(((cobradoDe.get(c.factura) ?? 0) + c.importe) * 100) / 100)
  const propias: Omit<FacturaVenta, 'diez'>[] = sumied.filas.map((f) => {
    const cli = (f.customer ?? {}) as Fila
    return {
      id: String(f.id), fuente: 'sumied' as const, entryId: s(f.entry_id), numero: s(f.number_text), serie: s(f.series_code),
      fecha: String(f.issue_date), vence: s(f.due_date), cliente: s(cli.nombre), nif: s(cli.nif), origen: String(f.origin) as OrigenFactura,
      base: n(f.base), iva: n(f.tax), total: n(f.total), cobrado: cobradoDe.get(String(f.id)) ?? 0,
      guardado: String(f.status) as FacturaVenta['guardado'], enviada: !!f.sent_at, rectificativa: f.doc_type === 'rectificativa', localId: s(f.location_id),
      estadoCobro: sumied.estados.get(String(f.id)) ?? null,
      ...(sumied.repetidas.has(String(f.id)) ? { repetidaEnErp10: true as const } : {}),
    }
  })
  // Lo de Sumied ya está por su factura: su anotación del libro no se repite.
  const deSumiedEnLibro = new Set(propias.map((f) => f.entryId).filter(Boolean))
  const delLibroSinSumied = delLibro(libro.filter((a) => !deSumiedEnLibro.has(a.entryId) && a.sourceType !== 'customer_invoice'))
  const ajenas = tpv.libro ? conLibroTpv(delLibroSinSumied, tpv.filas) : conDiasTpv(delLibroSinSumied, tpv.filas)
  const todas = [...propias, ...ajenas]
  const ids = todas.map((f) => f.entryId).filter((x): x is string => !!x)
  const { envios } = ids.length ? await leerEnviosDiez(accountId, ids) : { envios: new Map() }
  return {
    facturas: todas.map((f) => ({ ...f, diez: f.fuente === 'libro' && f.origen === 'traida' ? 'enviada' : diezDeFactura(f.entryId ? envios.get(f.entryId)?.status : undefined, envio, f.guardado !== 'borrador') })),
    cobros: sumied.cobros.map((c) => ({ fecha: c.fecha, importe: c.importe })),
    envioEncendido: envio.encendido,
    alTope,
    anotaciones: libro,
  }
}

// ── Una factura ───────────────────────────────────────────────────────────────

/** cuota: la de IVA guardada al emitir (V01b, la del libro de su asiento); null en un borrador. */
export interface LineaGuardada { id: string; concepto: string; cantidad: number; precio: number; descuento: number; tipoId: string; tipo: number; recargo: number | null; cuentaId: string; importe: number; cuota: number | null }
export interface EventoFactura { cuando: string; tipo: string; texto: string; quien: string | null }
export interface CobroFactura { id: string; fecha: string; importe: number; forma: string | null; nota: string | null; quien: string | null }

export interface FacturaGuardada {
  id: string
  /** FQM1 · Su empresa (para saber con qué modelo de PDF sale). */
  companyId?: string
  estado: 'borrador' | 'emitida' | 'anulada'
  rectificativa: boolean
  corrige: { id: string; numero: string | null; tipo: 'importes' | 'anular' | 'datos'; motivo: string | null } | null
  origen: OrigenFactura
  serie: string
  numero: string | null
  fecha: string
  /** btgor2 · La fecha de operación, si no es la de la factura. */
  fechaOperacion: string | null
  vence: string | null
  clienteId: string | null
  cliente: { nombre: string | null; nif: string | null; pais: string | null; calle: string | null; cp: string | null; ciudad: string | null; provincia: string | null; correo: string | null; nifComprobado: boolean }
  /** V03 E2 · Por qué va sin IVA (verifactu_operacion), si tiene líneas sin IVA. */
  porque: PorqueSinIva | null
  localId: string | null
  formaCobroId: string | null
  notas: string | null
  correo: string | null
  retencionId: string | null
  recargo: boolean
  base: number; iva: number; recargoImporte: number; retencion: number; total: number
  entryId: string | null
  pdf: { ruta: string; bytes: number | null } | null
  enviadaEl: string | null
  emitidaEl: string | null
  emitidaPor: string | null
  creadaPor: string | null
  lineas: LineaGuardada[]
  eventos: EventoFactura[]
  cobros: CobroFactura[]
  /** Las rectificativas que la corrigen (su número y si ya están emitidas). */
  rectificativas: { id: string; numero: string | null; estado: string; total: number }[]
  /** PC01 · Su estado de cobro, de la base (conta_factura_cobro). */
  estadoCobro: EstadoCobroBase | null
}

export async function leerFactura(accountId: string, id: string): Promise<FacturaGuardada | null> {
  const [f] = await leer(tabla('customer_invoice').select('*').eq('account_id', accountId).eq('id', id), 'la factura')
  if (!f) return null
  const [lineas, eventos, cobros, rectif, original, estado, operacion] = await Promise.all([
    leer(tabla('customer_invoice_line').select('*').eq('account_id', accountId).eq('invoice_id', id).order('position'), 'sus líneas'),
    leer(tabla('customer_invoice_event').select('at, kind, text, by_name').eq('account_id', accountId).eq('invoice_id', id).order('at', { ascending: false }), 'su historial'),
    leer(tabla('customer_invoice_payment').select('id, paid_on, amount, method, note, created_by_name').eq('account_id', accountId).eq('invoice_id', id).order('paid_on'), 'sus cobros'),
    leer(tabla('customer_invoice').select('id, number_text, status, total').eq('account_id', accountId).eq('corrects_id', id), 'sus rectificativas'),
    f.corrects_id ? leer(tabla('customer_invoice').select('id, number_text').eq('account_id', accountId).eq('id', String(f.corrects_id)), 'la factura que corrige') : Promise.resolve([] as Fila[]),
    leer(tabla('conta_factura_cobro').select('estado').eq('account_id', accountId).eq('invoice_id', id), 'su estado de cobro'),
    leer(tabla('verifactu_operacion').select('calificacion, exenta').eq('account_id', accountId).eq('invoice_id', id), 'por qué va sin IVA'),
  ])
  const cli = (f.customer ?? {}) as Fila
  return {
    id: String(f.id), companyId: String(f.company_id), estado: String(f.status) as FacturaGuardada['estado'], rectificativa: f.doc_type === 'rectificativa',
    corrige: f.corrects_id ? { id: String(f.corrects_id), numero: s(original[0]?.number_text), tipo: String(f.correction_kind) as 'importes' | 'anular' | 'datos', motivo: s(f.correction_reason) } : null,
    origen: String(f.origin) as OrigenFactura, serie: String(f.series_code), numero: s(f.number_text), fecha: String(f.issue_date), vence: s(f.due_date),
    fechaOperacion: s(f.operation_date),
    clienteId: s(f.party_id),
    cliente: { nombre: s(cli.nombre), nif: s(cli.nif), pais: s(cli.pais), calle: s(cli.calle), cp: s(cli.cp), ciudad: s(cli.ciudad), provincia: s(cli.provincia), correo: s(cli.correo), nifComprobado: cli.nif_comprobado === true },
    porque: dePorque(s(operacion[0]?.calificacion), s(operacion[0]?.exenta)),
    localId: s(f.location_id), formaCobroId: s(f.payment_method_id), notas: s(f.notes), correo: s(f.email_to), retencionId: s(f.withholding_rate_id), recargo: f.surcharge === true,
    base: n(f.base), iva: n(f.tax), recargoImporte: n(f.surcharge_amount), retencion: n(f.withholding_amount), total: n(f.total),
    entryId: s(f.entry_id), pdf: f.pdf_path ? { ruta: String(f.pdf_path), bytes: f.pdf_bytes == null ? null : n(f.pdf_bytes) } : null,
    enviadaEl: s(f.sent_at), emitidaEl: s(f.issued_at), emitidaPor: s(f.issued_by_name), creadaPor: s(f.created_by_name),
    lineas: lineas.map((l) => ({ id: String(l.id), concepto: String(l.concept), cantidad: n(l.quantity), precio: n(l.unit_price), descuento: n(l.discount_pct),
      tipoId: String(l.tax_rate_id), tipo: n(l.tax_pct), recargo: l.surcharge_pct == null ? null : n(l.surcharge_pct), cuentaId: String(l.revenue_account_id), importe: n(l.amount),
      cuota: l.tax_amount == null ? null : n(l.tax_amount) })),
    eventos: eventos.map((e) => ({ cuando: String(e.at), tipo: String(e.kind), texto: String(e.text), quien: s(e.by_name) })),
    cobros: cobros.map((c) => ({ id: String(c.id), fecha: String(c.paid_on), importe: n(c.amount), forma: s(c.method), nota: s(c.note), quien: s(c.created_by_name) })),
    rectificativas: rectif.map((r) => ({ id: String(r.id), numero: s(r.number_text), estado: String(r.status), total: n(r.total) })),
    estadoCobro: estado[0] ? String(estado[0].estado) as EstadoCobroBase : null,
  }
}

/** Una URL para ver o bajar el PDF (firmada, una hora). */
export async function urlDelPdf(ruta: string): Promise<string | null> {
  if (!supabase) return null
  const { data, error } = await supabase.storage.from('conta-documentos').createSignedUrl(ruta, 3600)
  if (error) return null
  return data?.signedUrl ?? null
}

// ── Lo que hace falta para escribir una ────────────────────────────────────────

export interface Catalogos {
  clientes: { id: string; nombre: string; nif: string | null; pais: string | null; recargo: boolean; retencionId: string | null; formaCobro: string | null; dias: number | null; correo: string | null }[]
  /** sinIva: el tipo «Exento o 0 %» (V03 E2): la línea necesita su porqué. */
  tipos: { id: string; nombre: string; tipo: number; recargo: number | null; sinIva: boolean }[]
  cuentas: { id: string; code: string; nombre: string }[]
  retenciones: { id: string; nombre: string; tipo: number; /** RET1 · El código del catálogo («profesional», «alquiler»…). */ codigo?: string | null }[]
  formas: { id: string; nombre: string; code: string }[]
}

export async function catalogosFactura(accountId: string, companyId: string): Promise<Catalogos> {
  const [papeles, partes, fiscales, contactos, tipos, cuentas, retenciones, formas] = await Promise.all([
    // A25: clientes, contactos, datos fiscales y correos, enteros (pasan de 1.000 en una empresa grande).
    leerTodas((a, b) => tabla('party_role').select('party_id, role').eq('account_id', accountId).eq('role', 'customer').order('id').range(a, b), 'los clientes'),
    leerTodas((a, b) => tabla('party').select('id, name, tax_id, archived_at').eq('account_id', accountId).is('archived_at', null).order('name').order('id').range(a, b), 'los contactos'),
    leerTodas((a, b) => tabla('customer_fiscal').select('party_id, legal_name, country_code, equivalence_surcharge, withholding_rate_id, payment_method, payment_terms_days').eq('account_id', accountId).order('party_id').range(a, b), 'los datos fiscales'),
    // Los clientes no tienen correo en su ficha: se propone el de su última factura.
    leerTodas((a, b) => tabla('customer_invoice').select('party_id, email_to, created_at').eq('account_id', accountId).eq('company_id', companyId).not('email_to', 'is', null)
      .order('created_at', { ascending: false }).order('id').range(a, b), 'los correos de las facturas'),
    leer(tabla('tax_rate').select('id, name, rate, surcharge_rate, treatment, company_id, valid_to').in('treatment', ['taxed', 'exempt']).or(`company_id.is.null,company_id.eq.${companyId}`).order('rate', { ascending: false }), 'los tipos de IVA'),
    leer(tabla('company_account').select('id, code, name, plain_name').eq('company_id', companyId).like('code', '70%').order('code'), 'las cuentas de ventas'),
    // S01 · PR 3 (1103): la del trabajo es de las nóminas; un cliente no es un trabajador.
    leer(tabla('withholding_rate').select('id, code, name, rate, company_id').or(`company_id.is.null,company_id.eq.${companyId}`).neq('code', 'trabajo').order('rate', { ascending: false }), 'las retenciones'),
    leer(tabla('payment_method').select('id, name, code, company_id, account_id').or(`account_id.is.null,account_id.eq.${accountId}`).order('sort_order'), 'las formas de cobro'),
  ])
  const clientesIds = new Set(papeles.map((p) => String(p.party_id)))
  const fiscal = new Map(fiscales.map((f) => [String(f.party_id), f]))
  const correo = new Map<string, string>()
  for (const c of contactos) if (c.party_id && c.email_to && !correo.has(String(c.party_id))) correo.set(String(c.party_id), String(c.email_to))
  const hoy = new Date().toISOString().slice(0, 10)
  return {
    clientes: partes.filter((p) => clientesIds.has(String(p.id)) || fiscal.has(String(p.id))).map((p) => {
      const f = fiscal.get(String(p.id))
      return { id: String(p.id), nombre: s(f?.legal_name) ?? String(p.name), nif: s(p.tax_id), pais: s(f?.country_code), recargo: f?.equivalence_surcharge === true,
        retencionId: s(f?.withholding_rate_id), formaCobro: s(f?.payment_method), dias: f?.payment_terms_days == null ? null : n(f.payment_terms_days), correo: correo.get(String(p.id)) ?? null }
    }),
    tipos: tipos.filter((t) => !t.valid_to || String(t.valid_to) >= hoy).map((t) => ({ id: String(t.id), nombre: String(t.name), tipo: n(t.rate), recargo: t.surcharge_rate == null ? null : n(t.surcharge_rate), sinIva: t.treatment === 'exempt' })),
    // Las de ventas: la 700 a la 705 (descuentos, devoluciones y rappels, 706 a 709, no son líneas de una factura).
    cuentas: cuentas.filter((c) => /^70[0-5]/.test(String(c.code))).map((c) => ({ id: String(c.id), code: String(c.code), nombre: String(c.name) })),
    retenciones: retenciones.map((r) => ({ id: String(r.id), nombre: String(r.name), tipo: n(r.rate), codigo: r.code == null ? null : String(r.code) })),
    formas: formas.map((f) => ({ id: String(f.id), nombre: String(f.name), code: String(f.code) })),
  }
}

// ── Escribir (solo por las funciones de la base) ───────────────────────────────

export interface DatosBorrador {
  clienteId: string | null
  fecha: string
  vence: string | null
  serie: string
  formaCobroId: string | null
  localId: string | null
  notas: string | null
  correo: string | null
  retencionId: string | null
  recargo: boolean
  motivo?: string | null
  /** V03 E2 · El porqué de las líneas sin IVA; undefined no lo toca, null lo quita. */
  porque?: PorqueSinIva | null
}

export async function guardarBorrador(companyId: string, id: string | null, d: DatosBorrador, lineas: readonly { concepto: string; cantidad: number; precio: number; descuento: number; tipoId: string; cuentaId: string }[], quien: string | null) {
  return rpc<{ id: string; nuevo: boolean; total: number; lineas: number }>('conta_venta_guardar', {
    p_company: companyId, p_id: id,
    p_datos: { cliente_id: d.clienteId, fecha: d.fecha, vence: d.vence, serie: d.serie, forma_cobro_id: d.formaCobroId, local_id: d.localId, notas: d.notas,
      correo: d.correo, retencion_id: d.retencionId, recargo: d.recargo, motivo: d.motivo ?? null,
      ...(d.porque === undefined ? {} : { tipo_venta: aTipoVenta(d.porque) }) },
    p_lineas: lineas.map((l) => ({ concepto: l.concepto, cantidad: l.cantidad, precio: l.precio, descuento: l.descuento, tipo_id: l.tipoId, cuenta_id: l.cuentaId })),
    p_quien_nombre: quien,
  })
}

export const borrarBorrador = (id: string) => rpc<{ id: string; borrado: boolean; total: number }>('conta_venta_borrar', { p_id: id })

export const emitirFactura = (id: string, quien: string | null) =>
  rpc<{ id: string; numero: string; total: number; asiento: string | null; numero_asiento: number | null }>('conta_venta_emitir', { p_id: id, p_quien_nombre: quien })

export const corregirFactura = (id: string, tipo: 'importes' | 'anular' | 'datos', motivo: string, quien: string | null) =>
  rpc<{ id: string; ya_estaba: boolean; total: number }>('conta_venta_corregir', { p_id: id, p_tipo: tipo, p_motivo: motivo, p_quien_nombre: quien })

/** V01 · Entrega 2: en efectivo, la base hace y valida su asiento (570 / 430) y devuelve su número. */
export const cobrarFactura = async (id: string, fecha: string, importe: number, forma: string | null, nota: string | null, quien: string | null) => {
  const r = await rpc<{ id: string; cobrado: number; queda: number; asiento?: string | null; numero_asiento?: number | null }>('conta_venta_cobrar', { p_id: id, p_fecha: fecha, p_importe: importe, p_forma: forma, p_nota: nota, p_quien_nombre: quien })
  return { ...r, numeroAsiento: r.numero_asiento == null ? null : Number(r.numero_asiento) }
}

// ── El PDF, el correo y Diez ──────────────────────────────────────────────────

const BUCKET = 'conta-documentos'

async function hex(bytes: Uint8Array): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', bytes as BufferSource)
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export const direccion = (x: { calle?: string | null; cp?: string | null; ciudad?: string | null; provincia?: string | null }): string | null =>
  [x.calle, [x.cp, x.ciudad].filter(Boolean).join(' '), x.provincia].filter(Boolean).join(', ') || null

/** La empresa, como sale arriba a la izquierda del PDF. */
export async function empresaDelPdf(accountId: string, companyId: string): Promise<DatosFacturaPdf['empresa']> {
  const [emp] = await leer(tabla('company').select('legal_name, trade_name, tax_id, fiscal_street_type, fiscal_street, fiscal_number, fiscal_extra, fiscal_postal_code, fiscal_city, fiscal_province')
    .eq('account_id', accountId).eq('id', companyId), 'los datos de la empresa')
  if (!emp) throw new Error('No he podido leer los datos de la empresa.')
  const calle = [s(emp.fiscal_street_type), s(emp.fiscal_street), s(emp.fiscal_number), s(emp.fiscal_extra)].filter(Boolean).join(' ')
  return {
    nombre: String(s(emp.trade_name) ?? s(emp.legal_name) ?? ''), nif: String(emp.tax_id ?? ''),
    direccion: [calle, [s(emp.fiscal_postal_code), s(emp.fiscal_city)].filter(Boolean).join(' '), s(emp.fiscal_province)].filter(Boolean).join(', ') || null,
  }
}

/** Lo que cambia en una rectificativa de importes: por línea (su concepto), lo que debe ser menos lo que era; las que no cambian, fuera. */
export function diferenciasDeLineas(nuevas: readonly LineaGuardada[], viejas: readonly LineaGuardada[]): { concepto: string; importe: number; tipo: number }[] {
  const por = new Map<string, { importe: number; tipo: number }>()
  const sumar = (l: LineaGuardada, signo: 1 | -1) => { const a = por.get(l.concepto) ?? { importe: 0, tipo: l.tipo }; por.set(l.concepto, { importe: Math.round((a.importe + signo * l.importe) * 100) / 100, tipo: a.tipo }) }
  nuevas.forEach((l) => sumar(l, 1)); viejas.forEach((l) => sumar(l, -1))
  return [...por.entries()].filter(([, v]) => v.importe !== 0).map(([concepto, v]) => ({ concepto, importe: v.importe, tipo: v.tipo }))
}

/** Lo que pinta el PDF, de la factura guardada (las cifras, las de la base). */
export function datosDelPdf(empresa: DatosFacturaPdf['empresa'], f: FacturaGuardada, original: FacturaGuardada | null, formaCobro: string | null): DatosFacturaPdf {
  // Por tipo: el IVA GUARDADO de cada línea (V01b: el del libro de su asiento,
  // el que está en Diez y en los libros ya declarados); sin él, el calculado
  // como la base. Una rectificativa pinta lo que debía ser, pero sus cifras son
  // la diferencia con la que corrige (y de la corregida, lo guardado).
  // REQ2 · Con recargo de equivalencia, el de cada tipo (como la base, redondeado por tipo): el PDF comprueba que suma el recargo.
  const deLineas = (ls: readonly LineaGuardada[]) => {
    const g = cifrasGuardadas(ls)
    if (!f.recargo) return g
    const r = cifrasDe(ls, true, 0)
    return { ...g, recargo: r.recargo, porTipo: g.porTipo.map((x) => ({ ...x, recargo: r.porTipo.filter((y) => y.tipo === x.tipo).reduce((t, y) => Math.round((t + y.recargo) * 100) / 100, 0) })) }
  }
  let porTipo = deLineas(f.lineas).porTipo
  if (f.rectificativa) {
    const vieja = deLineas(original?.lineas ?? [])
    const nueva = f.corrige?.tipo === 'anular' ? deLineas([]) : f.corrige?.tipo === 'datos' ? vieja : deLineas(f.lineas)
    porTipo = diferenciaDe(nueva, vieja).porTipo
  }
  const retPct = f.base === 0 ? 0 : Math.round(f.retencion / f.base * 10000) / 100
  return {
    empresa,
    numero: f.numero ?? '',
    fecha: f.fecha,
    fechaOperacion: f.fechaOperacion,
    vence: f.vence,
    formaCobro,
    // V01 · Entrega 2: la resumen de un cierre (y su rectificativa) es a consumidor final, sin NIF.
    cliente: { nombre: f.cliente.nombre ?? '', nif: f.cliente.nif ?? (f.origen === 'cierre_dia' ? 'consumidor final' : ''), direccion: direccion(f.cliente) },
    lineas: f.lineas.map((l) => ({ concepto: l.concepto, cantidad: l.cantidad, precio: l.precio, descuento: l.descuento, tipo: l.tipo, importe: l.importe })),
    porTipo,
    base: f.base, iva: f.iva, recargo: f.recargoImporte,
    retencion: f.retencion ? { pct: retPct, importe: f.retencion } : null,
    total: f.total,
    notas: f.notas,
    rectifica: f.rectificativa && f.corrige ? { numero: f.corrige.numero ?? '', motivo: f.corrige.motivo ?? '', que: f.corrige.tipo === 'anular' ? 'la anula entera' : f.corrige.tipo === 'datos' ? 'corrige los datos del cliente' : 'corrige los importes',
      ...(f.corrige.tipo === 'importes' && original ? { diferencias: diferenciasDeLineas(f.lineas, original.lineas) } : {}) } : null,
    // V03 E2: con alguna línea sin IVA, por qué (la de la rectificativa, heredada al emitir).
    sinIva: f.porque && f.lineas.some((l) => l.tipo === 0) ? MENCION_SIN_IVA[f.porque] : null,
  }
}

/**
 * V03 · El QR de Verifactu de una emitida: el de su registro (la URL la da la
 * base, verifactu_url_qr), o nada si no tiene (apagado, traída de Diez,
 * anterior a pasar a real). Si no se puede leer, no hay PDF: uno sin el QR que
 * le toca sería una factura mal hecha.
 */
export async function verifactuDelPdf(accountId: string, invoiceId: string): Promise<DatosFacturaPdf['verifactu']> {
  const [r] = await leer(tabla('verifactu_factura_estado').select('url_qr, entorno, estado').eq('account_id', accountId).eq('invoice_id', invoiceId), 'su estado con Hacienda')
  const url = s(r?.url_qr)
  return url ? { modulos: modulosQr(url), prueba: r?.entorno === 'pruebas' } : null
}

/**
 * G05 · T4 · El modelo de factura «Sumied» (la maqueta aprobada, Factura.dc.html;
 * Julio nº 38): lo usan las facturas que salen de un recibo de la gestoría. Sus
 * datos: la factura guardada (cifras y cliente), su recibo (las líneas con sus
 * trabajadores, el mes y el día del cobro), lo que incluye cada servicio (su
 * nivel o su paquete), el código del cliente, el emisor y si la cuenta es de
 * demostración. Null si la factura no sale de un recibo (sigue el PDF de la V01).
 */
export async function datosSumied(accountId: string, f: FacturaGuardada): Promise<DatosFacturaSumied | null> {
  const [r] = await leer(tabla('conta_recibo').select('company_id, party_id, mes, factura, confirmado_el, mandato_gc_id, numero, cargo_el, lineas').eq('account_id', accountId).eq('invoice_id', f.id), 'su recibo')
  if (!r) return null
  const companyId = String(r.company_id)
  const lineasRecibo = Array.isArray((r.factura as Fila | null)?.lineas) ? ((r.factura as Fila).lineas as Fila[]) : []
  const asignaciones = lineasRecibo.map((l) => s(l.asignacionId)).filter((x): x is string => !!x)
  const [emp] = await leer(tabla('company').select('legal_name, trade_name, tax_id, fiscal_street_type, fiscal_street, fiscal_number, fiscal_extra, fiscal_postal_code, fiscal_city, fiscal_province, email, phone, logo_path')
    .eq('account_id', accountId).eq('id', companyId), 'los datos de la empresa')
  if (!emp) throw new Error('No he podido leer los datos de la empresa.')
  const [cc] = await leer(tabla('conta_cobro_cliente').select('codigo_cliente').eq('company_id', companyId).eq('party_id', String(r.party_id)), 'el código del cliente')
  const asig = asignaciones.length ? await leer(tabla('conta_consulta_asignacion').select('id, servicio_id, nivel_id, paquete_id').eq('cuenta_id', accountId).in('id', asignaciones), 'lo que incluye cada servicio') : []
  const ids = (k: string) => asig.map((a) => s(a[k])).filter((x): x is string => !!x)
  const niveles = ids('nivel_id').length ? await leer(tabla('conta_servicio_nivel').select('id, incluye').eq('account_id', accountId).in('id', ids('nivel_id')), 'los niveles') : []
  const paquetes = ids('paquete_id').length ? await leer(tabla('conta_paquete').select('id, descripcion').eq('account_id', accountId).in('id', ids('paquete_id')), 'los paquetes') : []
  const servicios = ids('servicio_id').length ? await leer(tabla('conta_servicio').select('id, clave, incluye').eq('account_id', accountId).in('id', ids('servicio_id')), 'los servicios') : []
  const mandato = s(r.mandato_gc_id)
  const [cuenta] = mandato ? await leer(tabla('conta_gc_mandato').select('cuenta_final, cuenta_pais').eq('company_id', companyId).eq('gc_id', mandato), 'la cuenta del mandato') : []
  const logo = s(emp.logo_path) ? await logoParaPdf(String(emp.logo_path)) : null
  const sale = await rpc<boolean>('cuenta_puede_salir', { p_account_id: accountId })
  const verifactu = await verifactuDelPdf(accountId, f.id)
  // G05 · T4 · Lo arma la pieza común: el mismo PDF que hace el servidor al emitir (cobro/facturaRecibo.ts).
  const idsLinea = idsDeLinea([...lineasRecibo, ...((Array.isArray(r.lineas) ? r.lineas : []) as Fila[])])
  const sueltos = idsLinea.length ? (await leer(tabla('conta_linea').select('id').eq('company_id', companyId).eq('tipo', 'suelto').in('id', idsLinea), 'los cargos sueltos')).map((x) => String(x.id)) : []
  return montarDatosSumied({
    sueltos,
    factura: { numero: f.numero, fecha: f.fecha, base: f.base, iva: f.iva, retencion: f.retencion, total: f.total,
      cliente: { nombre: f.cliente.nombre, nif: f.cliente.nif, calle: f.cliente.calle, cp: f.cliente.cp, ciudad: f.cliente.ciudad, provincia: f.cliente.provincia },
      lineas: f.lineas.map((l) => ({ tipo: l.tipo, importe: l.importe, cuota: l.cuota })) },
    recibo: { mes: String(r.mes), factura: (r.factura as Fila | null) ?? null, confirmado_el: s(r.confirmado_el), numero: s(r.numero), cargo_el: s(r.cargo_el), lineas: r.lineas },
    empresa: emp, codigoCliente: cc?.codigo_cliente == null ? null : Number(cc.codigo_cliente),
    asignaciones: asig, niveles, servicios, paquetes,
    cuenta: cuenta ? { pais: s(cuenta.cuenta_pais), final: s(cuenta.cuenta_final) } : null,
    logo, demo: sale === false, verifactu: verifactu ?? null,
  })
}
/** El logo de Ajustes, para el PDF: PNG o JPEG tal cual; WebP (jsPDF no lo lee), pasado a PNG. Si no se puede, null (salen las iniciales). */
export async function logoParaPdf(ruta: string): Promise<{ base64: string; formato: 'PNG' | 'JPEG' } | null> {
  if (!supabase) return null
  const { data, error } = await supabase.storage.from('company-logos').download(ruta)
  if (error || !data) return null
  return logoDeBlob(data)
}

/** E6i · Una imagen ya bajada (de company-logos o de la URL pública de account-logos), para el PDF: PNG o JPEG tal cual; lo demás, a PNG. */
export async function logoDeBlob(data: Blob): Promise<{ base64: string; formato: 'PNG' | 'JPEG' } | null> {
  const aBase64 = (b: Blob) => new Promise<string>((ok, mal) => { const r = new FileReader(); r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, '')); r.onerror = () => mal(r.error); r.readAsDataURL(b) })
  try {
    if (data.type === 'image/png') return { base64: await aBase64(data), formato: 'PNG' }
    if (data.type === 'image/jpeg') return { base64: await aBase64(data), formato: 'JPEG' }
    const img = await createImageBitmap(data)
    const lienzo = document.createElement('canvas'); lienzo.width = img.width; lienzo.height = img.height
    lienzo.getContext('2d')!.drawImage(img, 0, 0)
    return { base64: lienzo.toDataURL('image/png').replace(/^data:[^,]*,/, ''), formato: 'PNG' }
  } catch { return null }
}


/**
 * Los bytes del PDF de una factura, con su modelo: la de un recibo, el «Sumied» (G05 · T4); las demás, el de la V01. Lo usan
 * guardarPdf y la vista previa de «Modificar» (E8), para que la vista sea EL PDF que se guardará.
 */
export async function pdfDeLaFactura(accountId: string, f: FacturaGuardada, datos: DatosFacturaPdf): Promise<Uint8Array> {
  const recibo = await pdfDeUnRecibo(accountId, f)
  if (recibo) return recibo
  const conQr = { ...datos, verifactu: await verifactuDelPdf(accountId, f.id) }
  // FQM1 · Una empresa que factura su mes con «Facturar el mes»: TODAS sus facturas con ese modelo, salgan de donde salgan.
  const qbo = await datosQboDeLaFactura(accountId, f, conQr)
  return qbo ? facturaQboPdf(jsPDF, qbo) : facturaVentaPdf(jsPDF, conQr)
}

/**
 * FQM2 · El PDF de una factura que sale de un recibo (null si no lo es): con el modelo de «Facturar el mes» si su empresa lo usa
 * (como el servidor, cobro/facturaRecibo.ts); si no, el «Sumied» (G05 · T4). Lo usan pdfDeLaFactura y la ficha sin PDF guardado.
 */
export async function pdfDeUnRecibo(accountId: string, f: FacturaGuardada): Promise<Uint8Array | null> {
  const sumied = await datosSumied(accountId, f)
  if (!sumied) return null
  const modelo = f.companyId ? await modeloQboDeLaEmpresa(accountId, f.companyId) : null
  if (!modelo) return facturaSumiedPdf(jsPDF, sumied)
  const [r] = await leer(tabla('conta_recibo').select('mes').eq('account_id', accountId).eq('invoice_id', f.id), 'su recibo')
  return facturaQboPdf(jsPDF, datosQboDeRecibo(sumied, modelo.emisor, String(r?.mes ?? '')))
}

/**
 * FQM1 (Julio, 21/12) · El modelo de factura de una empresa: el de «Facturar el mes» (facturaQboPdf, con su logo) si la empresa
 * ha emitido de verdad alguna vez con él (conta_factura_sumied_emitida, sin las de prueba), y entonces para todas sus facturas; si no, null (la V01). Va por
 * empresa y sale de sus datos: nada a medida de un despacho. Con él, el emisor (con su logo) para pintarlo.
 */
const modelos = new Map<string, { hasta: number; p: Promise<{ emisor: DatosFacturaQbo['emisor'] } | null> }>()
export function modeloQboDeLaEmpresa(accountId: string, companyId: string): Promise<{ emisor: DatosFacturaQbo['emisor'] } | null> {
  // Un minuto en memoria: «PDF que faltan» hace cientos seguidas sin volver a bajar el logo en cada una.
  const k = `${accountId}:${companyId}`
  const ya = modelos.get(k)
  if (ya && ya.hasta > Date.now()) return ya.p
  const p = leerModeloQbo(accountId, companyId)
  modelos.set(k, { hasta: Date.now() + 60_000, p })
  p.catch(() => modelos.delete(k))
  return p
}
async function leerModeloQbo(accountId: string, companyId: string): Promise<{ emisor: DatosFacturaQbo['emisor'] } | null> {
  const usa = await leer(tabla('conta_factura_sumied_emitida').select('invoice_id').eq('account_id', accountId).eq('company_id', companyId).eq('prueba', false).limit(1), 'el modelo de factura de la empresa')
  if (!usa.length) return null
  const [emp] = await leer(tabla('company').select('legal_name, trade_name, tax_id, fiscal_street_type, fiscal_street, fiscal_number, fiscal_extra, fiscal_postal_code, fiscal_city, email, phone, logo_path')
    .eq('account_id', accountId).eq('id', companyId), 'los datos de la empresa')
  if (!emp) throw new Error('No he podido leer los datos de la empresa.')
  const logo = s(emp.logo_path) ? await logoParaPdf(String(emp.logo_path)) : null
  return { emisor: emisorQbo(emp, logo) }
}

/** FQM1 · El código del cliente en la empresa (conta_cobro_cliente), o null. */
export async function codigoDelCliente(companyId: string, partyId: string | null): Promise<number | null> {
  if (!partyId) return null
  const [cc] = await leer(tabla('conta_cobro_cliente').select('codigo_cliente').eq('company_id', companyId).eq('party_id', partyId), 'el código del cliente')
  return cc?.codigo_cliente == null ? null : Number(cc.codigo_cliente)
}

/**
 * FQM1 · Los datos del modelo de «Facturar el mes» de una factura guardada, o null si su empresa no lo usa. Una de «Facturar el
 * mes» (TXT1), con lo guardado al emitirla (pdf_datos), si es la factura tal como está (guardadoEsLaFactura); si no (se modificó después,
 * o es la vista previa de lo que se cambia) o es una
 * hecha a mano, de la factura misma (sus líneas y cifras, las de la base), con el código, la forma de pago y el cobro.
 */
export async function datosQboDeLaFactura(accountId: string, f: FacturaGuardada, datos: DatosFacturaPdf): Promise<DatosFacturaQbo | null> {
  const companyId = f.companyId
  if (!companyId) return null
  const modelo = await modeloQboDeLaEmpresa(accountId, companyId)
  if (!modelo) return null
  const [fila] = await leer(tabla('conta_factura_sumied_emitida').select('mes').eq('account_id', accountId).eq('invoice_id', f.id).limit(1), 'si es de Facturar el mes')
  const guardada = fila?.mes ? ((await rpc<Fila[]>('conta_qbo_pdf_de_emitidas', { p_company: companyId, p_mes: String(fila.mes) })) ?? []).map(emitidaDeLaBase).find((x) => x.invoiceId === f.id) ?? null : null
  // El QR de VERI*FACTU: el modelo aún no lo pinta; por los dos caminos, lanza (nunca un PDF sin el QR que le toca).
  if (datos.verifactu) throw new Error(`La ${datos.numero} lleva el QR de VERI*FACTU y el modelo de factura de la empresa aún no lo pinta: su PDF no se hace.`)
  if (guardada?.datos?.filas.length && !datos.rectifica) {
    const d = datosDeEmitida(guardada, modelo.emisor)
    if (!comprobarFacturaQbo(d).length && guardadoEsLaFactura(d, datos)) return d
  }
  const codigo = guardada ? guardada.cliente : await codigoDelCliente(companyId, f.clienteId)
  const q = datosQboDeVenta(datos, { emisor: modelo.emisor, codigo, direccion: direccionQbo(f.cliente), pagado: guardada?.datos?.pagado ?? pagadoDeCobros(f.cobros, f.total) })
  return guardada?.datos?.pago && !datos.formaCobro ? { ...q, pago: guardada.datos.pago } : q
}

/**
 * E8d · El PDF de una emitida, con todo lo que pide: su empresa, su forma de cobro y, si es rectificativa, la factura que
 * corrige (sin ella, sus cifras —la diferencia— no cuadran con sus líneas). Lanza si no se puede.
 */
export async function pdfDeLaEmitida(accountId: string, companyId: string, id: string): Promise<void> {
  const f = await leerFactura(accountId, id)
  if (!f) throw new Error('no encuentro la factura')
  const orig = f.corrige ? await leerFactura(accountId, f.corrige.id) : null
  const emp = await empresaDelPdf(accountId, companyId)
  const [fp] = f.formaCobroId ? await leer(tabla('payment_method').select('name').eq('id', f.formaCobroId), 'su forma de cobro') : []
  const datos = datosDelPdf(emp, f, orig, fp ? s(fp.name) : null)
  await guardarPdf(accountId, f, datos.cliente.nif ? datos : { ...datos, cliente: { ...datos.cliente, nif: 'consumidor final' } })
}

/** El PDF de una emitida: se hace aquí, se sube y se guarda en la factura. Si ya lo tiene, no se rehace. */
export async function guardarPdf(accountId: string, f: FacturaGuardada, datos: DatosFacturaPdf): Promise<{ ruta: string; yaEstaba: boolean }> {
  if (f.pdf) return { ruta: f.pdf.ruta, yaEstaba: true }
  if (!supabase) throw new Error('No hay conexión con la base de datos.')
  const pdf = await pdfDeLaFactura(accountId, f, datos)
  const sha = await hex(pdf)
  const ruta = `${accountId}/ventas/${f.id}/${sha.slice(0, 16)}.pdf`
  const sub = await supabase.storage.from(BUCKET).upload(ruta, new Blob([pdf as BlobPart], { type: 'application/pdf' }), { contentType: 'application/pdf', upsert: false })
  if (sub.error && !/exists|duplicate/i.test(sub.error.message)) throw new Error(`No se ha podido subir su PDF (${sub.error.message}).`)
  const g = await rpc<{ ruta: string; ya_estaba: boolean }>('conta_venta_pdf_guardar', { p_id: f.id, p_ruta: ruta, p_sha256: sha, p_bytes: pdf.length })
  return { ruta: g.ruta, yaEstaba: g.ya_estaba }
}

/** El correo al cliente con el PDF (conta-venta-correo). Nunca lanza: dice qué ha pasado. */
export async function enviarPorCorreo(id: string, para: string, quien: string | null, mensaje: string | null = null): Promise<{ enviado: boolean; texto: string }> {
  if (!supabase) return { enviado: false, texto: 'No se ha mandado: no hay conexión con la base de datos.' }
  const { data, error } = await supabase.functions.invoke('conta-venta-correo', { body: { factura: id, para, quien, ...(mensaje ? { mensaje } : {}) } })
  if (!error && data && typeof data === 'object' && 'texto' in data) return data as { enviado: boolean; texto: string }
  const ctx = (error as { context?: Response } | null)?.context
  if (ctx && typeof ctx.json === 'function') {
    const b = await ctx.clone().json().catch(() => null) as Fila | null
    if (b?.texto) return { enviado: false, texto: String(b.texto) }
    if (b?.error) return { enviado: false, texto: `No se ha mandado: ${String(b.error)}` }
    if (ctx.status === 404) return { enviado: false, texto: 'No se ha mandado: el envío por correo aún no está publicado en este entorno.' }
  }
  return { enviado: false, texto: `No se ha mandado: ${error?.message ?? 'el envío por correo no ha contestado'}.` }
}

/**
 * V01 · Entrega 2 · La factura de un asiento: la suya (emitida, o la resumen
 * de un cierre) o la del cobro en efectivo que lo hizo. El Libro lo usa para
 * no ofrecer «Anular» en el asiento de una factura: lleva a ella y a su
 * «Corregir». Nombres dentro de cadenas (regla 40): customer_invoice.entry_id
 * (0835) y customer_invoice_payment.entry_id (1440).
 */
export async function facturaDelAsiento(accountId: string, entryId: string): Promise<{ id: string; numero: string | null; cobro: boolean } | null> {
  const [f] = await leer(tabla('customer_invoice').select('id, number_text').eq('account_id', accountId).eq('entry_id', entryId).neq('status', 'borrador').limit(1), 'la factura del asiento')
  if (f) return { id: String(f.id), numero: s(f.number_text), cobro: false }
  const [p] = await leer(tabla('customer_invoice_payment').select('invoice_id').eq('account_id', accountId).eq('entry_id', entryId).limit(1), 'el cobro del asiento')
  if (!p) return null
  const [g] = await leer(tabla('customer_invoice').select('id, number_text').eq('account_id', accountId).eq('id', String(p.invoice_id)).limit(1), 'la factura del cobro')
  return g ? { id: String(g.id), numero: s(g.number_text), cobro: true } : null
}
