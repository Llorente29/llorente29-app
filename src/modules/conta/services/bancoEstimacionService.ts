// src/modules/conta/services/bancoEstimacionService.ts
//
// BAN1 (13/12) · «Revisar el banco» de un autónomo en estimación, contra la base. Nombres comprobados contra producción
// (information_schema, 13/12, solo lectura) y contra la migración 20261213T1217:
//   · bank_movement (id, company_id, treasury_account_id, op_date, amount, bank_concept, clean_concept, status) y
//     treasury_account (id, company_id, name, short_name, iban, kind, is_active): los movimientos de siempre;
//   · conta_banco_revision (movement_id, estado, salida, fuente, regla_id, otro_id, documento, documento_ids, propuesta,
//     porque, fuera_margen, peticion_id, lote, quien_nombre, cuando);
//   · conta_banco_regla_est (id, numero, contiene, signo, aprueba, salida, grupo, concepto, importe, margen_pct,
//     aprobada_por_nombre, aprobada_en, creada_por_nombre, borrada_en);
//   · conta_banco_peticion (id, para, movimientos, estado, recordatorio_el, creada_en);
//   · company.email (el correo de la ficha del autónomo);
//   · las funciones conta_banco_est_pasada, _procesar, _deshacer, _regla_guardar, _regla_cambiar y _contador;
//   · PED1 (27/12): conta_banco_pedir_como y conta_banco_pedir_encender, de la migración 20261227T0700.
// Lo que se aprueba entra en el libro por las funciones de siempre (conta_otro_guardar_entero, conta_estimacion_guardar).
// BAN2 (13/12) · las remesas de GoCardless, contra producción (information_schema, 13/12, solo lectura) y la migración
// 20261213T1835: conta_gc_payout (gc_id, estado, llegada, importe, comision, moneda, referencia, match_id), bank_match (id,
// movement_id, status), conta_gc_cobro (gc_id, fecha, importe, descripcion, payout_gc_id), conta_gc_cobro_factura (gc_id,
// invoice_id), customer_invoice (id, number_text, series_code, number, status), conta_banco_revision.gc_payout_id,
// conta_banco_comision (con factura_id, 1940) y las funciones conta_banco_est_remesas_casar, _comision_procesar,
// _deshacer_remesas, _facturas_gc, _comisiones_factura y _comisiones_a_factura.

import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import { paginas } from '@/modules/conta/lib/leerTodas'
import { cent, conSignoDeAbono } from '@/modules/conta/estimacion/libro'
import { porRevisar, sumarDias, type Accion, type FacturaLibro, type Movimiento, type Propuesta, type Regla, type ReglaDespacho, type Revision } from '@/modules/conta/estimacion/banco'
import type { EstadoPeticion, PedirComo } from '@/modules/conta/estimacion/pedir'
import { remesaDe, type Comision, type FacturaGcMes, type Remesa } from '@/modules/conta/estimacion/remesas'

type Fila = Record<string, unknown>
const txt = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)

export interface CuentaBanco { id: string; nombre: string; ultimos: string | null }

export interface Peticion { id: string; para: string; movimientos: string[]; estado: string; recordatorioEl: string | null; creadaEn: string }

export interface DatosBanco {
  cuentas: CuentaBanco[]
  movimientos: Movimiento[]
  revisiones: Map<string, Revision>
  reglas: Regla[]
  peticiones: Peticion[]
  facturas: FacturaLibro[]
  correo: string | null
  /** C5 · El diccionario del despacho: las reglas guardadas de los otros autónomos de la cuenta (solo proponen). */
  despacho: ReglaDespacho[]
  /** Los otros gastos / ingresos que creó una aprobación (para «otro gasto n.º 12»). */
  otros: Map<string, { numero: number; tipo: 'ingreso' | 'gasto'; grupo: string | null }>
  /** BAN2 · Las remesas de GoCardless del periodo (y las de los casados), con sus cobros y sus facturas. */
  remesas: Remesa[]
  /** BAN2 · Payout → movimiento que ya la tiene (casada aquí). */
  usadas: Map<string, string>
  /** BAN2 · Las comisiones de las remesas casadas del periodo. */
  comisiones: Comision[]
  /** BAN2 · La factura mensual de GoCardless de cada mes con comisiones (conta_banco_est_facturas_gc). */
  facturasGc: FacturaGcMes[]
}

