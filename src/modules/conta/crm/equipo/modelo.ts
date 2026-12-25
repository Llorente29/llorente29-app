// src/modules/conta/crm/equipo/modelo.ts
//
// CRM08 · El equipo con cara: lo que no necesita base ni navegador (tests/unit/modules/conta/crm/equipo.test.ts).
// CRM15 · Las personas salen de conta_crm_personas (20261213T0815): las propias (con o sin usuario de Sumied), los
// usuarios de Sumied, y las de Bitrix24 sin unir (se ven igual, sin acceso). Lo de Bitrix24 manda y no se cambia aquí.

import { nombreDeRolEn, ROLES_DE_SERIE, type RolDef } from '@/modules/conta/crm/equipo/roles'

export type GrupoEquipo = 'equipo' | 'baja' | 'desactivado' | 'sistema'

/** El rol en el CRM (conta_crm_rol): la clave de uno de los roles del despacho (CRM17: de serie o propio). */
export type RolCrm = string

/** Los datos que se pueden escribir en Sumied (si Bitrix24 no los trae). */
export type CampoPropio = 'nombre' | 'correo' | 'cargo' | 'movil' | 'foto'

/** Una fila de conta_crm_personas. */
export interface FilaEquipo {
  /** Sus otros correos (conOtrosCorreos): solo informativos. */
  otros_correos?: OtroCorreo[]
  clave: string; user_id: string | null; bitrix_id: string | null; nombre: string | null; correo: string | null
  cargo: string | null; departamento_id: string | null; departamento: string | null; telefono: string | null; movil: string | null
  foto_ruta: string | null; con_acceso: boolean; es_jefe: boolean; grupo: GrupoEquipo; ultima_conexion: string | null
  /** CRM15 · Su persona en el CRM (null si aún no tiene: un usuario de Sumied sin tocar, o alguien solo de Bitrix24). */
  persona_id?: string | null
  /** CRM15 · Su fila en Administración › Usuarios (para quitarle o devolverle la entrada). */
  usuario_id?: string | null
  /** CRM15 · Cómo está unida a Bitrix24: a mano, por el correo de su usuario o por su correo propio. */
  union_bitrix?: 'manual' | 'usuario' | 'correo' | null
  rol?: RolCrm | null
  /** CRM15 · Los datos que vienen de Bitrix24 (no se cambian aquí). */
  de_bitrix?: CampoPropio[] | null
  baja_at?: string | null
  baja_a?: string | null
  /** CRM16 · El despacho tiene departamentos propios (entonces departamento_id es el propio, no el de Bitrix24). */
  departamentos_propios?: boolean
  /** CRM16 · El departamento de Bitrix24 de esta persona (el de la copia, solo lectura). */
  departamento_bitrix?: string | null
  departamento_bitrix_id?: string | null
  /** CRM16 · El departamento propio le toca por su departamento de Bitrix24, no se lo han puesto a mano. */
  departamento_por_bitrix?: boolean
}

/** Una persona lista para pintar: la fila y la dirección firmada de su foto (si la hay). */
export interface PersonaEquipo extends FilaEquipo { foto: string | null }

/** Las iniciales para cuando no hay foto: dos letras, nombre y primer apellido; «?» si no hay nada. */
export function iniciales(nombre: string | null | undefined): string {
  let t = (nombre ?? '').trim()
  // Un correo (sin nombre puesto): su parte de delante, troceada por puntos y guiones.
  if (t.includes('@') && !t.includes(' ')) t = t.split('@')[0].replace(/[._-]+/g, ' ')
  const palabras = t.split(/\s+/).filter(Boolean)
  const letra = (p: string) => (p.match(/\p{L}|\p{N}/u)?.[0] ?? '').toLocaleUpperCase('es-ES')
  return (letra(palabras[0] ?? '') + (palabras.length > 1 ? letra(palabras[1]) : '')) || '?'
}

/** Siempre el mismo color para la misma persona (uno de los 8 del patrón, --s-empresa-1…8). */
export function colorDe(clave: string): number {
  let h = 0
  for (let i = 0; i < clave.length; i++) h = (h * 31 + clave.charCodeAt(i)) >>> 0
  return (h % 8) + 1
}

