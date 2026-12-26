// src/modules/conta/crm/buscar/api.ts
//
// CRM14 · Lo que el buscador del CRM (Ctrl K) pregunta a la base. Cada grupo es una consulta suelta: si una falla, las
// demás salen y la que falla lo dice en su grupo (regla 8). Todas con `account_id` (regla 9) y con la RLS de quien busca.
//
// Regla 40: los nombres de tablas y columnas de aquí se comprobaron contra information_schema de producción el 13/12
// (conta_crm_registro, conta_crm_paso, conta_crm_embudo, conta_crm_objeto, conta_crm_canal_conversacion,
// conta_crm_tarea). Las fichas se buscan por `busca` (lower(unaccent(título, teléfono, correo, NIF)), con índice
// trigram, CRM01): lo escrito se pasa igual, en minúsculas y sin tildes.
import { limpia } from '@/modules/conta/crm/web/canales'
import { mensaje, tabla } from '@/modules/conta/services/bd'
import { leerTareas } from '@/modules/conta/crm/tareas/api'
import type { TareaFila } from '@/modules/conta/crm/tareas/modelo'
import type { Conversacion } from '@/modules/conta/crm/canal'
import { cifrasDeTelefono, paraBuscar, POR_GRUPO, signosSueltos } from '@/modules/conta/crm/buscar/modelo'

export interface FichaBuscada {
  id: string; titulo: string; importe: number | null; telefono: string | null; correo: string | null; nif: string | null
  responsable_id: string | null; objeto_id: string | null; embudo_id: string | null; paso_id: string | null
  externo_crm: string | null; externo_url: string | null; archivado_at: string | null; externo_borrado_at: string | null
  paso_desde: string | null; ultima_actividad_at: string | null; creado_at: string
}
const FICHA = 'id, titulo, importe, telefono, correo, nif, responsable_id, objeto_id, embudo_id, paso_id, externo_crm, externo_url, archivado_at, externo_borrado_at, paso_desde, ultima_actividad_at, creado_at'

/** Los nombres de pasos, embudos y tipos de ficha de la cuenta (pocos: se leen una vez y se guardan un rato). */
export interface Nombres {
  pasos: Map<string, { nombre: string; cierre: string | null; embudo_id: string }>
  embudos: Map<string, string>
  objetos: Map<string, string>
}

async function filas<T>(q: PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>, que: string): Promise<T[]> {
  const { data, error } = await q
  if (error) throw new Error(mensaje(`No he podido buscar ${que}`, error))
  return (data ?? []) as T[]
}

export async function leerNombres(cuenta: string): Promise<Nombres> {
  const [pasos, embudos, objetos] = await Promise.all([
    filas<{ id: string; nombre: string; cierre: string | null; embudo_id: string }>(tabla('conta_crm_paso').select('id, nombre, cierre, embudo_id').eq('account_id', cuenta), 'los pasos'),
    filas<{ id: string; nombre: string }>(tabla('conta_crm_embudo').select('id, nombre').eq('account_id', cuenta), 'los embudos'),
    filas<{ id: string; nombre: string }>(tabla('conta_crm_objeto').select('id, nombre').eq('account_id', cuenta), 'los tipos de ficha'),
  ])
  return {
    pasos: new Map(pasos.map((p) => [p.id, { nombre: p.nombre, cierre: p.cierre, embudo_id: p.embudo_id }])),
    embudos: new Map(embudos.map((e) => [e.id, e.nombre])),
    objetos: new Map(objetos.map((o) => [o.id, o.nombre])),
  }
}

/** Fichas por título, teléfono, correo o NIF; las vivas primero y, dentro, las que se han movido hace menos. */
export async function buscarFichas(cuenta: string, texto: string): Promise<FichaBuscada[]> {
  const t = paraBuscar(texto)
  if (!t) return []
  const cifras = cifrasDeTelefono(texto)
  let q = tabla('conta_crm_registro').select(FICHA).eq('account_id', cuenta)
  q = cifras && cifras !== t ? q.or(`busca.ilike.*${t}*,busca.ilike.*${cifras}*`) : q.ilike('busca', `%${t}%`)
  return filas<FichaBuscada>(q.order('archivado_at', { ascending: true, nullsFirst: true })
    .order('externo_borrado_at', { ascending: true, nullsFirst: true })
    .order('ultima_actividad_at', { ascending: false, nullsFirst: false }).limit(POR_GRUPO), 'en las fichas')
}

/** Una ficha entera, para abrirla al lado (también la que se abre desde fuera del buscador). */
export async function leerFicha(cuenta: string, id: string): Promise<FichaBuscada | null> {
  const r = await filas<FichaBuscada>(tabla('conta_crm_registro').select(FICHA).eq('account_id', cuenta).eq('id', id).limit(1), 'la ficha')
  return r[0] ?? null
}

/** Conversaciones por el nombre, el contacto (teléfono o correo) o el cliente que ya existe. */
export async function buscarConversaciones(cuenta: string, texto: string): Promise<Conversacion[]> {
  const t = signosSueltos(texto)
  if (!t) return []
  const cifras = cifrasDeTelefono(texto)
  const ors = [`nombre.ilike.*${t}*`, `contacto.ilike.*${t}*`, `cliente_nombre.ilike.*${t}*`]
  if (cifras) ors.push(`contacto.ilike.*${cifras}*`)
  return (await filas<Conversacion>(tabla('conta_crm_canal_conversacion')
    .select('id, canal, contacto, nombre, registro_id, responsable, estado, ultima_entrada_at, ultima_salida_at, avisada_at, cliente_nombre')
    .eq('account_id', cuenta).or(ors.join(','))
    .order('ultima_entrada_at', { ascending: false, nullsFirst: false }).limit(POR_GRUPO), 'en las conversaciones')).map(limpia)
}

/** Tareas por su título: las abiertas primero (lo hace conta_crm_tareas), también las hechas, en gris. */
export async function buscarTareas(cuenta: string, texto: string): Promise<TareaFila[]> {
  const t = texto.trim()
  if (!t) return []
  return leerTareas(cuenta, 'todas', { texto: t, hechas: true }, POR_GRUPO)
}

/** Lo de una ficha para verla al lado: sus tareas abiertas y sus conversaciones. */
export async function tareasDeFicha(cuenta: string, ficha: string): Promise<TareaFila[]> {
  return leerTareas(cuenta, 'todas', { registro_id: ficha }, 50)
}
export async function conversacionesDeFicha(cuenta: string, ficha: string): Promise<Conversacion[]> {
  return (await filas<Conversacion>(tabla('conta_crm_canal_conversacion')
    .select('id, canal, contacto, nombre, registro_id, responsable, estado, ultima_entrada_at, ultima_salida_at, avisada_at, cliente_nombre')
    .eq('account_id', cuenta).eq('registro_id', ficha).order('ultima_entrada_at', { ascending: false, nullsFirst: false }).limit(20), 'las conversaciones de la ficha')).map(limpia)
}