const enTrozos = async <T,>(ids: string[], leer: (trozo: string[]) => Promise<T[]>): Promise<T[]> => {
  const out: T[] = []
  for (let i = 0; i < ids.length; i += 150) out.push(...await leer(ids.slice(i, i + 150)))
  return out
}

/**
 * BAN2 · Las remesas de GoCardless que pueden ser abonos del periodo (llegada 5 días antes o después) y las que se nombran
 * (las de los casados), con sus cobros, las facturas de cada cobro y si están en el libro (emitidas). Regla 9: todo por
 * cuenta y empresa.
 */
export async function leerRemesas(accountId: string, companyId: string, desde: string, hasta: string, nombradas: string[]): Promise<Remesa[]> {
  const cols = 'gc_id, estado, llegada, importe, comision, moneda, referencia, match_id'
  const { data: ps, error } = await tabla('conta_gc_payout').select(cols).eq('account_id', accountId).eq('company_id', companyId)
    .eq('estado', 'paid').gte('llegada', sumarDias(desde, -5)).lte('llegada', sumarDias(hasta, 5))
  if (error) throw new Error(mensaje('No se han podido leer las remesas de GoCardless', error))
  const filas = new Map(((ps ?? []) as Fila[]).map((p) => [String(p.gc_id), p]))
  const faltan = nombradas.filter((x) => !filas.has(x))
  for (const p of await enTrozos(faltan, async (t) => {
    const r = await tabla('conta_gc_payout').select(cols).eq('account_id', accountId).eq('company_id', companyId).in('gc_id', t)
    if (r.error) throw new Error(mensaje('No se han podido leer las remesas de GoCardless', r.error))
    return (r.data ?? []) as Fila[]
  })) filas.set(String(p.gc_id), p)
  const payouts = [...filas.values()].filter((p) => (txt(p.moneda) ?? 'EUR') === 'EUR' && p.llegada)
  if (payouts.length === 0) return []
  // El casado del agente de Bancos (solo se lee).
  const matchIds = payouts.map((p) => txt(p.match_id)).filter((x): x is string => !!x)
  const vivos = new Map<string, string>()
  for (const b of await enTrozos(matchIds, async (t) => {
    const r = await tabla('bank_match').select('id, movement_id, status').eq('account_id', accountId).in('id', t).eq('status', 'vivo')
    if (r.error) throw new Error(mensaje('No se han podido leer los casados de Bancos', r.error))
    return (r.data ?? []) as Fila[]
  })) vivos.set(String(b.id), String(b.movement_id))
  const pids = payouts.map((p) => String(p.gc_id))
  const cobros = await enTrozos(pids, async (t) => {
    const r = await tabla('conta_gc_cobro').select('gc_id, fecha, importe, descripcion, payout_gc_id').eq('account_id', accountId).eq('company_id', companyId).in('payout_gc_id', t)
    if (r.error) throw new Error(mensaje('No se han podido leer los cobros de GoCardless', r.error))
    return (r.data ?? []) as Fila[]
  })
  const ata = await enTrozos(cobros.map((c) => String(c.gc_id)), async (t) => {
    const r = await tabla('conta_gc_cobro_factura').select('gc_id, invoice_id').eq('account_id', accountId).eq('company_id', companyId).in('gc_id', t)
    if (r.error) throw new Error(mensaje('No se han podido leer las facturas de los cobros', r.error))
    return (r.data ?? []) as Fila[]
  })
  const facturas = new Map<string, { numero: string; emitida: boolean }>()
  for (const f of await enTrozos([...new Set(ata.map((a) => String(a.invoice_id)))], async (t) => {
    const r = await tabla('customer_invoice').select('id, number_text, series_code, number, status').eq('account_id', accountId).eq('company_id', companyId).in('id', t)
    if (r.error) throw new Error(mensaje('No se han podido leer las facturas de los cobros', r.error))
    return (r.data ?? []) as Fila[]
  })) facturas.set(String(f.id), { numero: txt(f.number_text) ?? `${f.series_code ?? ''}/${f.number ?? ''}`, emitida: f.status === 'emitida' })
  const dePorCobro = new Map<string, string[]>()
  for (const a of ata) dePorCobro.set(String(a.gc_id), [...(dePorCobro.get(String(a.gc_id)) ?? []), String(a.invoice_id)])
  return payouts.map((p) => ({
    id: String(p.gc_id), llegada: String(p.llegada), neto: cent(p.importe as number), comision: cent(p.comision as number), referencia: txt(p.referencia),
    casadaEnBancos: txt(p.match_id) ? vivos.get(String(p.match_id)) ?? null : null,
    cobros: cobros.filter((c) => String(c.payout_gc_id) === String(p.gc_id)).map((c) => ({
      id: String(c.gc_id), fecha: String(c.fecha ?? p.llegada), importe: cent(c.importe as number), descripcion: txt(c.descripcion),
      facturas: (dePorCobro.get(String(c.gc_id)) ?? []).map((id) => ({ id, numero: facturas.get(id)?.numero ?? 'factura que no está en Sumied', enLibro: facturas.get(id)?.emitida === true })),
    })),
  }))
}

