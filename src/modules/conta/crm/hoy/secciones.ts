// src/modules/conta/crm/hoy/secciones.ts
//
// HOY2 (Julio, 26/12: «realmente lo útil, no todo como un cubo de basura, y pensando en el usuario que entra») · Lo que se decide para
// pintar Hoy, sin base ni navegador:
//   · la cola de modelo.ts partida en tres: lo de hoy, lo atrasado (aparte, para repasarlo) y las fichas sin siguiente paso;
//   · sin repetidos: una tarea «Contestar a…» y su mensaje son la misma cosa;
//   · cómo va cada persona, los plazos de los modelos y qué mensajes parecen no necesitar respuesta.
// Nada se esconde (regla 7): lo que sale de una lista está en otra, con su cifra.
import type { FilaBandeja } from '@/modules/conta/crm/canal'
import type { BaseFiscal } from '@/modules/conta/crm/agentes/parteFiscal'
import type { Area } from '@/modules/conta/crm/equipo/organigrama'
import type { Responsabilidad } from '@/modules/conta/crm/equipo/papeles'
import { diaMadrid, estaAbierta, type TareaFila } from '@/modules/conta/crm/tareas/modelo'
import { quienLleva } from '@/modules/conta/crm/bandejaModelo'
import { cola, dias, diasDesde, diaSiguiente, quienTarea, type FichaParada, type FilaHoy } from '@/modules/conta/crm/hoy/modelo'

const HORA = 3_600_000
/** Un mensaje que espera desde hace tres días ya no es de hoy: es atrasado (tres, para que un fin de semana no lo mande allí). */
export const HORAS_ATRASADO = 72
/** Más de dos meses: lo que casi seguro ya no vale (lo traído de Bitrix24 de hace años). Se repasa aparte. */
export const DIAS_MUY_ANTIGUO = 60

export interface Secciones { hoy: FilaHoy[]; atrasado: FilaHoy[]; parados: FilaHoy[] }

/** Desde cuándo está pendiente: cuándo venció la tarea o cuándo llegó el mensaje. */
export const desde = (f: FilaHoy): string | null => (f.clase === 'tarea' ? f.tarea?.vence_at : f.clase === 'mensaje' ? f.conversacion?.ultima_entrada_at : f.ficha?.parada_desde) ?? null

const esDeContestar = (t: TareaFila) => /^contestar a /i.test(t.titulo)

function atrasada(f: FilaHoy, ahora: Date): boolean {
  if (f.clase === 'tarea') return !!f.tarea?.vence_at && diaMadrid(new Date(f.tarea.vence_at)) < diaMadrid(ahora)
  return ahora.getTime() - Date.parse(f.conversacion?.ultima_entrada_at ?? '') >= HORAS_ATRASADO * HORA
}

/**
 * La cola partida. Los repetidos: si la conversación de una tarea espera respuesta en la misma lista,
 *   · y la tarea es «Contestar a…», se queda el mensaje;
 *   · y es otra cosa (creada sola al leer el correo), se queda la tarea, con su mensaje dentro. Si el mensaje es reciente, es de hoy.
 * Una «Contestar a…» cuya conversación ya no espera sobra: la base la cierra en su repaso de cada minuto.
 */
export function seccionar(x: { tareas: readonly TareaFila[]; mensajes: readonly FilaBandeja[]; fichas?: readonly FichaParada[] }, ahora: Date = new Date()): Secciones {
  const filas = cola({ tareas: x.tareas, mensajes: x.mensajes, fichas: x.fichas ?? [] }, ahora)
  const esperan = new Map(filas.flatMap((f) => (f.clase === 'mensaje' ? [[f.id, f] as const] : [])))
  const yaNo = new Set(x.mensajes.filter((c) => c.estado !== 'sin_contestar').map((c) => c.id))
  const dentro = new Set<string>()
  const r: Secciones = { hoy: [], atrasado: [], parados: [] }
  const quedan = filas.flatMap((f): FilaHoy[] => {
    const conv = f.clase === 'tarea' ? f.tarea?.conversacion_id : null
    if (!conv) return [f]
    const m = esperan.get(conv)
    if (esDeContestar(f.tarea!)) return m || yaNo.has(conv) ? [] : [f]
    if (!m || dentro.has(conv)) return [f]
    dentro.add(conv)
    return [{ ...f, conversacion: m.conversacion }]
  })
  for (const f of quedan) {
    if (f.clase === 'parado') r.parados.push(f)
    else if (f.clase === 'mensaje' && dentro.has(f.id)) continue
    else if (!atrasada(f, ahora) || (f.clase === 'tarea' && f.conversacion && !atrasada(esperan.get(f.conversacion.id)!, ahora))) r.hoy.push(f)
    else r.atrasado.push(f)
  }
  return r
}

