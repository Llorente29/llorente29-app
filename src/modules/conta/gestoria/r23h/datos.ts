// src/modules/conta/gestoria/r23h/datos.ts
//
// R23h · Lo que «Datos de los clientes» lee y escribe: las funciones de la 0701 (conta_clientes_datos y
// conta_cliente_dato_guardar), las de «Aplicar los que se arreglan solos» en segundo plano de la 20261130T1700 (R23h2:
// conta_clientes_datos_aplicar_pedir, _avance y _seguir), la búsqueda de CartoCiudad (conta-cp-buscar) y «Juntar con…» (R23m,
// la 20261130T2200: conta_cliente_juntar_buscar, _ver, conta_cliente_juntar y _deshacer). Regla 40: los nombres, comprobados
// contra la 0701, la 1700 y la 2200.

import { supabase } from '@/lib/supabase'
import { hayBase, rpc } from '@/modules/conta/services/bd'
import type { AvanceAplicar, Campo, DatosClientes } from './modelo'
import type { Candidata, Junta } from './juntar'

type Fila = Record<string, unknown>

export async function leerDatosClientes(empresa: string): Promise<DatosClientes> {
  const r = await rpc<DatosClientes | null>('conta_clientes_datos', { p_company: empresa })
  if (!r) throw new Error('No se han podido leer los datos de los clientes.')
  return r
}

/** «Aplicar los que se arreglan solos», con el número que vio la persona: lo PIDE (la base lo escribe en segundo plano,
 *  por tandas) y devuelve cómo va. */
export async function pedirAplicar(empresa: string, esperados: number): Promise<AvanceAplicar> {
  const r = await rpc<AvanceAplicar | null>('conta_clientes_datos_aplicar_pedir', { p_company: empresa, p_esperados: esperados })
  if (!r) throw new Error('No se ha podido pedir.')
  return r
}

/** Cómo va lo pedido (o «nada»). */
export async function leerAvanceAplicar(empresa: string): Promise<AvanceAplicar> {
  return (await rpc<AvanceAplicar | null>('conta_clientes_datos_aplicar_avance', { p_company: empresa })) ?? { estado: 'nada' }
}

/** «Seguir aplicando»: retoma lo que se paró, desde donde iba. */
export async function seguirAplicando(empresa: string): Promise<AvanceAplicar> {
  const r = await rpc<AvanceAplicar | null>('conta_clientes_datos_aplicar_seguir', { p_company: empresa })
  if (!r) throw new Error('No se ha podido seguir.')
  return r
}

/** Un dato elegido (con su fuente) o escrito (sin fuente) por QBO. */
export async function guardarDato(empresa: string, cliente: string, campo: Campo, valor: string, fuente: string | null): Promise<string> {
  const r = await rpc<Fila>('conta_cliente_dato_guardar', { p_company: empresa, p_party: cliente, p_campo: campo, p_valor: valor, p_fuente: fuente })
  return String(r?.frase ?? 'Guardado en la ficha.')
}

/** Pregunta a CartoCiudad (desde el servidor) el código postal de los clientes con calle y sin código postal. */
export async function buscarCodigosPostales(empresa: string): Promise<{ frase: string; quedan: number }> {
  hayBase()
  const { data, error } = await supabase!.functions.invoke('conta-cp-buscar', { body: { company_id: empresa } })
  if (!error) return { frase: String((data as Fila | null)?.frase ?? 'Buscado.'), quedan: Number((data as Fila | null)?.quedan ?? 0) }
  const ctx = (error as { context?: Response }).context
  const cuerpo = ctx && typeof ctx.json === 'function' ? await ctx.clone().json().catch(() => null) as Fila | null : null
  throw new Error(typeof cuerpo?.error === 'string' ? cuerpo.error : ctx?.status === 404 ? 'La búsqueda en CartoCiudad aún no está publicada en este entorno.' : error.message)
}

// R23m · «Juntar con…».
/** Las fichas que pueden ser el mismo cliente (o las que coinciden con lo escrito). */
export async function buscarParaJuntar(empresa: string, cliente: string, texto: string | null): Promise<Candidata[]> {
  return (await rpc<Candidata[] | null>('conta_cliente_juntar_buscar', { p_company: empresa, p_party: cliente, p_texto: texto })) ?? []
}
/** Lo que pasaría al juntarlas, sin que pase. */
export async function verJuntar(empresa: string, cliente: string, otra: string): Promise<Junta> {
  const r = await rpc<Junta | null>('conta_cliente_juntar_ver', { p_company: empresa, p_party: cliente, p_otra: otra })
  if (!r) throw new Error('No se ha podido mirar.')
  return r
}
export async function juntarFichas(empresa: string, cliente: string, otra: string): Promise<Junta> {
  const r = await rpc<Junta | null>('conta_cliente_juntar', { p_company: empresa, p_party: cliente, p_otra: otra })
  if (!r) throw new Error('No se han juntado.')
  return r
}
export async function deshacerJunta(union: string): Promise<string> {
  const r = await rpc<Fila>('conta_cliente_juntar_deshacer', { p_union: union })
  return String(r?.frase ?? 'Deshecho.')
}