/** BAN2 · Payout → movimiento, de lo ya casado con una remesa en esta empresa. */
async function leerUsadas(accountId: string, companyId: string): Promise<Map<string, string>> {
  const { data, error } = await tabla('conta_banco_revision').select('movement_id, gc_payout_id').eq('account_id', accountId).eq('company_id', companyId)
    .eq('estado', 'casado').not('gc_payout_id', 'is', null)
  if (error) throw new Error(mensaje('No se han podido leer las remesas casadas', error))
  return new Map(((data ?? []) as Fila[]).map((x) => [String(x.gc_payout_id), String(x.movement_id)]))
}

const aComision = (x: Fila): Comision => ({
  id: String(x.id), movimientoId: String(x.movement_id), payout: String(x.gc_payout_id), fecha: String(x.fecha), importe: cent(x.importe as number),
  estado: x.estado as Comision['estado'], facturaId: txt(x.factura_id), grupo: String(x.grupo), concepto: String(x.concepto), porque: String(x.porque), otroId: txt(x.otro_id), lote: txt(x.lote),
  quien: txt(x.quien_nombre), cuando: txt(x.decidida_en),
})

const aRevision = (x: Fila): Revision => ({
  movimientoId: String(x.movement_id), estado: x.estado as Revision['estado'], salida: txt(x.salida), fuente: x.fuente as Revision['fuente'],
  reglaId: txt(x.regla_id), otroId: txt(x.otro_id), documento: (txt(x.documento) as Revision['documento']) ?? null,
  documentoIds: Array.isArray(x.documento_ids) ? (x.documento_ids as unknown[]).map(String) : [],
  propuesta: (x.propuesta && typeof x.propuesta === 'object' ? x.propuesta : null) as Propuesta | null,
  porque: String(x.porque ?? ''), fueraMargen: x.fuera_margen === true, peticionId: txt(x.peticion_id), lote: txt(x.lote),
  quien: txt(x.quien_nombre), cuando: String(x.cuando ?? ''), payout: txt(x.gc_payout_id),
})

/** La plantilla «Folvy Interno» (regla 9): nunca entra en el diccionario. */
const PLANTILLA = '00000000-0000-0000-0000-000000000001'

/**
 * C5 (Julio, 21/12) · El diccionario del despacho: las reglas guardadas (sin borrar) de los OTROS autónomos de la cuenta,
 * con el nombre de la empresa de donde salen. Filtrado por account_id (regla 9). Si no se puede leer, la pantalla sigue
 * sin él: es solo una propuesta más.
 */
export async function leerDiccionarioDelDespacho(accountId: string, companyId: string): Promise<ReglaDespacho[]> {
  try {
    const { data, error } = await tabla('conta_banco_regla_est').select('company_id, contiene, signo, salida, grupo').eq('account_id', accountId).is('borrada_en', null)
    if (error) throw new Error(error.message)
    const filas = ((data ?? []) as Fila[]).filter((r) => String(r.company_id) !== companyId && String(r.company_id) !== PLANTILLA)
    const ids = [...new Set(filas.map((r) => String(r.company_id)))]
    if (!ids.length) return []
    const emps = await tabla('company').select('id, trade_name, legal_name').eq('account_id', accountId).in('id', ids)
    if (emps.error) throw new Error(emps.error.message)
    const nombre = new Map(((emps.data ?? []) as Fila[]).map((e) => [String(e.id), txt(e.trade_name) ?? txt(e.legal_name) ?? 'otro cliente']))
    return filas.map((r) => ({ contiene: String(r.contiene), signo: r.signo as ReglaDespacho['signo'], salida: r.salida as ReglaDespacho['salida'], grupo: txt(r.grupo),
      empresa: nombre.get(String(r.company_id)) ?? 'otro cliente' }))
  } catch (e) {
    console.warn('[revisar el banco] no se pudo leer el diccionario del despacho', e)
    return []
  }
}