/** Busca una persona por su usuario de Sumied (lo que guardan tareas, bandeja y fichas). */
export function personaDeUsuario(equipo: readonly PersonaEquipo[], userId: string | null | undefined): PersonaEquipo | null {
  if (!userId) return null
  return equipo.find((p) => p.user_id === userId) ?? null
}

const normal = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-ES')

/** Otro correo de la persona, solo informativo. `unido`: es el de un usuario unido a ella y no se quita a mano. */
export interface OtroCorreo { correo: string; unido: boolean }
export interface FilaOtroCorreo extends OtroCorreo { clave: string }

/** Pone a cada persona sus otros correos, sin repetir el principal. */
export function conOtrosCorreos(equipo: readonly PersonaEquipo[], filas: readonly FilaOtroCorreo[]): PersonaEquipo[] {
  return equipo.map((p) => {
    const principal = p.correo?.trim().toLowerCase()
    const otros = filas.filter((f) => f.clave === p.clave && f.correo !== principal).map(({ correo, unido }) => ({ correo, unido }))
    return otros.length ? { ...p, otros_correos: otros } : p
  })
}

/** Filtra por lo escrito: nombre, cargo, departamento, correo o teléfono, sin tildes ni mayúsculas. */
export function buscar(equipo: readonly PersonaEquipo[], texto: string): PersonaEquipo[] {
  const q = normal(texto.trim())
  if (!q) return [...equipo]
  return equipo.filter((p) => [p.nombre, p.cargo, p.departamento, p.departamento_bitrix, p.correo, p.telefono, p.movil, ...(p.otros_correos ?? []).map((c) => c.correo)].some((v) => v && normal(v).includes(q)))
}

export interface BloqueEquipo { id: string; titulo: string; personas: PersonaEquipo[] }

/**
 * El equipo por departamentos, para la pantalla «Equipo». Primero los departamentos por nombre, con el jefe delante y
 * luego por nombre; después «Sin departamento». Las desactivadas y las cuentas que no son personas van en sus propios
 * bloques, al final: se ven, no se esconden (regla 7).
 */
export function porDepartamento(equipo: readonly PersonaEquipo[], ordenDeps?: readonly string[]): BloqueEquipo[] {
  const orden = (a: PersonaEquipo, b: PersonaEquipo) => Number(b.es_jefe) - Number(a.es_jefe) || (a.nombre ?? '').localeCompare(b.nombre ?? '', 'es')
  const deps = new Map<string, BloqueEquipo>()
  const sin: PersonaEquipo[] = []
  for (const p of equipo.filter((x) => x.grupo === 'equipo')) {
    if (!p.departamento_id) { sin.push(p); continue }
    const b = deps.get(p.departamento_id) ?? { id: `d:${p.departamento_id}`, titulo: p.departamento ?? 'Departamento', personas: [] }
    b.personas.push(p)
    deps.set(p.departamento_id, b)
  }
  // CRM16 · Con departamentos propios, en el orden del árbol; si no, por nombre.
  const pos = (b: BloqueEquipo) => { const i = ordenDeps?.indexOf(b.id.slice(2)) ?? -1; return i < 0 ? Number.MAX_SAFE_INTEGER : i }
  const bloques = [...deps.values()].sort((a, b) => pos(a) - pos(b) || a.titulo.localeCompare(b.titulo, 'es'))
  if (sin.length) bloques.push({ id: 'sin', titulo: 'Sin departamento', personas: sin })
  const bajas = equipo.filter((x) => x.grupo === 'baja')
  if (bajas.length) bloques.push({ id: 'baja', titulo: 'De baja en Sumied', personas: bajas })
  const desactivadas = equipo.filter((x) => x.grupo === 'desactivado')
  if (desactivadas.length) bloques.push({ id: 'desactivado', titulo: 'Desactivadas en Bitrix24', personas: desactivadas })
  const sistema = equipo.filter((x) => x.grupo === 'sistema')
  if (sistema.length) bloques.push({ id: 'sistema', titulo: 'Cuentas de Bitrix24 que no son personas', personas: sistema })
  for (const b of bloques) b.personas.sort(orden)
  return bloques
}

