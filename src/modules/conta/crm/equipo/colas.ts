// src/modules/conta/crm/equipo/colas.ts
//
// CRM18 · Las colas y el reparto (módulo 2 del mapa del CRM, PR 4): lo que no necesita base ni navegador
// (tests/unit/modules/conta/crm/colas.test.ts). Las colas salen de conta_crm_colas (20261214T1150): a cada una le llega
// WhatsApp, correo y/o fichas nuevas, y lo reparte por turnos, a quien menos lleva o a nadie (la coge quien llegue
// primero). La base es la que reparte y la que cumple qué conversaciones ve cada uno; aquí solo se enseña y se monta.

export type Canal = 'whatsapp' | 'correo' | 'fichas'
export type Reparto = 'turnos' | 'menos_carga' | 'libre'
export type Puede = 'escribir' | 'leer'

/** Una persona de una cola, como la da conta_crm_colas. */
export interface PersonaCola {
  user_id: string; puede: Puede; activo: boolean; pausa_at: string | null; carga: number; recibe: boolean
  /** Solo mira · Sin acceso a Sumied · En pausa (a mano) · la ausencia («De vacaciones hasta el 20/12», «Despacho cerrado…»,
   *  CRM19: la pausa se pone sola) · Al límite · Fuera de horario. */
  por_que_no: string | null
}

/** Una cola, como la da conta_crm_colas. */
export interface Cola {
  id: string; nombre: string; descripcion: string | null; canales: (Canal | 'llamadas')[]; reparto: Reparto; limite: number | null
  encargado: string | null; departamento_id: string | null; orden: number; reglas_whatsapp: number
  abiertas: number; sin_dueno: number; fichas_semana: number
  siguiente: { persona: string | null; motivo: string } | null
  personas: PersonaCola[]
}

export interface Colas { puede_cambiar: boolean; yo: string | null; reparto_whatsapp: boolean; colas: Cola[] }

/** Lo que se manda a conta_crm_cola_guardar. */
export interface DatosCola {
  nombre: string; descripcion?: string | null; canales: Canal[]; reparto: Reparto; limite?: number | null
  encargado?: string | null; departamento_id?: string | null; personas?: { user_id: string; puede: Puede }[]; conversaciones?: string[]
}

export const CANALES: readonly { canal: Canal; nombre: string; que: string }[] = [
  { canal: 'whatsapp', nombre: 'WhatsApp', que: 'Lo que le mandan las reglas del número de WhatsApp.' },
  { canal: 'correo', nombre: 'Correo', que: 'Los correos nuevos que no tienen dueño.' },
  { canal: 'fichas', nombre: 'Fichas nuevas', que: 'Los prospectos y fichas que entran sin dueño.' },
]

export const REPARTOS: readonly { valor: Reparto; nombre: string; que: string }[] = [
  { valor: 'turnos', nombre: 'Por turnos', que: 'Uno a cada uno, en orden.' },
  { valor: 'menos_carga', nombre: 'A quien menos lleva', que: 'A quien tiene menos abierto ahora.' },
  { valor: 'libre', nombre: 'La coge quien llegue', que: 'Queda en la cola sin dueño; la coge el primero que la abre.' },
]

export function nombreDeCanal(c: string): string {
  return CANALES.find((x) => x.canal === c)?.nombre ?? (c === 'llamadas' ? 'Llamadas' : c)
}

export function nombreDeReparto(r: Reparto): string {
  return REPARTOS.find((x) => x.valor === r)?.nombre ?? r
}

/** Una línea para la lista: qué le llega, cómo reparte y cuánta gente recibe. */
export function resumenCola(c: Pick<Cola, 'canales' | 'reparto' | 'personas' | 'limite'>): string {
  const reciben = c.personas.filter((p) => p.recibe).length
  const canales = c.canales.map(nombreDeCanal).join(', ')
  return `${canales} · ${nombreDeReparto(c.reparto).toLowerCase()} · ${reciben} de ${c.personas.length} ${c.personas.length === 1 ? 'recibe' : 'reciben'}`
    + (c.limite ? ` · hasta ${c.limite} por persona` : '')
}