/** Lo que queda por revisar del banco de un autónomo, de todas sus cuentas y todos los trimestres. */
export async function contarPorRevisar(companyId: string): Promise<number> {
  return porRevisar(await rpc<Parameters<typeof porRevisar>[0]>('conta_banco_est_contador', { p_company: companyId, p_desde: '2000-01-01', p_hasta: '2100-12-31' }))
}

/** Todo lo de la pantalla de un periodo, en una lectura (cada tabla filtrada por cuenta y empresa: regla 9). */
export async function leerBanco(accountId: string, companyId: string, desde: string, hasta: string): Promise<DatosBanco> {
  const anio = desde.slice(0, 4)
  const [cs, ms, rs, ps, emp, gs, ems, ecs] = await Promise.all([
    tabla('treasury_account').select('id, name, short_name, iban, kind, is_active').eq('account_id', accountId).eq('company_id', companyId).neq('kind', 'cash').order('is_default', { ascending: false }),
    tabla('bank_movement').select('id, treasury_account_id, op_date, amount, bank_concept, clean_concept, status').eq('account_id', accountId).eq('company_id', companyId)
      .gte('op_date', desde).lte('op_date', hasta).neq('status', 'posible_repetido').order('op_date').order('id'),
    tabla('conta_banco_regla_est').select('*').eq('account_id', accountId).eq('company_id', companyId).is('borrada_en', null).order('numero'),
    tabla('conta_banco_peticion').select('id, para, movimientos, estado, recordatorio_el, creada_en').eq('account_id', accountId).eq('company_id', companyId).order('creada_en', { ascending: false }),
    tabla('company').select('email').eq('account_id', accountId).eq('id', companyId).maybeSingle(),
    paginas<Fila>((a, b) => tabla('conta_estimacion_grupo').select('documento_id, numero').eq('account_id', accountId).eq('company_id', companyId).eq('documento', 'recibida').order('documento_id').range(a, b)),
    paginas<Fila>((a, b) => tabla('customer_invoice').select('id, number_text, series_code, number, issue_date, customer, total').eq('account_id', accountId).eq('company_id', companyId).eq('status', 'emitida')
      .gte('issue_date', `${Number(anio) - 1}-10-01`).lte('issue_date', `${anio}-12-31`).order('id').range(a, b)),
    // BAN4 · Las expedidas del libro que vinieron de Cegid: también se casan, y su número se ve en lo casado.
    paginas<Fila>((a, b) => tabla('conta_estimacion_emitida').select('id, factura, numero, fecha, cliente_nombre, total').eq('account_id', accountId).eq('company_id', companyId)
      .gte('fecha', `${Number(anio) - 1}-10-01`).lte('fecha', `${anio}-12-31`).order('id').range(a, b)),
  ])
  for (const [r, que] of [[cs, 'las cuentas del banco'], [ms, 'los movimientos del banco'], [rs, 'las reglas del banco'], [ps, 'las facturas pedidas'], [emp, 'la ficha'], [gs, 'las facturas del libro'], [ems, 'las facturas expedidas'], [ecs, 'las facturas expedidas que vinieron de Cegid']] as const) {
    if (r.error) throw new Error(mensaje(`No se han podido leer ${que}`, r.error))
  }
  const movimientos = ((ms.data ?? []) as Fila[]).map((m) => ({
    id: String(m.id), fecha: String(m.op_date), importe: cent(m.amount as number), concepto: txt(m.bank_concept) ?? txt(m.clean_concept) ?? '', cuentaId: String(m.treasury_account_id),
  }))
  // Las revisiones de esos movimientos (y las de las facturas casadas, para no proponer una factura ya casada).
  const revisiones = new Map<string, Revision>()
  const ids = movimientos.map((m) => m.id)
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await tabla('conta_banco_revision').select('*').eq('account_id', accountId).eq('company_id', companyId).in('movement_id', ids.slice(i, i + 150))
    if (error) throw new Error(mensaje('No se ha podido leer lo revisado del banco', error))
    for (const x of (data ?? []) as Fila[]) revisiones.set(String(x.movement_id), aRevision(x))
  }
  const { data: casadas, error: ec } = await tabla('conta_banco_revision').select('documento_ids').eq('account_id', accountId).eq('company_id', companyId).in('estado', ['casado', 'aprobado']).not('documento_ids', 'is', null)
  if (ec) throw new Error(mensaje('No se ha podido leer lo casado', ec))
  const yaCasadas = new Set(((casadas ?? []) as Fila[]).flatMap((x) => (Array.isArray(x.documento_ids) ? (x.documento_ids as unknown[]).map(String) : [])))

  // Las recibidas guardadas en el libro (con las que se puede casar un cargo) y las que han llegado para un cargo pedido
  // (por aprobar con «destino recibida»: aún no están en el libro).
  const llegadas = [...revisiones.values()].map((r) => (r.propuesta?.destino === 'recibida' ? r.propuesta.documento_id : null)).filter((x): x is string => !!x)
  const guardadas = [...new Set([...gs.filas.map((g) => String(g.documento_id)), ...llegadas])]
  const recibidas: FacturaLibro[] = []
  for (let i = 0; i < guardadas.length; i += 150) {
    const { data, error } = await tabla('supplier_invoice').select('id, invoice_number, code, invoice_date, issuer_name, grand_total, doc_kind').eq('account_id', accountId).eq('company_id', companyId).in('id', guardadas.slice(i, i + 150))
    if (error) throw new Error(mensaje('No se han podido leer las facturas recibidas del libro', error))
    for (const f of (data ?? []) as Fila[]) {
      recibidas.push({ id: String(f.id), documento: 'recibida', fecha: String(f.invoice_date ?? ''), numero: txt(f.invoice_number) ?? txt(f.code) ?? 'sin número', tercero: txt(f.issuer_name) ?? '',
        total: conSignoDeAbono(f.doc_kind === 'credit_note', cent(f.grand_total as number)), casada: yaCasadas.has(String(f.id)) })
    }
  }
  const emitidas: FacturaLibro[] = ems.filas.map((f) => {
    const c = (f.customer && typeof f.customer === 'object' ? f.customer : {}) as Fila
    return { id: String(f.id), documento: 'emitida' as const, fecha: String(f.issue_date ?? ''), numero: txt(f.number_text) ?? `${f.series_code}/${f.number}`, tercero: txt(c.nombre) ?? '', total: cent(f.total as number), casada: yaCasadas.has(String(f.id)) }
  })
  for (const f of ecs.filas) emitidas.push({ id: String(f.id), documento: 'emitida', fecha: String(f.fecha ?? ''), numero: txt(f.factura) ?? `n.º ${f.numero}`, tercero: txt(f.cliente_nombre) ?? '', deCegid: true,
    total: cent(f.total as number), casada: yaCasadas.has(String(f.id)) })

  // BAN2 · Las remesas, lo ya casado con ellas y sus comisiones.
  const [usadas, comisionesL] = await Promise.all([
    leerUsadas(accountId, companyId),
    enTrozos(ids, async (t) => {
      const r = await tabla('conta_banco_comision').select('*').eq('account_id', accountId).eq('company_id', companyId).in('movement_id', t)
      if (r.error) throw new Error(mensaje('No se han podido leer las comisiones de GoCardless', r.error))
      return ((r.data ?? []) as Fila[]).map(aComision)
    }),
  ])
  const [remesas, fgc] = await Promise.all([
    leerRemesas(accountId, companyId, desde, hasta, [...revisiones.values()].map((r) => r.payout).filter((x): x is string => !!x)),
    comisionesL.length ? rpc<Fila[]>('conta_banco_est_facturas_gc', { p_company: companyId, p_desde: desde, p_hasta: hasta }) : Promise.resolve([] as Fila[]),
  ])
  const facturasGc: FacturaGcMes[] = (fgc ?? []).map((x) => {
    const f = (x.factura && typeof x.factura === 'object' ? x.factura : null) as Fila | null
    return { mes: String(x.mes), comisiones: cent(x.comisiones as number), cuadra: x.cuadra === true,
      factura: f ? { id: String(f.id), numero: String(f.numero ?? 'sin número'), fecha: String(f.fecha ?? ''), total: cent(f.total as number), enLibro: f.en_libro === true } : null }
  })

  const otroIds = [...revisiones.values(), ...comisionesL.map((c) => ({ otroId: c.otroId }))].map((r) => r.otroId).filter((x): x is string => !!x)
  const otros = new Map<string, { numero: number; tipo: 'ingreso' | 'gasto'; grupo: string | null }>()
  for (let i = 0; i < otroIds.length; i += 150) {
    const trozo = otroIds.slice(i, i + 150)
    const [om, ol] = await Promise.all([
      tabla('conta_otro_movimiento').select('id, numero, tipo').eq('account_id', accountId).eq('company_id', companyId).in('id', trozo),
      tabla('conta_otro_movimiento_linea').select('movimiento_id, grupo, posicion').eq('account_id', accountId).in('movimiento_id', trozo).eq('posicion', 1),
    ])
    if (om.error || ol.error) throw new Error(mensaje('No se han podido leer los gastos aprobados', om.error ?? ol.error))
    const grupo = new Map(((ol.data ?? []) as Fila[]).map((l) => [String(l.movimiento_id), txt(l.grupo)]))
    for (const o of (om.data ?? []) as Fila[]) otros.set(String(o.id), { numero: Number(o.numero), tipo: o.tipo === 'ingreso' ? 'ingreso' : 'gasto', grupo: grupo.get(String(o.id)) ?? null })
  }

  return {
    otros, remesas, usadas, comisiones: comisionesL, facturasGc,
    cuentas: ((cs.data ?? []) as Fila[]).map((c) => ({ id: String(c.id), nombre: txt(c.short_name) ?? txt(c.name) ?? 'Cuenta', ultimos: txt(c.iban)?.slice(-4) ?? null })),
    movimientos, revisiones,
    reglas: ((rs.data ?? []) as Fila[]).map((r) => ({
      id: String(r.id), numero: Number(r.numero), contiene: String(r.contiene), signo: r.signo as Regla['signo'], aprueba: r.aprueba === true, salida: r.salida as Regla['salida'],
      grupo: txt(r.grupo), concepto: txt(r.concepto), importe: r.importe == null ? null : cent(r.importe as number), margen: Number(r.margen_pct ?? 10),
      aprobadaPor: txt(r.aprobada_por_nombre), aprobadaEn: txt(r.aprobada_en), creadaPor: txt(r.creada_por_nombre),
    })),
    peticiones: ((ps.data ?? []) as Fila[]).map((p) => ({ id: String(p.id), para: String(p.para), movimientos: Array.isArray(p.movimientos) ? (p.movimientos as unknown[]).map(String) : [], estado: String(p.estado), recordatorioEl: txt(p.recordatorio_el), creadaEn: String(p.creada_en) })),
    facturas: [...recibidas, ...emitidas],
    correo: txt((emp.data as Fila | null)?.email),
    despacho: await leerDiccionarioDelDespacho(accountId, companyId),
  }
}

