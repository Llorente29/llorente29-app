// src/modules/conta/crm/agentes/parteFiscal.ts
//
// JUS1 · El parte fiscal de Justo, sin navegador ni base: de lo que lee conta_crm_agente_fiscal_base salen los lotes para aprobar y lo que no
// puede vigilar. No usa IA, no calcula cuotas y no presenta nada. Nadie se esconde (regla 7). Núcleo puro.
import { ddmm } from '@/modules/conta/facturacion/recibos/modelo'
import { siguienteLaborable } from '@/modules/conta/crm/agentes/parteCobros'

export interface ModeloPendiente {
  clave: string; modelo: string; ejercicio: number; periodo: string; presentacion: string; domiciliacion: string | null
  confirmado: boolean; preparada: boolean; tarea: { abierta: boolean; hecha_el: string | null } | null
}
interface Quien { party_id: string; cliente: string; para: string | null; para_nombre: string | null }
export interface Notificacion extends Quien { id: string; organismo: string; asunto: string; abierta: boolean; hasta: string }
export interface BaseFiscal {
  modelos: (Quien & { modelos: ModeloPendiente[] })[]; notificaciones: Notificacion[]; clientes: number
  sin_modelos: { party_id: string; cliente: string }[]; subiendo: string[]
}
/** Una tarea por cliente con los modelos que cubre. */
export interface TareaFiscal extends Quien { clave: string; modelos: ModeloPendiente[]; titulo: string; detalle: string; vence: string }
export interface PorMarcar { clave: string; party_id: string; cliente: string; modelo: ModeloPendiente; el: string }
export interface ParteFiscal {
  atrasados: TareaFiscal[]; vencen: TareaFiscal[]; porMarcar: PorMarcar[]; notificaciones: Notificacion[]
  enMarcha: number; sinModelos: BaseFiscal['sin_modelos']; clientes: number; apartados: { party_id: string; cliente: string }[]
}

/** El día para tenerlo hecho: tres laborables antes del límite (el de domiciliar, si aún se llega), y nunca antes del siguiente laborable. */
export function diaDeTrabajo(limite: string, hoy: string): string {
  const d = new Date(`${limite}T12:00:00Z`)
  for (let n = 0; n < 3;) { d.setUTCDate(d.getUTCDate() - 1); if (d.getUTCDay() % 6) n++ }
  const dia = d.toISOString().slice(0, 10), primero = siguienteLaborable(hoy)
  return dia > primero ? dia : primero
}

/** Lo que cabe en un título de 200 letras: un cliente con más modelos sale en más de una tarea. */
const POR_TAREA = 8
const limiteDe = (m: ModeloPendiente, hoy: string) => (m.domiciliacion && m.domiciliacion >= hoy ? m.domiciliacion : m.presentacion)
const lineaDe = (m: ModeloPendiente) => `${m.clave}: hasta el ${ddmm(m.presentacion)}${m.domiciliacion ? `, o el ${ddmm(m.domiciliacion)} si se domicilia` : ''}${m.confirmado ? '' : ' (fecha calculada con la norma)'}${m.preparada ? '. Ya está preparado' : ''}.`

function tareas(q: Quien, modelos: ModeloPendiente[], verbo: 'Atrasado' | 'Presentar', hoy: string): TareaFiscal[] {
  const out: TareaFiscal[] = []
  for (let i = 0; i < modelos.length; i += POR_TAREA) {
    const t = modelos.slice(i, i + POR_TAREA)
    // El título lleva la clave de cada modelo: es como mañana se sabe que ya tiene su tarea.
    out.push({ ...q, clave: `${q.party_id}-${verbo}-${t[0].clave}`, modelos: t, titulo: `Fiscal · ${verbo} ${t.map((m) => m.clave).join(', ')}`, detalle: t.map(lineaDe).join('\n'),
      vence: verbo === 'Atrasado' ? siguienteLaborable(hoy) : diaDeTrabajo(t.map((m) => limiteDe(m, hoy)).sort()[0], hoy) })
  }
  return out
}

export function parteFiscal(b: BaseFiscal, hoy: string): ParteFiscal {
  const subiendo = new Set(b.subiendo)
  const p: ParteFiscal = { atrasados: [], vencen: [], porMarcar: [], notificaciones: b.notificaciones, enMarcha: 0, sinModelos: b.sin_modelos.filter((x) => !subiendo.has(x.party_id)), clientes: b.clientes, apartados: [] }
  for (const { modelos, ...q } of b.modelos) {
    if (subiendo.has(q.party_id)) { p.apartados.push({ party_id: q.party_id, cliente: q.cliente }); continue }
    const suelto = modelos.filter((m) => !m.tarea?.abierta && !m.tarea?.hecha_el)
    p.enMarcha += modelos.filter((m) => m.tarea?.abierta).length
    p.atrasados.push(...tareas(q, suelto.filter((m) => m.presentacion < hoy), 'Atrasado', hoy))
    p.vencen.push(...tareas(q, suelto.filter((m) => m.presentacion >= hoy), 'Presentar', hoy))
    // La tarea está hecha y el modelo sigue sin marcar: o se olvidó marcarlo, o la tarea se cerró sin presentarlo. Lo decide una persona.
    for (const m of modelos) if (!m.tarea?.abierta && m.tarea?.hecha_el) p.porMarcar.push({ clave: `${q.party_id}-${m.clave}`, party_id: q.party_id, cliente: q.cliente, modelo: m, el: m.tarea.hecha_el })
  }
  const vistos = new Set(p.apartados.map((x) => x.party_id))
  p.apartados.push(...b.sin_modelos.filter((x) => subiendo.has(x.party_id) && !vistos.has(x.party_id)))
  return p
}

export const tareaDeNotificacion = (n: Notificacion) => ({
  titulo: `Fiscal · Notificación de ${n.organismo}: ${n.asunto}`.slice(0, 200),
  detalle: n.abierta ? `Hay que contestarla antes del ${ddmm(n.hasta)}.` : `Está sin abrir. Se puede abrir hasta el ${ddmm(n.hasta)}.`,
})