/** Qué dice la pantalla de a quién le toca lo siguiente. */
export function textoSiguiente(c: Pick<Cola, 'reparto' | 'siguiente' | 'encargado'>, nombre: (userId: string) => string): string {
  if (c.reparto === 'libre') return 'Lo nuevo se queda en la cola sin dueño hasta que alguien lo coja.'
  const p = c.siguiente?.persona
  if (!p) return 'Nadie puede recibir ahora (en pausa, fuera o al límite) y no hay encargado: lo nuevo se queda sin dueño.'
  if (p === c.encargado && /encarga/.test(c.siguiente?.motivo ?? '')) return `Nadie puede recibir ahora: lo nuevo irá a ${nombre(p)}, que la encarga.`
  return `Lo siguiente irá a ${nombre(p)}.`
}

/** Lo que impide guardar, en palabras; null si se puede. */
export function problemaDeCola(d: DatosCola, otras: readonly Pick<Cola, 'id' | 'nombre'>[], id: string | null): string | null {
  const n = d.nombre.trim()
  if (!n) return 'Ponle un nombre a la cola.'
  if (n.length > 60) return 'El nombre es demasiado largo (hasta 60 letras).'
  if (otras.some((o) => o.id !== id && o.nombre.trim().toLocaleLowerCase('es-ES') === n.toLocaleLowerCase('es-ES'))) return `Ya hay una cola que se llama «${n}».`
  if (d.canales.length === 0) return 'Elige qué le llega: WhatsApp, correo o fichas nuevas.'
  if (d.limite != null && (!Number.isInteger(d.limite) || d.limite < 1 || d.limite > 500)) return 'El límite va de 1 a 500 (o vacío, sin límite).'
  if (d.reparto !== 'libre' && (d.personas ?? []).filter((p) => p.puede === 'escribir').length === 0 && !d.encargado) {
    return 'Nadie de la cola puede contestar y no tiene encargado: lo que llegue se quedaría sin dueño.'
  }
  return null
}

/** El borrador para editar una cola (o una nueva). */
export function datosDe(c: Cola | null): DatosCola {
  if (!c) return { nombre: '', descripcion: '', canales: ['correo'], reparto: 'turnos', limite: null, encargado: null, departamento_id: null, personas: [] }
  return {
    nombre: c.nombre, descripcion: c.descripcion ?? '', canales: c.canales.filter((x): x is Canal => x !== 'llamadas'), reparto: c.reparto,
    limite: c.limite, encargado: c.encargado, departamento_id: c.departamento_id,
    personas: c.personas.map((p) => ({ user_id: p.user_id, puede: p.puede })),
  }
}

/** ¿Ha cambiado algo del borrador respecto a lo guardado? */
export function hayCambios(c: Cola | null, d: DatosCola): boolean {
  return JSON.stringify(normal(datosDe(c))) !== JSON.stringify(normal(d))
}

function normal(d: DatosCola) {
  return {
    ...d, nombre: d.nombre.trim(), descripcion: (d.descripcion ?? '').trim(), canales: [...d.canales].sort(),
    personas: [...(d.personas ?? [])].sort((a, b) => a.user_id.localeCompare(b.user_id)),
  }
}

/** Totales de arriba: colas, gente que recibe, abiertas y sin dueño. */
export function totalesColas(colas: readonly Cola[]) {
  const gente = new Set<string>(); const recibe = new Set<string>(); const pausa = new Set<string>()
  for (const c of colas) for (const p of c.personas) { gente.add(p.user_id); if (p.recibe) recibe.add(p.user_id); if (p.pausa_at || estaFuera(p)) pausa.add(p.user_id) }
  return {
    colas: colas.length, personas: gente.size, reciben: recibe.size, enPausa: pausa.size,
    abiertas: colas.reduce((s, c) => s + c.abiertas, 0), sinDueno: colas.reduce((s, c) => s + c.sin_dueno, 0),
  }
}

/** CRM19 · ¿No recibe porque está fuera (ausente, despacho cerrado o fuera de horario)? La pausa que se pone sola. */
export function estaFuera(p: Pick<PersonaCola, 'por_que_no'>): boolean {
  const r = p.por_que_no
  return !!r && !['Solo mira', 'Sin acceso a Sumied', 'En pausa', 'Al límite'].includes(r)
}