/**
 * BAN2 · Casar solas las remesas de GoCardless de los abonos del periodo que aún no tienen revisión: decide la pantalla
 * con el criterio de Bancos (remesaDe) y la base lo vuelve a comprobar y lo apunta (conta_banco_est_remesas_casar).
 */
export async function casarRemesas(accountId: string, companyId: string, desde: string, hasta: string): Promise<{ casadas: number; comisiones: number; texto: string }> {
  const { data: ms, error } = await tabla('bank_movement').select('id, treasury_account_id, op_date, amount, bank_concept, clean_concept').eq('account_id', accountId).eq('company_id', companyId)
    .gte('op_date', desde).lte('op_date', hasta).gt('amount', 0).neq('status', 'posible_repetido')
  if (error) throw new Error(mensaje('No se han podido leer los abonos del banco', error))
  const abonos: Movimiento[] = ((ms ?? []) as Fila[]).map((m) => ({ id: String(m.id), fecha: String(m.op_date), importe: cent(m.amount as number), concepto: txt(m.bank_concept) ?? txt(m.clean_concept) ?? '', cuentaId: String(m.treasury_account_id) }))
  if (abonos.length === 0) return { casadas: 0, comisiones: 0, texto: '' }
  const revisados = new Set((await enTrozos(abonos.map((m) => m.id), async (t) => {
    const r = await tabla('conta_banco_revision').select('movement_id').eq('account_id', accountId).eq('company_id', companyId).in('movement_id', t)
    if (r.error) throw new Error(mensaje('No se ha podido leer lo revisado del banco', r.error))
    return (r.data ?? []) as Fila[]
  })).map((x) => String(x.movement_id)))
  const pendientes = abonos.filter((m) => !revisados.has(m.id))
  if (pendientes.length === 0) return { casadas: 0, comisiones: 0, texto: '' }
  const [usadas, remesas] = await Promise.all([leerUsadas(accountId, companyId), leerRemesas(accountId, companyId, desde, hasta, [])])
  const casar: { movimiento: string; payout: string }[] = []
  const vistas = new Map(usadas)
  for (const m of pendientes) {
    const l = remesaDe(m, remesas, vistas)
    if (l?.tipo === 'casa') { casar.push({ movimiento: m.id, payout: l.remesa.id }); vistas.set(l.remesa.id, m.id) }
  }
  if (casar.length === 0) return { casadas: 0, comisiones: 0, texto: '' }
  const r = await rpc<{ casadas: number; comisiones: number; texto: string }>('conta_banco_est_remesas_casar', { p_company: companyId, p_casar: casar })
  return { casadas: Number(r.casadas ?? 0), comisiones: Number(r.comisiones ?? 0), texto: Number(r.casadas ?? 0) > 0 ? String(r.texto) : '' }
}

