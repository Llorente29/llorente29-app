// src/modules/conta/services/libroIngresosService.ts
//
// X39 · La salida a ERP10 de una empresa con el libro de ingresos (autónomo), contra la base:
//   · cómo lleva ERP10 la contabilidad de la empresa (conta_erp10_libro_ingresos: modo, actividad, grupos,
//     cambiado_en, cambiado_por_nombre; migración 20261202T1840) y cambiarlo (conta_erp10_salida_modo_poner);
//   · las facturas de venta del mes (customer_invoice: id, entry_id, status, doc_type, corrects_id, fiscal_year,
//     series_code, number, number_text, issue_date, customer, base, tax, surcharge_amount, withholding_amount,
//     suplidos, total, pdf_path) con sus líneas (customer_invoice_line: invoice_id, position, concept, amount, tax_pct,
//     tax_amount, withholding_rate_id) y el % de su retención (withholding_rate: id, rate). Nombres comprobados contra
//     producción (information_schema, 02/12).
//   · SAL1 (16/12) · lo que ya salió: conta_erp10_libro_salida (id, mes, via, fichero, facturas, total, creado_por_nombre,
//     creado_en, retirada_en, retirada_por_nombre, retirada_motivo) y conta_erp10_libro_salida_factura (salida_id,
//     invoice_id, numero, huella, estado), de la migración 20261216T0700; lo que ERP10 ya tiene: conta_estimacion_erp10
//     (documento_id, tipo «emitida»; la escribe la traída de ERP10). Apuntar y deshacer: conta_erp10_libro_apuntar y
//     conta_erp10_libro_retirar.

import { supabase } from '@/lib/supabase'
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import { leerTodas } from '@/modules/conta/lib/leerTodas'
import { aModoSalida, PLAN_GENERAL, type FacturaLibro, type ModoErp10, type ModoSalida, type SalidaFacturaLibro, type SalidaLibro } from '@/modules/conta/erp10/libroIngresos'

const noExiste = (e: { code?: string; message: string }) => e.code === '42P01' || e.code === '42703' || /does not exist|could not find/i.test(e.message)

/** Cómo lleva ERP10 la contabilidad de la empresa. Sin fila (o en una base sin la 1840), el plan general. */
export async function leerModoSalida(accountId: string, companyId: string): Promise<ModoSalida> {
  const { data, error } = await tabla('conta_erp10_libro_ingresos').select('modo, actividad, grupos, cambiado_en, cambiado_por_nombre')
    .eq('account_id', accountId).eq('company_id', companyId).maybeSingle()
  if (error) {
    if (noExiste(error as { code?: string; message: string })) return PLAN_GENERAL
    throw new Error(mensaje('No se ha podido leer cómo lleva ERP10 la contabilidad', error))
  }
  return aModoSalida(data as Record<string, unknown> | null)
}

/** Lo cambia (un administrador). Devuelve la frase de lo que ha quedado (regla 8). */
export async function ponerModoSalida(companyId: string, o: { modo: ModoErp10; actividad: string | null; grupos: Record<string, string>; quien: string | null }): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_erp10_salida_modo_poner', {
    p_company: companyId, p_modo: o.modo, p_actividad: o.actividad, p_grupos: o.grupos, p_quien_nombre: o.quien,
  })
  return String(r.texto)
}

/** Las series de facturas de venta de la empresa (invoice_series.code), en orden. */
export async function leerSeriesDeFacturas(accountId: string, companyId: string): Promise<string[]> {
  let filas: Record<string, unknown>[]
  try {
    filas = await leerTodas((a, b) => tabla('invoice_series').select('id, code').eq('account_id', accountId).eq('company_id', companyId).order('id').range(a, b), 'las series')
  } catch {
    return []
  }
  return [...new Set(filas.map((x) => String(x.code ?? '').trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'es', { numeric: true }))
}

const num = (v: unknown) => (v === null || v === undefined || v === '' ? 0 : Number(v))
const txt = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)

