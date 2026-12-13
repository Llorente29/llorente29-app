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
//   · las funciones conta_banco_est_pasada, _procesar, _deshacer, _regla_guardar, _regla_cambiar y _contador.
// Lo que se aprueba entra en el libro por las funciones de siempre (conta_otro_guardar_entero, conta_estimacion_guardar).

import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import { cent } from '@/modules/conta/estimacion/libro'
import type { Accion, FacturaLibro, Movimiento, Propuesta, Regla, Revision } from '@/modules/conta/estimacion/banco'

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
  /** Los otros gastos / ingresos que creó una aprobación (para «otro gasto n.º 12»). */
  otros: Map<string, { numero: number; tipo: 'ingreso' | 'gasto'; grupo: string | null }>
}

const aRevision = (x: Fila): Revision => ({
  movimientoId: String(x.movement_id), estado: x.estado as Revision['estado'], salida: txt(x.salida), fuente: x.fuente as Revision['fuente'],
  reglaId: txt(x.regla_id), otroId: txt(x.otro_id), documento: (txt(x.documento) as Revision['documento']) ?? null,
  documentoIds: Array.isArray(x.documento_ids) ? (x.documento_ids as unknown[]).map(String) : [],
  propuesta: (x.propuesta && typeof x.propuesta === 'object' ? x.propuesta : null) as Propuesta | null,
  porque: String(x.porque ?? ''), fueraMargen: x.fuera_margen === true, peticionId: txt(x.peticion_id), lote: txt(x.lote),
  quien: txt(x.quien_nombre), cuando: String(x.cuando ?? ''),
})

/** Todo lo de la pantalla de un periodo, en una lectura (cada tabla filtrada por cuenta y empresa: regla 9). */
export async function leerBanco(accountId: string, companyId: string, desde: string, hasta: string): Promise<DatosBanco> {
  const anio = desde.slice(0, 4)
  const [cs, ms, rs, ps, emp, gs, ems] = await Promise.all([
    tabla('treasury_account').select('id, name, short_name, iban, kind, is_active').eq('account_id', accountId).eq('company_id', companyId).neq('kind', 'cash').order('is_default', { ascending: false }),
    tabla('bank_movement').select('id, treasury_account_id, op_date, amount, bank_concept, clean_concept, status').eq('account_id', accountId).eq('company_id', companyId)
      .gte('op_date', desde).lte('op_date', hasta).neq('status', 'posible_repetido').order('op_date').order('id'),
    tabla('conta_banco_regla_est').select('*').eq('account_id', accountId).eq('company_id', companyId).is('borrada_en', null).order('numero'),
    tabla('conta_banco_peticion').select('id, para, movimientos, estado, recordatorio_el, creada_en').eq('account_id', accountId).eq('company_id', companyId).order('creada_en', { ascending: false }),
    tabla('company').select('email').eq('account_id', accountId).eq('id', companyId).maybeSingle(),
    tabla('conta_estimacion_grupo').select('documento_id, numero').eq('account_id', accountId).eq('company_id', companyId).eq('documento', 'recibida'),
    tabla('customer_invoice').select('id, number_text, series_code, number, issue_date, customer, total').eq('account_id', accountId).eq('company_id', companyId).eq('status', 'emitida')
      .gte('issue_date', `${Number(anio) - 1}-10-01`).lte('issue_date', `${anio}-12-31`),
  ])
  for (const [r, que] of [[cs, 'las cuentas del banco'], [ms, 'los movimientos del banco'], [rs, 'las reglas del banco'], [ps, 'las facturas pedidas'], [emp, 'la ficha'], [gs, 'las facturas del libro'], [ems, 'las facturas expedidas']] as const) {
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
  const guardadas = [...new Set([...((gs.data ?? []) as Fila[]).map((g) => String(g.documento_id)), ...llegadas])]
  const recibidas: FacturaLibro[] = []
  for (let i = 0; i < guardadas.length; i += 150) {
    const { data, error } = await tabla('supplier_invoice').select('id, invoice_number, code, invoice_date, issuer_name, grand_total, doc_kind').eq('account_id', accountId).eq('company_id', companyId).in('id', guardadas.slice(i, i + 150))
    if (error) throw new Error(mensaje('No se han podido leer las facturas recibidas del libro', error))
    for (const f of (data ?? []) as Fila[]) {
      recibidas.push({ id: String(f.id), documento: 'recibida', fecha: String(f.invoice_date ?? ''), numero: txt(f.invoice_number) ?? txt(f.code) ?? 'sin número', tercero: txt(f.issuer_name) ?? '',
        total: (f.doc_kind === 'credit_note' ? -1 : 1) * cent(f.grand_total as number), casada: yaCasadas.has(String(f.id)) })
    }
  }
  const emitidas: FacturaLibro[] = ((ems.data ?? []) as Fila[]).map((f) => {
    const c = (f.customer && typeof f.customer === 'object' ? f.customer : {}) as Fila
    return { id: String(f.id), documento: 'emitida' as const, fecha: String(f.issue_date ?? ''), numero: txt(f.number_text) ?? `${f.series_code}/${f.number}`, tercero: txt(c.nombre) ?? '', total: cent(f.total as number), casada: yaCasadas.has(String(f.id)) }
  })

  const otroIds = [...revisiones.values()].map((r) => r.otroId).filter((x): x is string => !!x)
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
    otros,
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
  }
}

/** La pasada (lo seguro y las reglas). Quien no puede escribir (no es administrador ni encargado) no la hace: null. */
export async function pasar(companyId: string, desde: string, hasta: string): Promise<{ texto: string; cambios: number } | null> {
  try {
    const r = await rpc<Record<string, number | string>>('conta_banco_est_pasada', { p_company: companyId, p_desde: desde, p_hasta: hasta })
    const cambios = ['por_regla', 'fuera_margen', 'propuestos', 'casados', 'llegadas'].reduce((s, k) => s + Number(r[k] ?? 0), 0)
    return { texto: String(r.texto), cambios }
  } catch (e) {
    if (e instanceof Error && /Solo un administrador o un encargado/.test(e.message)) return null
    throw e
  }
}

export interface LineaProcesar {
  movimiento: string; accion: Accion; grupo?: string | null; concepto?: string | null; actividad?: string | null; tercero?: string | null; nif?: string | null
  documento?: 'emitida' | 'recibida'; facturas?: string[]; proximos?: { contiene: string; margen: number }
}
export interface Pedir { para: string; asunto: string; cuerpo: string; recordatorio: boolean }

/** «Procesar N marcados»: todo o nada. Devuelve el lote (para Deshacer) y la frase con lo hecho (regla 8). */
export async function procesar(companyId: string, lineas: LineaProcesar[], pedir: Pedir | null): Promise<{ lote: string; texto: string }> {
  const r = await rpc<{ lote: string; texto: string }>('conta_banco_est_procesar', {
    p_company: companyId, p_lineas: lineas.map((l) => Object.fromEntries(Object.entries(l).filter(([, v]) => v !== undefined && v !== null && v !== ''))), p_pedir: pedir, p_quien_nombre: null,
  })
  return { lote: String(r.lote), texto: String(r.texto) }
}

export async function deshacer(companyId: string, o: { lote?: string; movimientos?: string[] }): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_banco_est_deshacer', { p_company: companyId, p_lote: o.lote ?? null, p_movimientos: o.movimientos ?? null })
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