/** La frase de arriba de la pantalla, con números (regla 8: lo que hay, dicho). */
export function resumenEquipo(equipo: readonly PersonaEquipo[]): string {
  const personas = equipo.filter((p) => p.grupo === 'equipo')
  if (!personas.length) return 'Aún no hay nadie en el equipo.'
  const conFoto = personas.filter((p) => p.foto_ruta).length
  const conAcceso = personas.filter((p) => p.con_acceso).length
  const deps = new Set(personas.map((p) => p.departamento_id).filter(Boolean)).size
  const n = (x: number, uno: string, varios: string) => `${x.toLocaleString('es-ES')} ${x === 1 ? uno : varios}`
  return `${n(personas.length, 'persona', 'personas')} en ${n(deps, 'departamento', 'departamentos')}; ${conAcceso} con acceso a Sumied y ${conFoto} con foto.`
}

/** «Conectado hace 3 h» (la última vez que entró en Bitrix24), o null si no se sabe. */
export function vistoHace(iso: string | null, ahora: Date = new Date()): string | null {
  if (!iso) return null
  const min = Math.round((ahora.getTime() - new Date(iso).getTime()) / 60000)
  if (!Number.isFinite(min)) return null
  if (min < 5) return 'Conectado ahora en Bitrix24'
  if (min < 60) return `Conectado en Bitrix24 hace ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `Conectado en Bitrix24 hace ${h} h`
  const d = Math.round(h / 24)
  return `Conectado en Bitrix24 hace ${d} ${d === 1 ? 'día' : 'días'}`
}

/**
 * CRM10 · Para la ficha de una persona: quién dirige su departamento (si no es ella) y el resto del departamento, por
 * nombre. Solo personas del equipo (ni desactivadas ni cuentas de sistema). Sin departamento, nadie.
 */
export function companeros(equipo: readonly PersonaEquipo[], p: Pick<PersonaEquipo, 'clave' | 'departamento_id'>): { jefe: PersonaEquipo | null; otros: PersonaEquipo[] } {
  if (!p.departamento_id) return { jefe: null, otros: [] }
  const mismos = equipo.filter((x) => x.grupo === 'equipo' && x.departamento_id === p.departamento_id && x.clave !== p.clave)
  const jefe = mismos.find((x) => x.es_jefe) ?? null
  const otros = mismos.filter((x) => x !== jefe).sort((a, b) => (a.nombre ?? '').localeCompare(b.nombre ?? '', 'es'))
  return { jefe, otros }
}

// ── CRM15 · Alta, cambios y baja ────────────────────────────────────────────────────────────────────────────────

// CRM17 · Los roles salen de la base (conta_crm_roles, ver roles.ts); estos son los de serie, por si aún no han llegado.
export const ROLES_CRM: readonly { rol: RolCrm; nombre: string; que: string }[] =
  ROLES_DE_SERIE.map((r) => ({ rol: r.clave, nombre: r.nombre, que: r.que ?? '' }))

export function nombreDeRol(rol: RolCrm | null | undefined, roles?: readonly RolDef[]): string {
  return nombreDeRolEn(roles, rol)
}

/** ¿Se puede cambiar este dato aquí? No si viene de Bitrix24, ni en una cuenta de sistema. */
export function sePuedeCambiar(p: Pick<FilaEquipo, 'grupo' | 'de_bitrix'>, campo: CampoPropio): boolean {
  if (p.grupo === 'sistema' || p.grupo === 'desactivado') return false
  return !(p.de_bitrix ?? []).includes(campo)
}

/** Lo que tiene una persona y pasaría a otra con la baja (conta_crm_persona_lo_suyo). */
export interface LoSuyo { tareas: number; fichas: number; conversaciones: number; colas: number; encarga: number }

export function totalDe(s: LoSuyo): number {
  return s.tareas + s.fichas + s.conversaciones + s.colas + s.encarga
}

const cuantos = (n: number, uno: string, varios: string) => `${n.toLocaleString('es-ES')} ${n === 1 ? uno : varios}`

/** «3 tareas abiertas, 12 fichas y 1 cola», o null si no tiene nada. Las colas que encarga van con las colas. */
export function textoLoSuyo(s: LoSuyo): string | null {
  const partes = [
    s.tareas ? cuantos(s.tareas, 'tarea abierta', 'tareas abiertas') : null,
    s.fichas ? cuantos(s.fichas, 'ficha', 'fichas') : null,
    s.conversaciones ? cuantos(s.conversaciones, 'conversación abierta', 'conversaciones abiertas') : null,
    s.colas + s.encarga ? cuantos(s.colas + s.encarga, 'cola', 'colas') : null,
  ].filter((x): x is string => !!x)
  if (!partes.length) return null
  return partes.length === 1 ? partes[0] : `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`
}

/** Lo que devuelve conta_crm_persona_baja. */
export interface ResultadoBaja extends LoSuyo { id: string; nombre: string; a: string | null; a_nombre: string | null }

/** La frase después de la baja (regla 8: con contenido). */
export function textoBaja(r: ResultadoBaja, sinEntrada: boolean): string {
  const lo = textoLoSuyo(r)
  const quien = r.nombre || 'La persona'
  const pasa = lo ? ` Pasan a ${r.a_nombre ?? 'quien has elegido'}: ${lo}.` : ' No tenía nada a su nombre.'
  return `${quien} está de baja.${pasa}${sinEntrada ? ' Ya no entra en Sumied.' : ''}`
}

/** La frase después de deshacer la baja. */
export function textoDeshacer(nombre: string | null, vuelven: number, seQuedan: number): string {
  const base = `${nombre ?? 'La persona'} vuelve al equipo.`
  if (!vuelven && !seQuedan) return base
  const v = vuelven ? ` Le vuelven ${cuantos(vuelven, 'cosa', 'cosas')}.` : ''
  const q = seQuedan ? ` ${cuantos(seQuedan, 'se queda donde está', 'se quedan donde están')}: alguien las movió después.` : ''
  return base + v + q
}

/** A quién puede pasar lo suyo: del equipo, con entrada a Sumied, que no sea ella. Por nombre. */
export function quienRecibe(equipo: readonly PersonaEquipo[], p: Pick<PersonaEquipo, 'clave'>): PersonaEquipo[] {
  return equipo.filter((x) => x.grupo === 'equipo' && x.con_acceso && x.user_id && x.clave !== p.clave)
    .sort((a, b) => (a.nombre ?? '').localeCompare(b.nombre ?? '', 'es'))
}

/** Las personas de Bitrix24 que aún no están unidas a nadie (para «Unir con Bitrix24»). */
export function sinUnirDeBitrix(equipo: readonly PersonaEquipo[]): PersonaEquipo[] {
  return equipo.filter((x) => x.clave.startsWith('b:') && x.grupo !== 'sistema')
    .sort((a, b) => (a.nombre ?? '').localeCompare(b.nombre ?? '', 'es'))
}

/** La gente de Sumied (propia) sin unir a Bitrix24 (para unir a ella una persona de Bitrix24). */
export function sinUnirDeSumied(equipo: readonly PersonaEquipo[]): PersonaEquipo[] {
  return equipo.filter((x) => !x.clave.startsWith('b:') && !x.bitrix_id && x.grupo === 'equipo')
    .sort((a, b) => (a.nombre ?? '').localeCompare(b.nombre ?? '', 'es'))
}

/** De las de Bitrix24 sin unir, la que más se parece por nombre o correo (para proponerla en el alta). */
export function parecidaEnBitrix(equipo: readonly PersonaEquipo[], nombre: string, correo: string): PersonaEquipo | null {
  const c = correo.trim().toLowerCase()
  const libres = sinUnirDeBitrix(equipo).filter((x) => x.grupo === 'equipo')
  if (c) { const porCorreo = libres.find((x) => x.correo?.toLowerCase() === c); if (porCorreo) return porCorreo }
  const palabras = normal(nombre).split(/\s+/).filter((w) => w.length > 2)
  if (palabras.length < 2) return null
  return libres.find((x) => { const n = normal(x.nombre ?? ''); return palabras.every((w) => n.includes(w)) }) ?? null
}

/** «Unida a mano», «Unida por su correo»… para la ficha. */
export function textoUnion(p: Pick<PersonaEquipo, 'union_bitrix' | 'bitrix_id'>): string | null {
  if (!p.bitrix_id) return null
  switch (p.union_bitrix) {
    case 'manual': return 'Unida a mano'
    case 'usuario': return 'Unida sola: su usuario tiene el mismo correo'
    case 'correo': return 'Unida sola: tiene el mismo correo'
    default: return null
  }
}