/** Las facturas de venta emitidas del mes (no los borradores), con sus líneas, como las lee el libro de ingresos. */
export async function leerFacturasLibro(accountId: string, companyId: string, mes: string): Promise<FacturaLibro[]> {
  const desde = `${mes.slice(0, 7)}-01`
  const [a, m] = desde.split('-').map(Number)
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate()
  return leerFacturasLibroEntre(accountId, companyId, desde, `${mes.slice(0, 7)}-${String(ultimo).padStart(2, '0')}`, 'del mes')
}

/** AUT1 · Las facturas de venta emitidas (no los borradores) entre dos días, los dos incluidos, con sus líneas. */
export async function leerFacturasLibroEntre(accountId: string, companyId: string, desde: string, hasta: string, de = 'del periodo'): Promise<FacturaLibro[]> {
  // Todas, por páginas (la API corta en 1.000 filas sin avisar), con un orden único al final (id).
  const facturas = await leerTodas((a, b) => tabla('customer_invoice')
    .select('id, entry_id, status, doc_type, corrects_id, fiscal_year, series_code, number, number_text, issue_date, customer, base, tax, surcharge_amount, withholding_amount, suplidos, total, pdf_path, import_run_id')
    .eq('account_id', accountId).eq('company_id', companyId).neq('status', 'borrador')
    .gte('issue_date', desde).lte('issue_date', hasta).order('issue_date').order('number').order('id').range(a, b), `las facturas ${de}`)
  if (!facturas.length) return []

  const ids = facturas.map((f) => String(f.id))
  const lineas: Record<string, unknown>[] = []
  for (let i = 0; i < ids.length; i += 100) {
    const trozo = ids.slice(i, i + 100)
    lineas.push(...await leerTodas((a, b) => tabla('customer_invoice_line')
      .select('invoice_id, position, concept, amount, tax_pct, tax_amount, surcharge_pct, withholding_rate_id')
      .eq('account_id', accountId).in('invoice_id', trozo).order('invoice_id').order('position').order('id').range(a, b), 'las líneas de las facturas'))
  }
  const tipos = [...new Set(lineas.map((l) => txt(l.withholding_rate_id)).filter((x): x is string => !!x))]
  const pct = new Map<string, number>()
  if (tipos.length) {
    const ws = await leerTodas((a, b) => tabla('withholding_rate').select('id, rate').in('id', tipos).order('id').range(a, b), 'el % de la retención')
    for (const w of ws) pct.set(String(w.id), num(w.rate))
  }
  // RECT1 · La factura que corrige cada rectificativa (su serie y su número): su grupo de ingresos es el de esa serie.
  const corregidas = [...new Set(facturas.map((f) => txt(f.corrects_id)).filter((x): x is string => !!x))]
  const corrige = new Map<string, { serie: string; numero: string | null }>()
  for (let i = 0; i < corregidas.length; i += 100) {
    const trozo = corregidas.slice(i, i + 100)
    for (const o of await leerTodas((a, b) => tabla('customer_invoice').select('id, series_code, number_text')
      .eq('account_id', accountId).in('id', trozo).order('id').range(a, b), 'las facturas que corrigen las rectificativas')) {
      corrige.set(String(o.id), { serie: String(o.series_code ?? '').trim(), numero: txt(o.number_text) })
    }
  }
  const porFactura = new Map<string, Record<string, unknown>[]>()
  for (const l of lineas) porFactura.set(String(l.invoice_id), [...(porFactura.get(String(l.invoice_id)) ?? []), l])

  return facturas.map((f) => {
    const c = (f.customer && typeof f.customer === 'object' ? f.customer : {}) as Record<string, unknown>
    return {
      id: String(f.id), entryId: txt(f.entry_id), estado: String(f.status ?? ''), tipo: String(f.doc_type ?? ''), rectifica: !!f.corrects_id,
      ejercicio: f.fiscal_year == null ? null : Number(f.fiscal_year), serie: String(f.series_code ?? '').trim(),
      numero: f.number == null ? null : Number(f.number), numeroTexto: txt(f.number_text), fecha: String(f.issue_date ?? ''),
      nif: txt(c.nif), nombre: txt(c.nombre),
      base: num(f.base), iva: num(f.tax), recargo: num(f.surcharge_amount), retencion: num(f.withholding_amount), suplidos: num(f.suplidos), total: num(f.total), pdf: txt(f.pdf_path),
      importada: !!f.import_run_id,
      corrige: f.corrects_id ? (corrige.get(String(f.corrects_id)) ?? null) : null,
      lineas: (porFactura.get(String(f.id)) ?? []).map((l) => {
        const w = txt(l.withholding_rate_id)
        return { concepto: String(l.concept ?? ''), base: num(l.amount), ivaPct: num(l.tax_pct), cuota: num(l.tax_amount), retencionPct: w ? (pct.get(w) ?? null) : null, recargoPct: num(l.surcharge_pct) || null }
      }),
    }
  })
}