/** La pasada (las remesas, lo seguro y las reglas). Quien no puede escribir (no es administrador ni encargado) no la hace: null. */
export async function pasar(accountId: string, companyId: string, desde: string, hasta: string): Promise<{ texto: string; cambios: number } | null> {
  try {
    const rm = await casarRemesas(accountId, companyId, desde, hasta)
    // La factura mensual de GoCardless manda (Julio, 13/12): las comisiones de un mes con factura van en ella.
    const fc = await rpc<Record<string, number | string>>('conta_banco_est_comisiones_factura', { p_company: companyId, p_desde: desde, p_hasta: hasta })
    const nf = ['en_factura', 'liberadas', 'dobles'].reduce((s, k) => s + Number(fc[k] ?? 0), 0)
    const r = await rpc<Record<string, number | string>>('conta_banco_est_pasada', { p_company: companyId, p_desde: desde, p_hasta: hasta })
    const cambios = ['por_regla', 'fuera_margen', 'propuestos', 'casados', 'llegadas'].reduce((s, k) => s + Number(r[k] ?? 0), 0)
    return { texto: [rm.texto, nf > 0 ? String(fc.texto) : '', cambios > 0 ? String(r.texto) : ''].filter(Boolean).join(' '), cambios: cambios + rm.casadas + nf }
  } catch (e) {
    if (e instanceof Error && /Solo un administrador o un encargado/.test(e.message)) return null
    throw e
  }
}