/** «La más antigua, de hace 870 días», o «Desde hace 4 días» si solo hay una. */
export function fraseAtrasado(filas: readonly FilaHoy[], ahora: Date = new Date()): string {
  const ns = filas.flatMap((f) => { const d = desde(f); return d ? [diasDesde(d, ahora)] : [] })
  if (ns.length === 0) return ''
  const n = Math.max(1, ...ns)
  return filas.length === 1 ? `Desde hace ${dias(n)}.` : `La más antigua, de hace ${dias(n)}.`
}

/** La frase de debajo del saludo. */
export function fraseHoy(hoy: number, atrasado: number): string {
  const cosas = (n: number) => `${n.toLocaleString('es-ES')} ${n === 1 ? 'cosa' : 'cosas'}`
  if (hoy === 0) return atrasado === 0 ? 'No te queda nada para hoy.' : 'Nada nuevo para hoy. Lo atrasado, abajo.'
  return `${cosas(hoy)} para hoy, lo más urgente arriba.`
}

// ── Cómo va cada persona ─────────────────────────────────────────────────────────────────────────────────────────────
export interface CargaDe { usuario: string; hoy: number; atrasado: number; masAntiguo: number }

/** Una fila por persona que tiene algo, la más cargada de atrasos primero. Y lo que no lleva nadie. */
export function porPersona(x: { tareas: readonly TareaFila[]; mensajes: readonly FilaBandeja[] }, ahora: Date = new Date()): { personas: CargaDe[]; sinNadie: { tareas: number; mensajes: number; hoy: number; atrasado: number } } {
  const grupos = new Map<string, { tareas: TareaFila[]; mensajes: FilaBandeja[] }>()
  const grupo = (u: string) => { let g = grupos.get(u); if (!g) grupos.set(u, g = { tareas: [], mensajes: [] }); return g }
  const suelto = { tareas: [] as TareaFila[], mensajes: [] as FilaBandeja[] }
  for (const t of x.tareas) if (estaAbierta(t.estado)) { const u = quienTarea(t); (u ? grupo(u) : suelto).tareas.push(t) }
  for (const c of x.mensajes) { const u = quienLleva(c); (u ? grupo(u) : suelto).mensajes.push(c) }
  const personas = [...grupos].flatMap(([usuario, g]): CargaDe[] => {
    const s = seccionar(g, ahora)
    if (s.hoy.length + s.atrasado.length === 0) return []
    return [{ usuario, hoy: s.hoy.length, atrasado: s.atrasado.length, masAntiguo: Math.max(0, ...s.atrasado.map((f) => diasDesde(desde(f)!, ahora))) }]
  }).sort((a, b) => b.atrasado - a.atrasado || b.hoy - a.hoy)
  const s = seccionar(suelto, ahora)
  const n = (clase: FilaHoy['clase']) => [...s.hoy, ...s.atrasado].filter((f) => f.clase === clase).length
  return { personas, sinNadie: { tareas: n('tarea'), mensajes: n('mensaje'), hoy: s.hoy.length, atrasado: s.atrasado.length } }
}

/** Mis tareas de los próximos siete días, desde mañana. */
export function loQueViene(tareas: readonly TareaFila[], ahora: Date = new Date()): TareaFila[] {
  const manana = diaSiguiente(diaMadrid(ahora)), fin = diaMadrid(new Date(ahora.getTime() + 7 * 24 * HORA))
  return tareas.filter((t) => { const d = estaAbierta(t.estado) && t.vence_at ? diaMadrid(new Date(t.vence_at)) : null; return d !== null && d >= manana && d <= fin })
    .sort((a, b) => Date.parse(a.vence_at!) - Date.parse(b.vence_at!))
}

// ── Las áreas de quien lleva varias ──────────────────────────────────────────────────────────────────────────────────
/** El área de cada tarea: la suya si la tiene y, si no, la del cliente cuando esa persona lo lleva en una sola área. */
export function areasDeTareas(x: {
  tareas: readonly { id: string; area: Area | null; party_id: string | null }[]; llevo: readonly { party_id: string; area: Area }[]
}): Map<string, Area> {
  const porCliente = new Map<string, Set<Area>>()
  for (const l of x.llevo) porCliente.set(l.party_id, (porCliente.get(l.party_id) ?? new Set()).add(l.area))
  return new Map(x.tareas.flatMap((t): [string, Area][] => {
    if (t.area) return [[t.id, t.area]]
    const suyas = t.party_id ? porCliente.get(t.party_id) : null
    return suyas?.size === 1 ? [[t.id, [...suyas][0]]] : []
  }))
}

