// supabase/functions/_shared/conector/consultar.ts
//
// IAN4 · Las consultas de Sumied sobre un cliente y sobre quién debe, con la sesión de la persona. Las usan el conector de la IA de cada
// usuario (conta-conector) y los agentes de dentro de Sumied (conta-agentes): las dos contestan con las mismas cuentas.
import { cuotasDeLaBase, leerExtrasDesglose, pagadasOtraViaDe, SIN_EXTRAS, type ExtrasDesglose, type LectorBd } from '../cobros/desgloseCarta.ts'
import { clasificar } from '../cobros/impagados.ts'
import type { DatosFirma } from '../crm/firma.ts'
import type { MaterialFicha } from '../crm/resumenFicha.ts'
import { hoyMadrid } from '../despacho.ts'
import { textoCorreo, type EmpresaCorreo, type MaterialCorreo } from './correoCobro.ts'
import { leerFacturas, pedidoDe, textoFacturas, type BdTablas } from './facturas.ts'
import type { IdConsulta, Resultado } from './mcp.ts'
import { textoBusqueda, textoDeuda, textoDeudores, textoError, textoFicha, type Busqueda, type Deudores, type EmpresaQueCobra } from './respuestas.ts'

/** Lo justo del cliente de Supabase, para no atarse a su versión. */
export interface ClienteBd {
  rpc(nombre: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>
}

/** Los conceptos de los recibos y cómo se pagó. Si a la persona no se le deja leerlos, las cifras salen igual, sin ese detalle. */
async function detalleDe(bd: ClienteBd, e: EmpresaQueCobra, party: string): Promise<ExtrasDesglose> {
  try {
    const { cuotas, sinCuota } = cuotasDeLaBase(e.cuotas, e.cobros_sin_cuota)
    return await leerExtrasDesglose(bd as unknown as LectorBd, e.company_id, party, pagadasOtraViaDe(clasificar(cuotas, sinCuota, e.hoy), party))
  } catch (x) {
    console.warn('[consultas] sin detalle de los recibos:', x instanceof Error ? x.message : String(x))
    return SIN_EXTRAS
  }
}

interface Filtro extends PromiseLike<{ data: unknown; error: { message: string } | null }> {
  select(c: string): Filtro; eq(c: string, v: unknown): Filtro; is(c: string, v: null): Filtro; in(c: string, v: string[]): Filtro; gte(c: string, v: string): Filtro; order(c: string): Filtro
}

/**
 * TE3e · Cómo se cobra cada trabajo extra que el correo no pide: con la cuota, aparte o por enlace. Mismas filas que manda
 * conta_cobro_conector_correo, releídas con la forma y el medio. Si no se pueden leer, se quedan las que venían.
 */
async function extrasConForma(bd: ClienteBd, cuenta: string, empresa: string, party: string, hoy: string, deLaBase: EmpresaCorreo['extras']): Promise<EmpresaCorreo['extras']> {
  if (!deLaBase.length) return deLaBase
  try {
    const { data, error } = await (bd as unknown as { from: (t: string) => Filtro }).from('conta_cargo_extra').select('concepto, mes, total_cent, forma, medio')
      .eq('account_id', cuenta).eq('company_id', empresa).eq('party_id', party).is('anulado_at', null).is('pausado_at', null)
      .in('estado_aprobacion', ['no_hace_falta', 'aprobado']).gte('mes', hoy.slice(0, 7)).order('mes').order('creado_at').order('id')
    if (error) throw new Error(error.message)
    return ((data ?? []) as { concepto: string; mes: string; total_cent: number; forma: string | null; medio: string | null }[])
      .map((x) => ({ concepto: x.concepto, mes: x.mes, cent: x.total_cent, como: x.medio === 'enlace' ? 'enlace' as const : x.forma === 'aparte' ? 'aparte' as const : null }))
  } catch (x) {
    console.warn('[consultas] sin la forma de los trabajos extra:', x instanceof Error ? x.message : String(x))
    return deLaBase
  }
}

/** Contesta una consulta con la sesión de la persona (`bd`): su RLS, su permiso y el despacho que tiene abierto. */
export async function consultarSumied(bd: ClienteBd, q: { cuenta: string; despacho: string }, consulta: IdConsulta, valor: string, args: Record<string, unknown> = {}): Promise<Resultado & { filas?: number }> {
  const hoy = hoyMadrid()
  if (consulta === 'buscar_cliente') {
    const { data, error } = await bd.rpc('conta_crm_conector_buscar', { p_cuenta: q.cuenta, p_texto: valor })
    if (error) return { texto: textoError(error, q.despacho), error: true }
    return { texto: textoBusqueda(data as Busqueda, valor), filas: (data as Busqueda).clientes.length }
  }
  if (consulta === 'ver_ficha') {
    const { data, error } = await bd.rpc('conta_crm_conector_ficha', { p_cuenta: q.cuenta, p_party: valor })
    if (error) return { texto: textoError(error, q.despacho), error: true }
    return { texto: textoFicha(data as MaterialFicha, hoy), filas: (data as MaterialFicha).filas.length }
  }
  if (consulta === 'ver_quien_debe') {
    const { data, error } = await bd.rpc('conta_cobro_conector_deudores', { p_cuenta: q.cuenta, p_persona: valor || null })
    if (error) return { texto: textoError(error, q.despacho), error: true }
    return { texto: textoDeudores(data as Deudores, valor, hoy), filas: (data as Deudores).empresas.reduce((n, e) => n + e.cuotas.length, 0) }
  }
  if (consulta === 'correo_cobro_pendiente') {
    const [{ data, error }, firma] = await Promise.all([
      bd.rpc('conta_cobro_conector_correo', { p_cuenta: q.cuenta, p_party: valor }),
      bd.rpc('conta_crm_canal_firma_leer', { p_cuenta: q.cuenta }),
    ])
    if (error) return { texto: textoError(error, q.despacho), error: true }
    // Sin permiso para leer la firma, el correo sale igual y dice que falta.
    if (firma.error) console.warn('[consultas] sin firma:', firma.error.message)
    const m = data as MaterialCorreo
    await Promise.all(m.empresas.map(async (e) => { e.extras = await extrasConForma(bd, q.cuenta, e.company_id, valor, hoy, e.extras) }))
    const extras = new Map(await Promise.all(m.empresas.map(async (e) => [e.company_id, await detalleDe(bd, e, valor)] as const)))
    return { texto: textoCorreo(m, valor, extras, (firma.data ?? null) as DatosFirma | null, hoy), filas: m.empresas.length }
  }
  if (consulta === 'ver_facturas') {
    const p = pedidoDe(args, hoy)
    if (typeof p === 'string') return { texto: p, error: true }
    try {
      const r = await leerFacturas(bd as unknown as BdTablas, q.cuenta, valor, p)
      if (typeof r === 'string') return { texto: r, error: true }
      return { texto: textoFacturas(r.cliente, p, r.facturas, r.sinFecha, hoy), filas: r.facturas.length }
    } catch (x) {
      console.error('[consultas] facturas:', (x as { message?: string })?.message ?? String(x))
      return { texto: textoError(x as { code?: string; message?: string }, q.despacho), error: true }
    }
  }
  const { data, error } = await bd.rpc('conta_cobro_conector_deuda', { p_cuenta: q.cuenta, p_party: valor })
  if (error) return { texto: textoError(error, q.despacho), error: true }
  const { cliente, empresas } = data as { cliente: string; empresas: EmpresaQueCobra[] }
  const conExtras = await Promise.all(empresas.map(async (e) => ({ e, extras: await detalleDe(bd, e, valor) })))
  return { texto: textoDeuda(cliente, valor, conExtras, hoy), filas: empresas.reduce((n, e) => n + e.cuotas.length, 0) }
}