export interface LineaProcesar {
  movimiento: string; accion: Accion; grupo?: string | null; concepto?: string | null; actividad?: string | null; tercero?: string | null; nif?: string | null
  documento?: 'emitida' | 'recibida'; facturas?: string[]; proximos?: { contiene: string; margen: number }
}
export interface Pedir {
  para: string; asunto: string; cuerpo: string; recordatorio: boolean
  /** PED1 · Que salga ahora (si no, queda guardado sin enviar) y lo que hace falta para escribir el recordatorio solo con lo que falte. */
  enviar?: boolean; guardar_correo?: boolean; lineas?: Record<string, string>; saludo?: string; firma?: string; cuenta?: string
}

/** BAN2 · Lo que se hace con una comisión de GoCardless: aprobarla (al libro) o apartarla (no es un gasto). */
export interface LineaComision { comision: string; accion: 'aprobar' | 'no_gasto'; grupo?: string | null }

/**
 * «Procesar N marcados»: todo o nada. Con comisiones de GoCardless, todo en la misma transacción
 * (conta_banco_est_comision_procesar, que hace también lo de BAN1). Devuelve el lote (para Deshacer) y la frase (regla 8).
 */
export async function procesar(companyId: string, lineas: LineaProcesar[], pedir: Pedir | null, comisiones: LineaComision[] = []): Promise<{ lote: string; texto: string; peticion?: string | null }> {
  const limpias = lineas.map((l) => Object.fromEntries(Object.entries(l).filter(([, v]) => v !== undefined && v !== null && v !== '')))
  if (comisiones.length > 0) {
    const r = await rpc<{ lote: string; texto: string }>('conta_banco_est_comision_procesar', {
      p_company: companyId, p_comisiones: comisiones.map((c) => Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined && v !== null && v !== ''))),
      p_lineas: limpias.length ? limpias : null, p_pedir: limpias.length ? pedir : null,
    })
    return { lote: String(r.lote), texto: String(r.texto) }
  }
  const r = await rpc<{ lote: string; texto: string; peticion?: string | null; enviando?: boolean }>('conta_banco_est_procesar', { p_company: companyId, p_lineas: limpias, p_pedir: pedir, p_quien_nombre: null })
  return { lote: String(r.lote), texto: String(r.texto), peticion: r.enviando ? txt(r.peticion) : null }
}

