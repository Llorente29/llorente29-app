// src/modules/conta/crm/agentes/api.ts
//
// IAN4 · Lo que la pantalla de los agentes pide: si están encendidos, las preguntas de antes (cada persona, las suyas: RLS) y preguntar.
// Preguntar va con fetch y no con functions.invoke, para enseñar cada paso según llega.
import { supabase } from '@/lib/supabase'
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import type { Accion } from '../../../../../supabase/functions/_shared/agentes/acciones.ts'
import type { CaraPuesta } from '@/modules/conta/crm/agentes/caras'
import type { IdTrabajo, Modo, Modos } from '@/modules/conta/crm/agentes/trabajos'
import { leerSucesos, type PreguntaGuardada } from '@/modules/conta/crm/agentes/modelo'

export interface EstadoAgentes { activo: boolean; tope: number; gastado: number }
export const leerEstadoAgentes = (cuenta: string) => rpc<EstadoAgentes>('conta_crm_agente_estado', { p_cuenta: cuenta })

export interface CarasAgentes { puede: boolean; caras: CaraPuesta[] }
export const leerCaras = (cuenta: string) => rpc<CarasAgentes>('conta_crm_agente_caras', { p_cuenta: cuenta })
export async function ponerCara(cuenta: string, agente: string, c: Omit<CaraPuesta, 'agente'>): Promise<void> {
  try { await rpc<null>('conta_crm_agente_cara_poner', { p_cuenta: cuenta, p_agente: agente, p_nombre: c.nombre, p_frase: c.frase, p_avatar: c.avatar, p_foto: c.foto }) }
  catch (e) { throw new Error(e instanceof Error ? e.message.replace(/^conta_crm_agente_cara_poner: /, '') : 'No se ha podido guardar.', { cause: e }) }
}

/** CFG1 · Qué hace cada agente solo, qué pregunta y qué no hace, y el turno diario de lo que va solo. */
export interface TrabajosAgentes { puede: boolean; modos: Modos }
export const leerTrabajos = (cuenta: string) => rpc<TrabajosAgentes>('conta_crm_agente_trabajos', { p_cuenta: cuenta })
export async function ponerTrabajo(cuenta: string, trabajo: string, modo: Modo): Promise<void> {
  try { await rpc<null>('conta_crm_agente_trabajo_poner', { p_cuenta: cuenta, p_trabajo: trabajo, p_modo: modo }) } catch (e) { throw sinNombre(e) }
}
export const pedirTurno = (cuenta: string, trabajo: IdTrabajo, parte: string) => rpc<boolean>('conta_crm_agente_turno_pedir', { p_cuenta: cuenta, p_trabajo: trabajo, p_parte: parte })

export async function leerPreguntas(cuenta: string): Promise<PreguntaGuardada[]> {
  const { data, error } = await tabla('conta_crm_agente_pregunta').select('id, charla_id, agente, pregunta, respuesta, acciones, estado, creado_at')
    .eq('account_id', cuenta).order('creado_at', { ascending: false }).limit(60)
  if (error) throw new Error(mensaje('No se han podido leer tus preguntas de antes', error))
  return (data ?? []) as unknown as PreguntaGuardada[]
}

/** IAN6 · Hacer o descartar lo que el agente ha dejado preparado. Lo hace la persona, con sus permisos; dos veces no se puede. */
const sinNombre = (e: unknown) => new Error(e instanceof Error ? e.message.replace(/^conta_crm_\w+: /, '') : 'No se ha podido hacer.', { cause: e })
export async function hacerAccion(pregunta: string, n: number, datos: Partial<Record<'titulo' | 'detalle' | 'responsable_id' | 'vence' | 'texto', string>>): Promise<Accion> {
  try { return await rpc<Accion>('conta_crm_agente_accion_hacer', { p_pregunta: pregunta, p_n: n, p_datos: datos }) } catch (e) { throw sinNombre(e) }
}
export async function descartarAccion(pregunta: string, n: number): Promise<Accion> {
  try { return await rpc<Accion>('conta_crm_agente_accion_apuntar', { p_pregunta: pregunta, p_n: n, p_estado: 'descartada' }) } catch (e) { throw sinNombre(e) }
}

export interface Contestado { texto: string; id: string | null; acciones: Accion[] }
const SIN_CONTESTAR = 'Se ha cortado la conexión con el agente. Vuelve a probar.'

/** Pregunta y espera la respuesta entera. `alAvanzar` recibe lo que el agente va mirando. */
export async function preguntar(p: { cuenta: string; agente: string; charla: string; pregunta: string }, alAvanzar: (texto: string) => void): Promise<Contestado> {
  const { data } = await supabase!.auth.getSession()
  if (!data.session) throw new Error('Entra en Sumied para seguir.')
  let r: Response
  try {
    r = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/conta-agentes`, {
      method: 'POST', body: JSON.stringify(p),
      headers: { Authorization: `Bearer ${data.session.access_token}`, apikey: import.meta.env.VITE_SUPABASE_ANON_KEY as string, 'Content-Type': 'application/json' },
    })
  } catch { throw new Error('No hay conexión con Sumied. Vuelve a probar.') }
  if (!r.ok || !r.body) {
    const j = await r.json().catch(() => null) as { texto?: string } | null
    throw new Error(j?.texto ?? 'El agente no ha podido contestar ahora mismo. Vuelve a probar en un minuto.')
  }
  const lector = r.body.getReader(), letras = new TextDecoder()
  let resto = ''
  for (;;) {
    const { done, value } = await lector.read().catch(() => { throw new Error(SIN_CONTESTAR) })
    const x = leerSucesos(resto, done ? '\n' : letras.decode(value, { stream: true }))
    resto = x.resto
    for (const s of x.sucesos) {
      if (s.tipo === 'fin') return { texto: s.texto, id: s.id ?? null, acciones: s.id ? s.acciones ?? [] : [] }
      if (s.tipo === 'error') throw new Error(s.texto)
      alAvanzar(s.texto)
    }
    if (done) throw new Error(SIN_CONTESTAR)
  }
}