// ── SAL1 · Lo que ya salió ───────────────────────────────────────────────────────────────────────────────────────

export type SalidasDelMes = { salidas: SalidaLibro[]; vivas: SalidaFacturaLibro[]; enErp10: Set<string> }

/** Las salidas del mes (las deshechas también, para el historial), las facturas vivas de entre `ids` y cuáles tiene ERP10. */
export async function leerSalidasLibro(accountId: string, companyId: string, mes: string, ids: readonly string[]): Promise<SalidasDelMes> {
  const filas = await leerTodas((a, b) => tabla('conta_erp10_libro_salida')
    .select('id, mes, via, fichero, facturas, total, creado_por_nombre, creado_en, retirada_en, retirada_por_nombre, retirada_motivo')
    .eq('account_id', accountId).eq('company_id', companyId).eq('mes', `${mes.slice(0, 7)}-01`).order('creado_en', { ascending: false }).order('id').range(a, b),
  'lo que ya salió a ERP10')
  const salidas: SalidaLibro[] = filas.map((s) => ({
    id: String(s.id), mes: String(s.mes), via: s.via === 'api' ? 'api' : 'excel', fichero: txt(s.fichero), facturas: num(s.facturas), total: num(s.total),
    creadoPor: txt(s.creado_por_nombre), creadoEn: String(s.creado_en), retiradaEn: txt(s.retirada_en), retiradaPor: txt(s.retirada_por_nombre), retiradaMotivo: txt(s.retirada_motivo),
  }))
  const vivas: SalidaFacturaLibro[] = []
  const enErp10 = new Set<string>()
  for (let i = 0; i < ids.length; i += 100) {
    const trozo = ids.slice(i, i + 100)
    const [v, k] = await Promise.all([
      leerTodas((a, b) => tabla('conta_erp10_libro_salida_factura').select('salida_id, invoice_id, numero, huella')
        .eq('account_id', accountId).eq('company_id', companyId).eq('estado', 'salida').in('invoice_id', trozo).order('id').range(a, b), 'qué facturas ya salieron a ERP10'),
      leerTodas((a, b) => tabla('conta_estimacion_erp10').select('documento_id')
        .eq('account_id', accountId).eq('company_id', companyId).eq('tipo', 'emitida').in('documento_id', trozo).order('id').range(a, b), 'qué facturas tiene ya ERP10'),
    ])
    for (const x of v) vivas.push({ salidaId: String(x.salida_id), invoiceId: String(x.invoice_id), numero: String(x.numero ?? ''), huella: String(x.huella ?? '') })
    for (const x of k) enErp10.add(String(x.documento_id))
  }
  return { salidas, vivas, enErp10 }
}

/** Apunta lo que sale (un administrador). Si algo ya salió o ERP10 ya lo tiene, no apunta nada y lo dice. */
export async function apuntarSalidaLibro(companyId: string, o: {
  mes: string; fichero: { nombre: string; huella: string }; facturas: { invoice_id: string; huella: string }[]; quien: string | null
}): Promise<{ salida: string; texto: string }> {
  const r = await rpc<{ salida: string; texto: string }>('conta_erp10_libro_apuntar', {
    p_company: companyId, p_mes: `${o.mes.slice(0, 7)}-01`, p_via: 'excel', p_fichero: o.fichero, p_facturas: o.facturas, p_quien_nombre: o.quien,
  })
  return { salida: String(r.salida), texto: String(r.texto) }
}

/** Deshace una salida que no se importó (un administrador), con su motivo. Devuelve la frase de lo que ha quedado. */
export async function retirarSalidaLibro(salidaId: string, motivo: string, quien: string | null): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_erp10_libro_retirar', { p_salida: salidaId, p_motivo: motivo, p_quien_nombre: quien })
  return String(r.texto)
}