/** PED1 · Si los correos de «Pedir la factura» pueden salir y qué ha pasado con cada uno (conta_banco_pedir_como). */
export async function leerPedir(companyId: string): Promise<PedirComo> {
  const r = await rpc<Fila>('conta_banco_pedir_como', { p_company: companyId })
  return {
    encendido: r.encendido === true, puedoEncender: r.puedo_encender === true, desde: txt(r.desde), delDespacho: Array.isArray(r.del_despacho) ? r.del_despacho.map(String) : [],
    peticiones: (Array.isArray(r.peticiones) ? r.peticiones as Fila[] : []).map((q) => {
      const re = q.respuesta as Fila | null
      return {
        id: String(q.id), para: String(q.para), movimientos: Array.isArray(q.movimientos) ? q.movimientos.map(String) : [], creadaEn: String(q.creada_en), estado: String(q.estado) as EstadoPeticion, enviadaEn: txt(q.enviada_en), fallo: txt(q.fallo),
        recordatorioEl: txt(q.recordatorio_el), recordadaEn: txt(q.recordada_en), recordatorioFallo: txt(q.recordatorio_fallo), contestoEn: txt(q.contesto_en), respuesta: re ? { estado: String(re.estado), texto: txt(re.texto) } : null,
      }
    }),
  }
}

/** PED1 · Encender el envío (un administrador de Nexo). No manda nada de lo guardado. */
export const encenderPedir = (companyId: string): Promise<string> => rpc<string>('conta_banco_pedir_encender', { p_company: companyId, p_si: true })

/**
 * BAN2 · Quitar del libro las comisiones de GoCardless aprobadas sueltas cuyo mes ya tiene la factura de GoCardless: quedan
 * en la factura. Devuelve el lote (Deshacer las vuelve a meter) y la frase.
 */
export async function quitarPorLaFactura(companyId: string, comisiones: string[]): Promise<{ lote: string; texto: string }> {
  const r = await rpc<{ lote: string; texto: string }>('conta_banco_est_comisiones_a_factura', { p_company: companyId, p_comisiones: comisiones })
  return { lote: String(r.lote), texto: String(r.texto) }
}

/** Deshacer (por lote, movimientos o comisiones), con las remesas y sus comisiones (conta_banco_est_deshacer_remesas). */
export async function deshacer(companyId: string, o: { lote?: string; movimientos?: string[]; comisiones?: string[] }): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_banco_est_deshacer_remesas', { p_company: companyId, p_lote: o.lote ?? null, p_movimientos: o.movimientos ?? null, p_comisiones: o.comisiones ?? null })
  return String(r.texto)
}

export async function guardarRegla(companyId: string, r: { contiene: string; signo: 'cargo' | 'abono'; salida: string; grupo: string | null; concepto: string | null }): Promise<string> {
  const x = await rpc<{ texto: string }>('conta_banco_est_regla_guardar', { p_company: companyId, p_regla: r, p_quien_nombre: null })
  return String(x.texto)
}

export async function cambiarRegla(companyId: string, id: string, accion: 'quitar_aprobacion' | 'borrar' | 'margen', margen?: number): Promise<string> {
  const x = await rpc<{ texto: string }>('conta_banco_est_regla_cambiar', { p_company: companyId, p_id: id, p_accion: accion, p_margen: margen ?? null })
  return String(x.texto)
}
