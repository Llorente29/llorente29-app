// supabase/functions/_shared/cobro/calculoDelMes.ts
//
// EL CÁLCULO DEL COBRO DE UN MES, uno solo: lo usan conta-cobro (preparar, aprobar y vigilar) y conta-cobro-mes (el cobro con un botón, UB1).
// Hasta UB1 vivía dentro de conta-cobro/index.ts; se ha sacado tal cual para que haya una sola vara.

import { catalogoYAsignaciones } from './datos.ts'
import { claveDelRecibo, mesAnterior, prepararRecibo, type LineaDeRecibo, type Recibo, type ReciboAnterior } from './recibo.ts'
import { facturaDelRecibo, type Fiscal } from './factura.ts'
import { gocardlessEnElMes, gocardlessLoCobra, mandatoParaCobrar, type SuscripcionGuardada } from './gocardless.ts'
import type { Mes } from '../tarifa/precio.ts'
import type { Situacion } from '../tarifa/lista.ts'
import { loQueSeAprueba, type ReciboCalculado, type SinRecibo, type TodoDelMes } from './aprobacion.ts'

type Fila = Record<string, unknown>
const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100)
const filas = (x: unknown): Fila[] => (Array.isArray(x) ? (x as Fila[]) : [])

/** Los recibos de un mes de una empresa, calculados aquí con los datos que ve la persona. */
export function calcular(d: Fila, empresa: string, mes: Mes, anteriores: Map<string, ReciboAnterior>, fiscal: Fiscal, suscripciones: Map<string, SuscripcionGuardada[]>) {
  const { catalogo, asignaciones } = catalogoYAsignaciones({
    servicios: filas(d.servicios), precios: filas(d.precios), asignaciones: filas(d.asignaciones), niveles: filas(d.niveles),
    paquetes: filas(d.paquetes), lineasDePaquete: filas(d.lineas_de_paquete), ajustes: filas(d.ajustes).filter((a) => a.company_id === empresa),
    fiscal: d.fiscal,
  }, { conSueltos: true })
  const recibos: Fila[] = []
  const sinRecibo: Fila[] = []
  for (const c of filas(d.clientes)) {
    if (c.empresa_id !== empresa) continue
    // Solo los que pagan por domiciliación en GoCardless: es lo que se cobra aquí.
    if (c.forma_de_cobro !== 'gocardless' && !c.cliente_en_gocardless) continue
    const clienteId = String(c.cliente_id)
    const guardado = anteriores.get(clienteId) ?? null
    // nº 70 · Lo que GoCardless le cobra EN este mes: las mensuales, y la anual solo en su mes (no entre doce).
    const gcCliente = c.cliente_en_gocardless ? String(c.cliente_en_gocardless) : null
    const alMesGc = gcCliente ? gocardlessEnElMes(suscripciones.get(gcCliente) ?? [], mes) : null
    const anterior: ReciboAnterior | null = guardado ?? (alMesGc ? { mes: mesAnterior(mes), totalCent: alMesGc, lineas: [], deGoCardless: true } : null)
    // Regla de Julio (19/12/2026): si GoCardless le cobra este mes, se cobra aunque el CRM diga baja, «solo renta» o nada.
    const loCobraGc = gcCliente ? gocardlessLoCobra(suscripciones.get(gcCliente) ?? [], mes) : false
    const r = prepararRecibo({ catalogo, asignaciones, clienteId, empresaId: empresa, mes, situacionElDia1: (c.situacion as Situacion) ?? null, anterior, gocardlessLoCobra: loCobraGc })
    if (!r.hay) {
      // «No entran»: solo los que importan este mes (se cobraban o deberían cobrarse), no todas las bajas de siempre.
      const seCobraba = !!guardado || !!alMesGc
      const sinCuota = r.porque.startsWith('No tiene nada que cobrar')
      if (seCobraba || sinCuota) sinRecibo.push({ cliente_id: clienteId, cliente: String(c.cliente ?? ''), porque: sinCuota ? 'Activa en el CRM, pero sin cuota en Sumied.' : `${r.porque}.`, boton: sinCuota ? 'Ponerle la cuota' : 'Ver la ficha' })
      continue
    }
    const recibo: Recibo = r.recibo
    const mandato = mandatoParaCobrar((c.mandato as string | null) ?? null)
    if (!mandato.vale) recibo.parado.push(mandato.porque)
    let factura = null
    let cobrar: number | null = null
    if (!recibo.parado.length) {
      // C0 · Un recibo que no se puede facturar (p. ej. con la retención de la ficha, hasta el C5) se queda parado con su porqué.
      try {
        const fa = facturaDelRecibo(recibo, fiscal)
        factura = fa
        cobrar = fa.totalCent
      } catch (e) {
        recibo.parado.push(e instanceof Error ? e.message : String(e))
      }
      // nº 62 · Una cuota ajustada en un céntimo no es un cambio: el cliente paga lo mismo.
    }
    recibos.push({
      clave: claveDelRecibo(empresa, clienteId, mes), party_id: clienteId, lineas: recibo.lineas, total_cent: recibo.totalCent,
      anterior_cent: recibo.anteriorCent, anterior_de_gocardless: !!anterior?.deGoCardless, cambios: recibo.cambios, pide_clic: recibo.pideClic,
      parado: recibo.parado, factura, cobrar_cent: cobrar,
    })
  }
  return { recibos, sinRecibo }
}

/**
 * Los recibos del mes de una empresa con los datos que ve la persona: lo que prepara la nota y, con CUO2, lo que se aprueba. Una sola vara.
 */