// ── Los modelos que vencen ───────────────────────────────────────────────────────────────────────────────────────────
export interface Plazo { clave: string; modelo: string; limite: string; pendientes: number; preparados: number }

/** Por modelo y fecha límite, cuántos clientes lo tienen sin presentar y cuántos de esos están preparados. `para`: solo los de esa persona. */
export function plazosPorModelo(b: BaseFiscal, para: string | null): Plazo[] {
  const subiendo = new Set(b.subiendo), r = new Map<string, Plazo>()
  for (const c of b.modelos) {
    if (subiendo.has(c.party_id) || (para !== null && c.para !== para)) continue
    for (const m of c.modelos) {
      const clave = `${m.presentacion}-${m.modelo}`
      const p = r.get(clave) ?? { clave, modelo: m.modelo, limite: m.presentacion, pendientes: 0, preparados: 0 }
      p.pendientes++
      if (m.preparada) p.preparados++
      r.set(clave, p)
    }
  }
  return [...r.values()].sort((a, b2) => a.limite.localeCompare(b2.limite) || a.modelo.localeCompare(b2.modelo))
}

// ── Qué bloques salen a la derecha ───────────────────────────────────────────────────────────────────────────────────
export type Bloque = 'equipo' | 'plazos' | 'revisar' | 'citas' | 'parados' | 'cobros' | 'semana'
const BLOQUES: Record<Responsabilidad, readonly Bloque[]> = {
  direccion: ['equipo', 'plazos'], contable: ['revisar', 'plazos'], fiscal: ['plazos'], laboral: ['semana'], renta: ['semana'],
  mercantil: ['semana'], general: ['semana'], atencion: ['citas', 'parados'], cobros: ['cobros'],
}
/** Los de la principal primero, sin repetir. Las fichas sin siguiente paso salen siempre que haya alguna. Sin nada puesto, lo que viene. */
export function bloquesDe(lleva: readonly Responsabilidad[], hayParados: boolean): Bloque[] {
  const xs = lleva.flatMap((r) => BLOQUES[r])
  return [...new Set<Bloque>([...(xs.length ? xs : ['semana'] as const), ...(hayParados ? ['parados'] as const : [])])]
}

// ── Repasar lo atrasado ──────────────────────────────────────────────────────────────────────────────────────────────
const llano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** ¿El último mensaje parece no pedir nada? Un «gracias» o un «recibido» corto, o una respuesta automática. Ante la duda, no. */
export function pareceCortesia(c: Pick<FilaBandeja, 'ultimo_direccion' | 'ultimo_asunto' | 'ultimo_texto' | 'adjuntos'> | undefined): boolean {
  if (!c || c.ultimo_direccion !== 'entrada') return false
  if (/^(respuesta automatica|fuera de la oficina|automatic reply|out of office)/.test(llano(c.ultimo_asunto ?? '').trim())) return true
  const t = llano(c.ultimo_texto ?? '').replace(/\s+/g, ' ').trim()
  if (!t || t.length > 120 || c.adjuntos || /[?¿]/.test(t)) return false
  if (/\b(necesit|pued|pod[er]|podr|envi|mand|adjunt|falta|cuando|llam|urg|pero|por favor|quier|quer|duda|error|todavia|aun no|no )/.test(`${t} `)) return false
  return /\b(gracias|recibido|perfecto|ok|okey|vale|de acuerdo|entendido|estupendo|genial)\b/.test(t)
}

export type GrupoRepaso = 'cortesia' | 'mensajes' | 'tareas' | 'antiguas'
export interface PorRepasar { clave: GrupoRepaso; filas: FilaHoy[] }

/** Lo atrasado en grupos, sin los vacíos. En cada uno, lo más antiguo arriba. */
export function gruposDeRepaso(atrasado: readonly FilaHoy[], ahora: Date = new Date()): PorRepasar[] {
  const g: Record<GrupoRepaso, FilaHoy[]> = { cortesia: [], mensajes: [], tareas: [], antiguas: [] }
  for (const f of atrasado) {
    if (f.clase === 'mensaje') g[pareceCortesia(f.conversacion) ? 'cortesia' : 'mensajes'].push(f)
    else g[diasDesde(desde(f)!, ahora) > DIAS_MUY_ANTIGUO ? 'antiguas' : 'tareas'].push(f)
  }
  const orden = (a: FilaHoy, b: FilaHoy) => Date.parse(desde(a)!) - Date.parse(desde(b)!)
  return (['cortesia', 'mensajes', 'tareas', 'antiguas'] as const).flatMap((clave) => (g[clave].length ? [{ clave, filas: g[clave].sort(orden) }] : []))
}
