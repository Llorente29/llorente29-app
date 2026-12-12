// src/modules/conta/crm/equipo/modelo.ts
//
// CRM08 · El equipo con cara: lo que no necesita base ni navegador (tests/unit/modules/conta/crm/equipo.test.ts).
// Las personas salen de conta_crm_equipo (20261212T1905): las de Sumied, con su ficha de Bitrix24 si casan por correo,
// y las de Bitrix24 sin usuario en Sumied (se ven igual, sin acceso).

export type GrupoEquipo = 'equipo' | 'desactivado' | 'sistema'

/** Una fila de conta_crm_equipo. */
export interface FilaEquipo {
  clave: string; user_id: string | null; bitrix_id: string | null; nombre: string | null; correo: string | null
  cargo: string | null; departamento_id: string | null; departamento: string | null; telefono: string | null; movil: string | null
  foto_ruta: string | null; con_acceso: boolean; es_jefe: boolean; grupo: GrupoEquipo; ultima_conexion: string | null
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

/** Filtra por lo escrito: nombre, cargo, departamento, correo o teléfono, sin tildes ni mayúsculas. */
export function buscar(equipo: readonly PersonaEquipo[], texto: string): PersonaEquipo[] {
  const q = normal(texto.trim())
  if (!q) return [...equipo]
  return equipo.filter((p) => [p.nombre, p.cargo, p.departamento, p.correo, p.telefono, p.movil].some((v) => v && normal(v).includes(q)))
}

export interface BloqueEquipo { id: string; titulo: string; personas: PersonaEquipo[] }

/**
 * El equipo por departamentos, para la pantalla «Equipo». Primero los departamentos por nombre, con el jefe delante y
 * luego por nombre; después «Sin departamento». Las desactivadas y las cuentas que no son personas van en sus propios
 * bloques, al final: se ven, no se esconden (regla 7).
 */
export function porDepartamento(equipo: readonly PersonaEquipo[]): BloqueEquipo[] {
  const orden = (a: PersonaEquipo, b: PersonaEquipo) => Number(b.es_jefe) - Number(a.es_jefe) || (a.nombre ?? '').localeCompare(b.nombre ?? '', 'es')
  const deps = new Map<string, BloqueEquipo>()
  const sin: PersonaEquipo[] = []
  for (const p of equipo.filter((x) => x.grupo === 'equipo')) {
    if (!p.departamento_id) { sin.push(p); continue }
    const b = deps.get(p.departamento_id) ?? { id: `d:${p.departamento_id}`, titulo: p.departamento ?? 'Departamento', personas: [] }
    b.personas.push(p)
    deps.set(p.departamento_id, b)
  }
  const bloques = [...deps.values()].sort((a, b) => a.titulo.localeCompare(b.titulo, 'es'))
  if (sin.length) bloques.push({ id: 'sin', titulo: 'Sin departamento', personas: sin })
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
