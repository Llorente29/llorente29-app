// src/modules/conta/crm/equipo/repetidos.ts
//
// CRMORG5 · PR B · El paso «Repetidos» de «Montar el organigrama» (solo sale si hay): la misma persona dos veces, unida
// con un botón y su recuento. Núcleo puro: tests/unit/modules/conta/crm/repetidos.test.ts. Tres casos:
//   · «usuarios»: dos o más usuarios de Sumied de la misma persona (los grupos de conta_crm_reparto_personas, por correo
//     o por nombre). Se queda quien está mirando si es uno de ellos; si no, un administrador; si no, quien más lleva.
//     Se unen con conta_crm_reparto_unir_usuarios, que ya funde las fichas (2231). Nunca se tocan accesos ni usuarios.
//   · «bitrix»: un usuario de Bitrix24 sin usuario de Sumied que es un usuario de Sumied (mismo correo, o el mismo
//     nombre sin otro igual). Se casan con conta_crm_reparto_casar («Es este usuario»), que ya funde las fichas.
//   · «ficha»: una ficha suelta (sin usuario ni Bitrix24) con el nombre de alguien que sí lo tiene: la que dejaba
//     «Es este usuario» antes de este PR. Se une con conta_crm_persona_unir (2230).

import type { PersonaMontar } from '@/modules/conta/crm/equipo/montar'
import type { PersonasReparto, UsuarioSumied } from '@/modules/conta/crm/reparto/modelo'

export type Repetido =
  | { tipo: 'usuarios'; clave: string; queda: UsuarioSumied; seUnen: UsuarioSumied[]; por: 'correo' | 'nombre' }
  | { tipo: 'bitrix'; clave: string; bitrix_id: string; nombre: string; fichas: number; usuario: UsuarioSumied; por: 'correo' | 'nombre' }
  | { tipo: 'ficha'; clave: string; persona_id: string; nombre: string; de: PersonaMontar; a: PersonaMontar }

/** Como _conta_crm_nombre_norma: sin tildes, en minúsculas, solo letras y números separados por un espacio. */
export const nombreNorma = (s: string | null | undefined): string | null => {
  const n = (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  return n || null
}

const lleva = (u: UsuarioSumied): number => u.tareas + u.fichas + u.clientes
const esAdmin = (u: UsuarioSumied): boolean => u.rol_app === 'admin' || u.rol_crm === 'administrador'

/** Quién se queda de un grupo: quien mira, un administrador o quien más lleva (y, a igualdad, el primero por nombre). */
export function quienQueda(grupo: UsuarioSumied[], yo: string | null): UsuarioSumied {
  return [...grupo].sort((a, b) =>
    Number(b.user_id === yo) - Number(a.user_id === yo) || Number(esAdmin(b)) - Number(esAdmin(a)) || lleva(b) - lleva(a) || a.nombre.localeCompare(b.nombre))[0]
}

export function repetidos(r: PersonasReparto, personas: readonly PersonaMontar[], yo: string | null): Repetido[] {
  const porId = new Map(r.usuarios.map((u) => [u.user_id, u]))
  const out: Repetido[] = []
  for (const ids of r.duplicados) {
    const grupo = ids.map((i) => porId.get(i)).filter((u): u is UsuarioSumied => !!u)
    if (grupo.length < 2) continue
    const queda = quienQueda(grupo, yo)
    const correo = new Set(grupo.map((u) => u.correo)).size < grupo.length
    out.push({ tipo: 'usuarios', clave: `usuarios:${[...ids].sort().join(',')}`, queda, seUnen: grupo.filter((u) => u !== queda), por: correo ? 'correo' : 'nombre' })
  }
  // Bitrix24 ↔ Sumied: por correo; si no, por el nombre, solo si es el único usuario con ese nombre.
  const porNombre = new Map<string, UsuarioSumied[]>()
  for (const u of r.usuarios) { const n = nombreNorma(u.nombre); if (n) porNombre.set(n, [...(porNombre.get(n) ?? []), u]) }
  for (const b of r.bitrix_sin_usuario) {
    const porCorreo = b.correo_ya_es ? porId.get(b.correo_ya_es) : undefined
    const mismos = porNombre.get(nombreNorma(b.nombre) ?? '') ?? []
    const usuario = porCorreo ?? (mismos.length === 1 ? mismos[0] : undefined)
    if (!usuario || usuario.bitrix_id) continue
    out.push({ tipo: 'bitrix', clave: `bitrix:${b.bitrix_id}`, bitrix_id: b.bitrix_id, nombre: b.nombre ?? 'Sin nombre', fichas: b.fichas, usuario, por: porCorreo ? 'correo' : 'nombre' })
  }
  // Fichas sueltas con el nombre de alguien con usuario (o con Bitrix24), sin otro igual.
  const conAlguien = personas.filter((p) => p.user_id || p.bitrix_id)
  for (const p of personas) {
    if (!p.persona_id || p.user_id || p.bitrix_id) continue
    const n = nombreNorma(p.nombre)
    const mismos = n ? conAlguien.filter((x) => nombreNorma(x.nombre) === n) : []
    if (mismos.length !== 1) continue
    out.push({ tipo: 'ficha', clave: `ficha:${p.persona_id}`, persona_id: p.persona_id, nombre: p.nombre ?? 'Sin nombre', de: p, a: mismos[0] })
  }
  return out
}

/** Clientes DISTINTOS de una ficha (la misma medida que fundir y separar): si la base no los da, el mayor de sus áreas (nunca más de los que son). */
export const clientesDe = (p: PersonaMontar): number => p.clientes ?? Math.max(0, ...Object.values(p.llevaba ?? {}))

/** El recuento que se enseña antes del botón («3 tareas abiertas, 12 fichas y 4 clientes pasan a …»). */
export function recuentoDe(u: Pick<UsuarioSumied, 'tareas' | 'fichas' | 'clientes'>): string {
  const t = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`
  return `${t(u.tareas, 'tarea abierta', 'tareas abiertas')}, ${t(u.fichas, 'ficha', 'fichas')} y ${t(u.clientes, 'cliente', 'clientes')}`
}

/** De qué se fía quien une: «correo» es lo mismo en los dos sitios; «nombre» puede ser otra persona con el mismo nombre: hay que marcarlo. */
export const hayQueMarcar = (r: Repetido): boolean => r.tipo === 'ficha' || r.por === 'nombre'

/** Lo que pasa, ANTES del clic (regla 8: con contenido), sin lo que la pantalla no sabe (las tareas apartadas de una ficha suelta). */
export function pasaAntes(r: Repetido): string {
  const t = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`
  if (r.tipo === 'usuarios') {
    return r.seUnen.map((u) => `Pasan ${recuentoDe(u)} de ${u.correo} a ${r.queda.correo}.`).join(' ') + ' La unión de usuarios no se deshace desde aquí.'
  }
  if (r.tipo === 'bitrix') return `${t(r.fichas, 'ficha suya pasa', 'fichas suyas pasan')} de ${r.nombre} (Bitrix24) a ${r.usuario.nombre}. Sus accesos no se tocan.`
  const areas = r.de.areas.length
  const clientes = clientesDe(r.de)
  return `Pasan ${t(areas, 'área', 'áreas')}, ${t(clientes, 'cliente', 'clientes')} y sus tareas apartadas de la ficha suelta de ${r.nombre} a ${r.a.nombre ?? 'la persona'}. Se puede separar después.`
}