// deno-lint-ignore no-explicit-any
export async function calcularDelMes(admin: any, persona: any, empresa: string, cuenta: string, mes: Mes) {
  const { data: d, error: e1 } = await persona.rpc('conta_pantalla_clientes', { p_cuenta: cuenta })
  if (e1) throw new Error(`No se han podido leer los clientes: ${e1.message}`)
  const { data: aj, error: e2 } = await admin.rpc('_conta_cobro_ajustes', { p_company: empresa })
  if (e2) throw new Error(`No se han podido leer los ajustes del cobro: ${e2.message}`)
  const a = aj as Fila
  const fiscal: Fiscal = { ivaPct: Number(a.iva_pct), retencionPct: Number(a.retencion_pct), preciosConIva: a.precios_con_iva !== false }
  const { data: antes, error: e3 } = await admin.from('conta_recibo').select('party_id, mes, total_cent, lineas').eq('company_id', empresa).eq('mes', mesAnterior(mes))
  if (e3) throw new Error(`No se han podido leer los recibos del mes anterior: ${e3.message}`)
  const anteriores = new Map<string, ReciboAnterior>((antes ?? []).map((r: Fila): [string, ReciboAnterior] => [String(r.party_id), { mes: String(r.mes), totalCent: Number(r.total_cent), lineas: (r.lineas as LineaDeRecibo[]) ?? [] }]))
  // GC1 · También las pausadas: si la pausa la puso Sumied (C4), GoCardless sigue siendo quien cobra a ese cliente.
  const { data: subs, error: e4 } = await admin.from('conta_gc_suscripcion').select('gc_id, gc_cliente_id, importe, intervalo, cada, estado, inicio, proximo_cobro_fecha')
    .eq('company_id', empresa).eq('account_id', cuenta).in('estado', ['active', 'paused'])
  if (e4) throw new Error(`No se han podido leer las suscripciones de GoCardless: ${e4.message}`)
  const pausadas = ((subs ?? []) as Fila[]).filter((x) => x.estado === 'paused' && x.gc_id).map((x) => String(x.gc_id))
  let porSumied: Record<string, { accion?: string; estado?: string }> = {}
  if (pausadas.length) {
    const { data: u, error: eU } = await admin.rpc('conta_cobro_pausa_ultimo', { p_company: empresa, p_subs: pausadas })
    if (eU) throw new Error(`No se ha podido leer qué pausó Sumied: ${eU.message}`)
    porSumied = (u ?? {}) as typeof porSumied
  }
  const suscripciones = new Map<string, SuscripcionGuardada[]>()
  for (const x of (subs ?? []) as Fila[]) {
    if (!x.gc_cliente_id) continue
    const k = String(x.gc_cliente_id)
    suscripciones.set(k, [...(suscripciones.get(k) ?? []), { importeCent: cent(x.importe), intervalo: String(x.intervalo ?? ''), cada: Number(x.cada ?? 1), estado: String(x.estado ?? ''), proximoCobro: (x.proximo_cobro_fecha as string | null) ?? null, inicio: (x.inicio as string | null) ?? null,
      pausadaPorSumied: x.estado === 'paused' && porSumied[String(x.gc_id)]?.accion === 'pausar' && porSumied[String(x.gc_id)]?.estado === 'hecha' }])
  }
  // C0 · Lo fiscal del cobro (tarifas sin IVA: base + IVA − la retención de la ficha), el mismo que ve la pantalla.
  const { data: fis, error: e5 } = await admin.rpc('_conta_fiscal_del_cobro', { p_cuenta: cuenta })
  if (e5) throw new Error(`No se ha podido leer lo fiscal del cobro: ${e5.message}`)
  const { recibos, sinRecibo } = calcular({ ...((d ?? {}) as Fila), fiscal: fis }, empresa, mes, anteriores, fiscal, suscripciones)
  const clientes = filas((d as Fila | null)?.clientes).filter((c) => c.empresa_id === empresa)
    .map((c) => ({ id: String(c.cliente_id), nombre: String(c.cliente ?? '') }))
  return { recibos, sinRecibo, clientes }
}

/**
 * CUO4 · Todo lo que se cobra en el mes (cuotas, cargos sueltos de GoCardless y trabajos extra), por cliente: los recibos con la vara de la nota
 * y los cargos con la de la base (conta_cobro_todo_del_mes), que es la misma con la que _conta_cuota_aprobar lo vuelve a comprobar.
 */
// deno-lint-ignore no-explicit-any
export async function datosDelMes(admin: any, persona: any, empresa: string, cuenta: string, mes: Mes) {
  const { recibos, sinRecibo, clientes } = await calcularDelMes(admin, persona, empresa, cuenta, mes)
  const { data, error } = await admin.rpc('conta_cobro_todo_del_mes', { p_company: empresa, p_mes: mes })
  if (error) throw new Error(`No se ha podido leer todo lo que se cobra en el mes: ${error.message}`)
  return { recibos, sinRecibo, clientes, todo: data as TodoDelMes }
}

// deno-lint-ignore no-explicit-any
export async function todoLoQueSeAprueba(admin: any, persona: any, empresa: string, cuenta: string, mes: Mes) {
  const { recibos, sinRecibo, clientes, todo } = await datosDelMes(admin, persona, empresa, cuenta, mes)
  return loQueSeAprueba(mes, recibos as unknown as ReciboCalculado[], sinRecibo as unknown as SinRecibo[], clientes, todo)
}