// ── API1 · Mandar las emitidas por la API de ERP10 (conta-erp10-libro-api) ────────────────────────────────────────────

export type ResultadoApi = { numero: string; estado: 'escrita' | 'ya_estaba' | 'no_pudo' | 'no_cuadra'; numeroErp10?: number; pdf?: 'subido' | 'fallo' | 'ya_estaba'; motivo?: string }
export type EnvioApi = { resultados: ResultadoApi[]; quedan: number; primeraSola: boolean; sinApuntar: string | null; vueltas: number }

/**
 * Manda a ERP10 por la API las facturas del mes que faltan por salir (las pedidas, o todas). La función para a los 40 s o a
 * las 3 facturas y devuelve las que quedan: aquí se vuelve a pedir hasta que no quede ninguna, salvo que una falle o que sea la
 * primera vez (en una empresa que no es de pruebas sale una sola y se comprueba en ERP10 antes de seguir).
 */
export async function mandarEmitidasPorApi(companyId: string, o: { mes: string; ids?: string[]; quien: string | null; avance?: (hechas: number) => void }): Promise<EnvioApi> {
  const resultados: ResultadoApi[] = []
  let sinApuntar: string | null = null
  let quedan = 0
  let primeraSola = false
  let vueltas = 0
  for (; vueltas < 60; vueltas++) {
    const d = await invocarLibroApi({ company_id: companyId, mes: `${o.mes.slice(0, 7)}-01`, quien: o.quien, ...(o.ids ? { ids: o.ids } : {}) })
    const rs = (Array.isArray(d.resultados) ? d.resultados : []) as ResultadoApi[]
    resultados.push(...rs)
    if (typeof d.sinApuntar === 'string') sinApuntar = d.sinApuntar
    quedan = Number(d.quedan ?? 0)
    primeraSola = d.primeraSola === true
    o.avance?.(resultados.length)
    if (!rs.length || quedan <= 0 || primeraSola || sinApuntar || rs.some((r) => r.estado === 'no_pudo' || r.estado === 'no_cuadra')) { vueltas++; break }
  }
  return { resultados, quedan, primeraSola, sinApuntar, vueltas }
}

// ── SYN2b · Las recibidas del mes que están en los libros de Sumied y no en ERP10 ─────────────────────────────────────

export type RecibidaPorSalir = { id: string; numero: string; proveedor: string; fecha: string; total: number; tipo: 1 | 5 | 7 }
export type RecibidasDelMes = { porSalir: RecibidaPorSalir[]; noSalen: { id: string; numero: string; porque: string }[] }

/** Solo mira (no toca ERP10): las recibidas del mes que faltan por salir y las que no pueden ir, con su porqué. */
export async function leerRecibidasPorSalir(companyId: string, mes: string): Promise<RecibidasDelMes> {
  // `ids: []`: si la función aún es la de antes del SYN2b (no conoce `recibidas`), con ids vacíos no manda nada.
  const d = await invocarLibroApi({ company_id: companyId, mes: `${mes.slice(0, 7)}-01`, recibidas: true, contar: true, ids: [] })
  return { porSalir: (Array.isArray(d.porSalir) ? d.porSalir : []) as RecibidaPorSalir[], noSalen: (Array.isArray(d.noSalen) ? d.noSalen : []) as RecibidasDelMes['noSalen'] }
}

/** Manda las recibidas del mes que faltan, por vueltas (3 por llamada), como las emitidas: para a la primera que falla o la primera vez. */
export async function mandarRecibidasPorApi(companyId: string, o: { mes: string; ids: string[]; avance?: (hechas: number) => void }): Promise<EnvioApi> {
  // Siempre con los ids (de recibidas): una función de antes del SYN2b los buscaría entre las emitidas y no encontraría ninguna.
  if (!o.ids.length) return { resultados: [], quedan: 0, primeraSola: false, sinApuntar: null, vueltas: 0 }
  const resultados: ResultadoApi[] = []
  let quedan = 0
  let primeraSola = false
  let vueltas = 0
  for (; vueltas < 60; vueltas++) {
    const d = await invocarLibroApi({ company_id: companyId, mes: `${o.mes.slice(0, 7)}-01`, recibidas: true, ids: o.ids })
    const rs = (Array.isArray(d.resultados) ? d.resultados : []) as ResultadoApi[]
    resultados.push(...rs)
    quedan = Number(d.quedan ?? 0)
    primeraSola = d.primeraSola === true
    o.avance?.(resultados.length)
    if (!rs.length || quedan <= 0 || primeraSola || rs.some((r) => r.estado === 'no_pudo' || r.estado === 'no_cuadra')) { vueltas++; break }
  }
  return { resultados, quedan, primeraSola, sinApuntar: null, vueltas }
}

