// src/modules/conta/services/relacionService.ts
//
// R23f · «Cobros y facturas del mes»: leer la relación (conta_qbo_relacion_del_mes, la 1600: solo lee) y guardarla con su
// fecha (conta_qbo_relacion_guardar: solo si cuadra; lo guardado no se cambia). Y la última guardada del mes.

import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import { relacionDe, type Relacion } from '@/modules/conta/gestoria/r23/relacion'
import type { FacturaCegidNombre } from '@/modules/conta/gestoria/r23n/resumen'

/** La relación de cobros y facturas de un mes (AAAA-MM). */
export async function leerRelacion(empresa: string, mes: string): Promise<Relacion> {
  return relacionDe(await rpc<unknown>('conta_qbo_relacion_del_mes', { p_company: empresa, p_mes: `${mes}-01` }))
}

/** «Guardar la relación con su fecha». Devuelve la frase de la base; si no cuadra, lanza con el porqué. */
export async function guardarRelacion(empresa: string, mes: string): Promise<string> {
  const r = await rpc<{ frase?: string } | null>('conta_qbo_relacion_guardar', { p_company: empresa, p_mes: `${mes}-01` })
  return String(r?.frase ?? 'Guardada.')
}

/** La última relación guardada del mes: quién y cuándo (o null). */
export async function leerUltimaGuardada(empresa: string, mes: string): Promise<{ quien: string | null; at: string } | null> {
  const r = await tabla('conta_qbo_relacion_guardada').select('quien, at').eq('company_id', empresa).eq('mes', `${mes}-01`).order('at', { ascending: false }).limit(1).maybeSingle()
  if (r.error) throw new Error(mensaje('No se ha podido leer la relación guardada', r.error))
  const x = r.data as { quien: string | null; at: string } | null
  return x ? { quien: x.quien ?? null, at: String(x.at) } : null
}

/**
 * R23p · De quién son las facturas de Cegid que se pagan este mes («2026/1/2745» o «1/2745»): su código de cliente, el nombre
 * de su ficha de Sumied (conta_cobro_cliente → party) y su nombre fiscal de Cegid. Por su número entero y por el corto.
 */
export async function leerNombresFacturasCegid(empresa: string, numeros: readonly string[]): Promise<Map<string, FacturaCegidNombre>> {
  const pedidas = [...new Set(numeros)].map((n) => /^(?:(\d{4})\/)?([^/]+)\/(\d+)$/.exec(n)).filter((m): m is RegExpExecArray => !!m)
  const out = new Map<string, FacturaCegidNombre>()
  if (!pedidas.length) return out
  const f = await tabla('conta_cegid_factura').select('ejercicio, serie, codigo, cliente, nombre_fiscal').eq('company_id', empresa)
    .in('codigo', [...new Set(pedidas.map((m) => Number(m[3])))])
  if (f.error) throw new Error(mensaje('No se han podido leer las facturas de Cegid', f.error))
  const filas = (f.data ?? []) as { ejercicio: number; serie: string; codigo: number; cliente: number | null; nombre_fiscal: string | null }[]
  const clientes = [...new Set(filas.map((x) => x.cliente).filter((x): x is number => x != null))]
  const fichas = new Map<number, string>()
  if (clientes.length) {
    const c = await tabla('conta_cobro_cliente').select('codigo_cliente, party_id').eq('company_id', empresa).in('codigo_cliente', clientes)
    if (c.error) throw new Error(mensaje('No se han podido leer las fichas de los clientes', c.error))
    const cc = (c.data ?? []) as { codigo_cliente: number; party_id: string }[]
    if (cc.length) {
      const p = await tabla('party').select('id, name').in('id', [...new Set(cc.map((x) => x.party_id))])
      if (p.error) throw new Error(mensaje('No se han podido leer las fichas de los clientes', p.error))
      const nombres = new Map(((p.data ?? []) as { id: string; name: string | null }[]).map((x) => [x.id, x.name]))
      for (const x of cc) { const n = nombres.get(x.party_id); if (n && !fichas.has(x.codigo_cliente)) fichas.set(x.codigo_cliente, n) }
    }
  }
  for (const m of pedidas) {
    // Sin ejercicio («1/2745»), el más reciente: como la base (conta_qbo_relacion_del_mes).
    const x = filas.filter((y) => y.serie === m[2] && y.codigo === Number(m[3]) && (!m[1] || y.ejercicio === Number(m[1]))).sort((a, b) => b.ejercicio - a.ejercicio)[0]
    if (x) out.set(m[0], { cliente: x.cliente, nombreFicha: x.cliente != null ? fichas.get(x.cliente) ?? null : null, nombreFiscal: x.nombre_fiscal })
  }
  return out
}
