// src/modules/conta/crm/plantillas/trabajo/api.ts
//
// TRR1 · Lo que la pantalla pide a la base. Todo por funciones que comprueban la cuenta y que quien llama es administrador o encargado.
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import { anadirDeSerie } from '@/modules/conta/crm/plantillas/api'
import { CATALOGO } from '@/modules/conta/crm/plantillas/catalogo'
import { limpia, type Creadas, type Datos, type Modo, type PorPoner, type Regla } from '@/modules/conta/crm/plantillas/trabajo/modelo'

async function pedir<T>(funcion: string, args: Record<string, unknown>): Promise<T> {
  try { return await rpc<T>(funcion, args) }
  catch (e) { throw new Error(String((e as Error)?.message ?? e).replace(`${funcion}: `, ''), { cause: e }) }
}

export const leerTrabajos = (cuenta: string) => pedir<Datos>('conta_crm_trabajos', { p_cuenta: cuenta, p_dias: 45 })
export const guardarTrabajo = (cuenta: string, id: string | null, r: Regla) => pedir<string>('conta_crm_trabajo_guardar', { p_cuenta: cuenta, p_id: id, p_datos: limpia(r) })
export const ponerModo = (cuenta: string, id: string, modo: Modo | 'quitar') => pedir<void>('conta_crm_trabajo_modo', { p_cuenta: cuenta, p_id: id, p_modo: modo })
export const apartarCliente = (cuenta: string, id: string, party: string, fuera: boolean) =>
  pedir<void>('conta_crm_trabajo_cliente', { p_cuenta: cuenta, p_id: id, p_party: party, p_fuera: fuera })
export const crearTareas = (cuenta: string, id: string, claves: { party_id: string; clave: string }[]) =>
  pedir<Creadas>('conta_crm_trabajo_crear', { p_cuenta: cuenta, p_trabajo: id, p_claves: claves })
export const deshacer = (cuenta: string, lote: string) => pedir<{ quitadas: number; siguen: number }>('conta_crm_trabajo_deshacer', { p_cuenta: cuenta, p_lote: lote })

export interface PlantillaElegible { id: string; nombre: string }
export async function leerPlantillas(cuenta: string): Promise<PlantillaElegible[]> {
  const { data, error } = await tabla('conta_crm_tarea_plantilla').select('id, nombre').eq('account_id', cuenta).is('archivado_at', null).order('nombre')
  if (error) throw new Error(mensaje('No se pudieron leer las plantillas', error))
  return (data ?? []) as unknown as PlantillaElegible[]
}

/** Pone los habituales: añade la plantilla de serie que falte y la deja en «Me lo propone». Devuelve cuántos ha puesto y los que no. */
export async function ponerHabituales(cuenta: string, cuales: readonly PorPoner[]): Promise<{ puestos: number; no: string[] }> {
  const nombres = new Set(cuales.map((c) => c.nombre))
  await anadirDeSerie(cuenta, CATALOGO.filter((d) => nombres.has(d.nombre)))
  const ps = await leerPlantillas(cuenta), no: string[] = []
  for (const c of cuales) {
    const p = ps.find((x) => x.nombre === c.nombre)
    if (!p) { no.push(`${c.nombre} (su plantilla está archivada)`); continue }
    try { await guardarTrabajo(cuenta, null, { ...c.regla, plantilla_id: p.id }) } catch (e) { no.push(`${c.nombre} (${(e as Error).message})`) }
  }
  return { puestos: cuales.length - no.length, no }
}