// ── API3 · Otros ingresos y gastos y bienes de inversión por la API (la misma función, con `otros` o `bienes`) ──────────────────

export type SalidaQue = 'otros' | 'bienes'
export type OtroPorSalir = { id: string; numero: string; concepto: string; fecha: string; total: number; tipo: 'ingreso' | 'gasto' | 'bien' }
export type OtrosDelMes = { porSalir: OtroPorSalir[]; noSalen: { id: string; numero: string; porque: string }[]; yaEstan?: number }

/** Solo mira (los bienes miran también ERP10, sin escribir): lo que falta por salir y lo que no puede ir, con su porqué. */
export async function leerOtrosPorSalir(que: SalidaQue, companyId: string, mes: string): Promise<OtrosDelMes> {
  const d = await invocarLibroApi({ company_id: companyId, mes: `${mes.slice(0, 7)}-01`, [que]: true, contar: true, ids: [] })
  return { porSalir: (Array.isArray(d.porSalir) ? d.porSalir : []) as OtroPorSalir[], noSalen: (Array.isArray(d.noSalen) ? d.noSalen : []) as OtrosDelMes['noSalen'], yaEstan: typeof d.yaEstan === 'number' ? d.yaEstan : undefined }
}

/** Manda lo que falta, por vueltas: para a la primera que falla o la primera vez en una empresa. */
export async function mandarOtrosPorApi(que: SalidaQue, companyId: string, o: { mes: string; ids: string[]; avance?: (hechas: number) => void }): Promise<EnvioApi> {
  if (!o.ids.length) return { resultados: [], quedan: 0, primeraSola: false, sinApuntar: null, vueltas: 0 }
  const resultados: ResultadoApi[] = []
  let quedan = 0
  let primeraSola = false
  let vueltas = 0
  for (; vueltas < 60; vueltas++) {
    const d = await invocarLibroApi({ company_id: companyId, mes: `${o.mes.slice(0, 7)}-01`, [que]: true, ids: o.ids })
    const rs = (Array.isArray(d.resultados) ? d.resultados : []) as ResultadoApi[]
    resultados.push(...rs)
    quedan = Number(d.quedan ?? 0)
    primeraSola = d.primeraSola === true
    o.avance?.(resultados.length)
    if (!rs.length || quedan <= 0 || primeraSola || rs.some((r) => r.estado === 'no_pudo' || r.estado === 'no_cuadra')) { vueltas++; break }
  }
  return { resultados, quedan, primeraSola, sinApuntar: null, vueltas }
}

// ── SYN5 · El interruptor de la salida sola, por empresa ─────────────────────────────────────────────────────────────────

export type InterruptorSincro = { encendida: boolean; codigo: string | null; libroSola: boolean; paradas: number; enCola: number; vinculados: number; sinNumero: number
  /** ESP7 · Si las recibidas guardadas en los libros suben solas, y las que se han quedado sin entrar bien, con su porqué. Nulo: la base aún no lo tiene. */
  recibidasSolas: boolean | null; gastosParados: { numero: string; porque: string }[]
  /** ESP7 · ERP10 ha guardado mal una: no sale ninguna más hasta que un administrador diga que la ha mirado. */
  gastosFrenados: boolean }

