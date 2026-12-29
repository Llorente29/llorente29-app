// supabase/functions/_shared/cobros/situacionRecibo.ts
//
// SUS5 (29/12) · Lo que lleva el correo de un aviso además del texto, leído de la base: la cara de la empresa (plantilla, color,
// logo y si los avisos se reparten) y la situación de la cuenta del cliente, recibo a recibo (CS1). Un solo sitio para el envío a
// mano (conta-recobro-enviar) y el automático (conta-recobro-auto), que antes salía sin la tabla y con otro logo.

import { clasificar } from './impagados.ts'
import { hoyEnMadrid, plantillaDe } from './plantillaAviso.ts'
import { recargoDevuelto } from './recobro.ts'
import { logoDeLaFirma, type DecoradoEmpresa, type LogoAviso } from './avisoCorreo.ts'
import { cuotasDeLaBase, desgloseDelCliente, leerExtrasDesglose, pagadasOtraViaDe, type Desglose, type LectorBd } from './desgloseCarta.ts'

type Fila = Record<string, unknown>
type Una = PromiseLike<{ data: Fila | null; error: { message: string } | null }>
/** Lo justo del cliente de Supabase (así las unitarias le pasan uno de mentira). */
export interface BdAviso {
  from(t: string): { select(c: string): { eq(c: string, v: string): { maybeSingle(): Una } } }
  rpc(f: string, a: Fila): PromiseLike<{ data: unknown; error: { message: string } | null }>
  storage: { from(b: string): { download(r: string): PromiseLike<{ data: Blob | null; error: { message: string } | null }> } }
}

async function una(bd: BdAviso, tabla: string, columnas: string, por: string, valor: string): Promise<Fila | null> {
  const { data, error } = await bd.from(tabla).select(columnas).eq(por, valor).maybeSingle()
  if (error) throw new Error(error.message)
  return data
}

/** La plantilla, el color y el logo de la empresa: primero el logo de la firma del envío (conta_envio_firma); si no hay, el de Ajustes. */
export async function decoradoDeLaEmpresa(bd: BdAviso, empresa: string): Promise<DecoradoEmpresa> {
  const emp = await una(bd, 'company', 'color, logo_path', 'id', empresa)
  // La fila entera: si la vuelta atrás quita `repartir`, los avisos siguen saliendo.
  const aj = await una(bd, 'conta_recobro_ajuste', '*', 'company_id', empresa)
  let logo: LogoAviso | null = logoDeLaFirma(await una(bd, 'conta_envio_firma', 'activa, logo_tipo, logo_b64', 'company_id', empresa))
  const ruta = typeof emp?.logo_path === 'string' ? emp.logo_path : ''
  if (!logo && ruta) {
    const { data: b, error } = await bd.storage.from('company-logos').download(ruta)
    if (error || !b) throw new Error(`no se ha podido bajar el logo de la empresa${error ? `: ${error.message}` : ''}`)
    const tipo = b.type || (/\.jpe?g$/i.test(ruta) ? 'image/jpeg' : 'image/png')
    logo = { bytes: new Uint8Array(await b.arrayBuffer()), tipo }
  }
  return { plantilla: plantillaDe(aj?.plantilla), colorEmpresa: typeof emp?.color === 'string' ? emp.color : null, logo, repartir: aj?.repartir === true }
}

/**
 * CS1 · La situación de la cuenta del cliente del recibo, con el mismo motor que la pantalla. Null: el recibo no tiene cliente.
 * Nombres dentro de cadena comprobados contra producción (regla 40): conta_recibo_control (id, party_id) y
 * conta_impagados(p_company, p_hoy), que también deja leer al servicio.
 */
export async function situacionDelRecibo(bd: BdAviso, e: { recibo: string; company_id: string }): Promise<Desglose | null> {
  const rec = await una(bd, 'conta_recibo_control', 'party_id', 'id', e.recibo)
  const party = typeof rec?.party_id === 'string' ? rec.party_id : null
  if (!party) return null
  const { data: imp, error } = await bd.rpc('conta_impagados', { p_company: e.company_id, p_hoy: null })
  if (error) throw new Error(error.message)
  const b = (imp ?? {}) as { hoy?: string; cuotas?: Fila[]; cobros_sin_cuota?: Fila[]; ajustes?: { recargo_cent?: number | null } }
  const { cuotas, sinCuota } = cuotasDeLaBase(b.cuotas ?? [], b.cobros_sin_cuota ?? [])
  const cs = clasificar(cuotas, sinCuota, b.hoy ?? hoyEnMadrid(), recargoDevuelto(b.ajustes?.recargo_cent).totalCent)
  return desgloseDelCliente(cs, party, await leerExtrasDesglose(bd as unknown as LectorBd, e.company_id, party, pagadasOtraViaDe(cs, party)))
}
