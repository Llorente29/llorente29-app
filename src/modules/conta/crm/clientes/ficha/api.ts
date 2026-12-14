// src/modules/conta/crm/clientes/ficha/api.ts
//
// CRM23 · Las lecturas de la ficha 360. Todo con RLS (la gente de la cuenta) y SIEMPRE con el account_id (regla 9).
// Solo se lee: nada se escribe, ni en Sumied ni en Bitrix24. Nombres de tablas y columnas comprobados contra
// information_schema y pg_constraint el 14/12 (regla 40): conta_crm_cliente_estado, conta_crm_fuente, conta_crm_duplicado,
// conta_crm_registro (con embudo_id → conta_crm_embudo y paso_id → conta_crm_paso), conta_crm_actividad, conta_crm_tarea.
import { mensaje, tabla } from '@/modules/conta/services/bd'
import {
  claveDeRegistro,
  type FilaActividad, type FilaDuplicado, type FilaEstado360, type FilaFuente, type FilaParty, type FilaRegistro, type FilaTarea,
} from '@/modules/conta/crm/clientes/ficha/modelo'

/** Cuántos momentos de la línea de tiempo se traen de una vez (la pantalla dice cuántos hay en total). */
export const MOMENTOS = 200
const TROZO = 150

export interface DatosFicha360 {
  party: FilaParty | null
  estado: FilaEstado360 | null
  fuentes: FilaFuente[]
  duplicados: FilaDuplicado[]
  nombres: Map<string, string>
  registros: FilaRegistro[]
  actividad: FilaActividad[]
  actividadTotal: number
  tareas: FilaTarea[]
}

const trozos = <T,>(xs: T[], n: number): T[][] => { const f: T[][] = []; for (let i = 0; i < xs.length; i += n) f.push(xs.slice(i, i + n)); return f }

function hecho<T>(r: { data: unknown; error: { message: string; code?: string; details?: string; hint?: string } | null }, que: string): T {
  if (r.error) throw new Error(mensaje(`No se ha podido leer ${que}`, r.error))
  return r.data as T
}

export async function leerFicha360(cuenta: string, partyId: string): Promise<DatosFicha360> {
  const [p, e, f, d] = await Promise.all([
    tabla('party').select('id, name, tax_id, archived_at, created_at, source').eq('account_id', cuenta).eq('id', partyId).maybeSingle(),
    tabla('conta_crm_cliente_estado').select('party_id, estado, estimado, revisar, porque, cobro_al_mes, solo_renta, solo_renta_porque, fuentes, calculado_at')
      .eq('account_id', cuenta).eq('party_id', partyId).maybeSingle(),
    tabla('conta_crm_fuente').select('tipo, externo_id, nombre, nif, correo, telefono, url, como, visto_at, creado_externo, borrado_externo_at')
      .eq('account_id', cuenta).eq('party_id', partyId).order('tipo').order('externo_id').limit(1000),
    tabla('conta_crm_duplicado').select('id, clase, a_party, b_party, motivo, papel')
      .eq('account_id', cuenta).eq('estado', 'abierta').is('ya_no_at', null).or(`a_party.eq.${partyId},b_party.eq.${partyId}`).limit(200),
  ])
  const party = hecho<FilaParty | null>(p, 'el cliente')
  const estado = hecho<FilaEstado360 | null>(e, 'su estado')
  const fuentes = hecho<FilaFuente[]>(f, 'sus fichas en el CRM') ?? []
  const duplicados = hecho<FilaDuplicado[]>(d, 'sus relaciones') ?? []

  // Los nombres de las otras fichas de cliente con las que se relaciona.
  const otras = [...new Set(duplicados.flatMap((x) => [x.a_party, x.b_party]).filter((x): x is string => !!x && x !== partyId))]
  const nombres = new Map<string, string>()
  if (otras.length) {
    const r = await tabla('party').select('id, name').eq('account_id', cuenta).in('id', otras)
    for (const x of hecho<{ id: string; name: string | null }[]>(r, 'los nombres de sus relaciones') ?? []) nombres.set(x.id, x.name?.trim() || 'Sin nombre')
  }

  // Sus fichas en embudos: las copiadas del CRM externo (por su «tipo:id») y las de Sumied con su party_id.
  const claves = fuentes.map(claveDeRegistro)
  const SEL = 'id, externo_id, externo_url, titulo, importe, paso_desde, creado_at, archivado_at, embudo:embudo_id(nombre), paso:paso_id(nombre, orden, cierre)'
  const lecturas = [
    tabla('conta_crm_registro').select(SEL).eq('account_id', cuenta).eq('party_id', partyId).limit(500),
    ...trozos(claves, TROZO).map((t) => tabla('conta_crm_registro').select(SEL).eq('account_id', cuenta).in('externo_id', t).limit(TROZO)),
  ]
  const registros = new Map<string, FilaRegistro>()
  for (const r of await Promise.all(lecturas)) for (const x of hecho<FilaRegistro[]>(r, 'sus fichas en los embudos') ?? []) registros.set(x.id, x)
  const ids = [...registros.keys()]

  let actividad: FilaActividad[] = []
  let actividadTotal = 0
  let tareas: FilaTarea[] = []
  if (ids.length) {
    const partes = trozos(ids, TROZO)
    const [acts, tars] = await Promise.all([
      Promise.all(partes.map((t) => tabla('conta_crm_actividad').select('id, registro_id, tipo, origen, datos, at', { count: 'exact' })
        .eq('account_id', cuenta).in('registro_id', t).order('at', { ascending: false }).limit(MOMENTOS))),
      Promise.all(partes.map((t) => tabla('conta_crm_tarea').select('id, registro_id, titulo, vence_at, estado, hecha_at')
        .eq('account_id', cuenta).in('registro_id', t).is('archivado_at', null).order('creado_at', { ascending: false }).limit(500))),
    ])
    for (const r of acts) {
      actividad.push(...(hecho<FilaActividad[]>(r, 'su actividad') ?? []))
      actividadTotal += r.count ?? 0
    }
    actividad = actividad.sort((a, b) => b.at.localeCompare(a.at)).slice(0, MOMENTOS)
    for (const r of tars) tareas.push(...(hecho<FilaTarea[]>(r, 'sus tareas') ?? []))
    tareas = tareas.slice(0, 500)
  }
  return { party, estado, fuentes, duplicados, nombres, registros: [...registros.values()], actividad, actividadTotal, tareas }
}