/** Cómo está la salida a ERP10 de la empresa y lo que ha hecho la salida sola (cola y vínculos). */
export async function leerInterruptorSincro(accountId: string, companyId: string): Promise<InterruptorSincro> {
  const [z, cola, vin, rs, par] = await Promise.all([
    tabla('conta_erp10_salida_empresa').select('encendida, codigo_erp10, libro_sola').eq('account_id', accountId).eq('company_id', companyId).maybeSingle(),
    leerTodas<{ estado: string }>((a, b) => tabla('conta_erp10_libro_cola').select('estado').eq('account_id', accountId).eq('company_id', companyId).order('invoice_id').range(a, b), 'la cola de la salida sola'),
    leerTodas<{ estado: string }>((a, b) => tabla('conta_erp10_vinculo').select('estado').eq('account_id', accountId).eq('company_id', companyId).eq('modo', 'estimacion').order('id').range(a, b), 'los vínculos con ERP10'),
    tabla('conta_erp10_salida_empresa').select('recibidas_solas').eq('account_id', accountId).eq('company_id', companyId).maybeSingle(),
    tabla('conta_erp10_recibida_cola').select('invoice_id, ultimo_error, factura:invoice_id(invoice_number)').eq('account_id', accountId).eq('company_id', companyId).eq('estado', 'parada').order('cambiado_en', { ascending: false }).limit(50),
  ])
  for (const x of [rs, par]) if (x.error && !noExiste(x.error)) throw new Error(mensaje('la salida sola de los gastos', x.error))
  if (z.error && !noExiste(z.error)) throw new Error(mensaje('la salida a ERP10', z.error))
  const f = (z.data ?? null) as { encendida?: boolean; codigo_erp10?: string | null; libro_sola?: boolean } | null
  const parados = (par.data ?? []) as { invoice_id: string; ultimo_error: string | null; factura: { invoice_number: string | null } | null }[]
  // Parada y ya unida a ERP10: la escribió Sumied y ERP10 la guarda distinta.
  const unidas = parados.length ? await tabla('conta_erp10_vinculo').select('id').eq('account_id', accountId).eq('company_id', companyId).eq('modo', 'estimacion').eq('clase', 'recibida').in('doc_id', parados.map((x) => x.invoice_id)).limit(1) : null
  if (unidas?.error) throw new Error(mensaje('los gastos parados', unidas.error))
  return {
    encendida: f?.encendida === true, codigo: f?.codigo_erp10 ?? null, libroSola: f?.libro_sola === true,
    paradas: cola.filter((x) => x.estado === 'parada').length, enCola: cola.length,
    vinculados: vin.filter((x) => x.estado === 'vinculado').length, sinNumero: vin.filter((x) => x.estado === 'sin_numero').length,
    recibidasSolas: rs.error ? null : (rs.data as { recibidas_solas?: boolean } | null)?.recibidas_solas === true,
    gastosFrenados: (unidas?.data ?? []).length > 0,
    gastosParados: parados.map((x) => ({ numero: x.factura?.invoice_number ?? 'sin número', porque: x.ultimo_error ?? 'ERP10 no la ha guardado' })),
  }
}

/** ESP7 · Enciende o apaga la salida sola de las recibidas (solo un administrador; lo comprueba la base). */
export async function ponerRecibidasSolas(companyId: string, encendida: boolean): Promise<boolean> {
  const r = await rpc<{ recibidas_solas: boolean }>('conta_erp10_recibidas_solas_poner', { p_company: companyId, p_encendida: encendida })
  return r.recibidas_solas === true
}

/** Enciende o apaga la salida sola de las emitidas (solo un administrador; lo comprueba la base). */
export async function ponerLibroSola(companyId: string, encendida: boolean): Promise<boolean> {
  const r = await rpc<{ libro_sola: boolean }>('conta_erp10_libro_sola_poner', { p_company: companyId, p_encendida: encendida })
  return r.libro_sola === true
}

export type ResultadoPdfApi = { numero: string; pdf: 'subido' | 'ya_estaba' | 'fallo' | 'no_esta'; motivo?: string }
export type ReintentoPdfs = { resultados: ResultadoPdfApi[]; total: number }

/**
 * «Reintentar PDFs»: de las facturas del mes que salieron por la API, mira en ERP10 cuáles no tienen su PDF y se lo sube. No
 * escribe facturas. La función hace unas pocas por llamada y dice desde dónde seguir; aquí se vuelve a pedir hasta el final.
 */
export async function reintentarPdfsPorApi(companyId: string, o: { mes: string; avance?: (vistas: number, total: number) => void }): Promise<ReintentoPdfs> {
  const resultados: ResultadoPdfApi[] = []
  let total = 0
  let desde = 0
  for (let vueltas = 0; vueltas < 200; vueltas++) {
    const d = await invocarLibroApi({ company_id: companyId, mes: `${o.mes.slice(0, 7)}-01`, pdfs: true, desde })
    resultados.push(...((Array.isArray(d.pdfs) ? d.pdfs : []) as ResultadoPdfApi[]))
    total = Number(d.total ?? 0)
    o.avance?.(resultados.length, total)
    if (typeof d.siguiente !== 'number' || d.siguiente <= desde) break
    desde = d.siguiente
  }
  return { resultados, total }
}

/** La frase de lo que ha pasado con los PDF (regla 8). */
export function fraseReintentoPdfs(e: ReintentoPdfs): string {
  const n = (k: ResultadoPdfApi['pdf']) => e.resultados.filter((r) => r.pdf === k).length
  const partes = [
    n('subido') ? `${n('subido')} PDF subido${n('subido') === 1 ? '' : 's'} a ERP10` : '',
    n('ya_estaba') ? `${n('ya_estaba')} ya lo tenía${n('ya_estaba') === 1 ? '' : 'n'}` : '',
    n('no_esta') ? `${n('no_esta')} no está${n('no_esta') === 1 ? '' : 'n'} en ERP10` : '',
    n('fallo') ? `${n('fallo')} sin subir` : '',
  ].filter(Boolean)
  const mal = e.resultados.filter((r) => r.motivo).slice(0, 5).map((r) => `${r.numero}: ${r.motivo}`)
  return `${partes.join('; ') || 'No había ninguna factura que mirar'}.${mal.length ? ` ${mal.join(' · ')}` : ''}`
}

async function invocarLibroApi(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!supabase) throw new Error('Sin conexión con la base.')
  const { data, error } = await supabase.functions.invoke('conta-erp10-libro-api', { body })
  if (!error) return (data ?? {}) as Record<string, unknown>
  const ctx = (error as { context?: Response }).context
  const cuerpo = ctx && typeof ctx.json === 'function' ? await ctx.clone().json().catch(() => null) as { error?: unknown } | null : null
  throw new Error(typeof cuerpo?.error === 'string' ? cuerpo.error : ctx?.status === 404 ? 'Mandar por la API aún no está publicado en este entorno.' : `No se ha podido mandar a ERP10: ${error.message}`)
}

/** La frase de lo que ha pasado (regla 8): cuántas escritas, cuántas ya estaban, qué falló y qué queda. */
export function fraseEnvioApi(e: EnvioApi): string {
  const n = (k: ResultadoApi['estado']) => e.resultados.filter((r) => r.estado === k).length
  const sinPdf = e.resultados.filter((r) => r.pdf === 'fallo').length
  const partes = [
    n('escrita') ? `${n('escrita')} escrita${n('escrita') === 1 ? '' : 's'} en ERP10` : '',
    n('ya_estaba') ? `${n('ya_estaba')} ya estaba${n('ya_estaba') === 1 ? '' : 'n'} (no se repite)` : '',
    n('no_cuadra') ? `${n('no_cuadra')} no cuadra${n('no_cuadra') === 1 ? '' : 'n'} con lo que guarda ERP10` : '',
    n('no_pudo') ? `${n('no_pudo')} no ha podido salir` : '',
    sinPdf ? `${sinPdf} sin PDF subido` : '',
  ].filter(Boolean)
  const mal = e.resultados.filter((r) => r.motivo).map((r) => `${r.numero}: ${r.motivo}`)
  return `${partes.join('; ') || 'No ha salido ninguna'}.${e.primeraSola && e.quedan ? ` Es la primera vez en esta empresa: ha salido una sola. Compruébala en ERP10 y pulsa otra vez para las ${e.quedan} restantes.` : e.quedan ? ` Quedan ${e.quedan} por salir.` : ''}${e.sinApuntar ? ` ${e.sinApuntar}` : ''}${mal.length ? ` ${mal.join(' · ')}` : ''}`
}
