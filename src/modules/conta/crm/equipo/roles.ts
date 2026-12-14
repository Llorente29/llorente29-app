// src/modules/conta/crm/equipo/roles.ts
//
// CRM17 · Los roles del CRM (módulo 2 del mapa, PR 3): lo que no necesita base ni navegador
// (tests/unit/modules/conta/crm/roles.test.ts). Los roles salen de conta_crm_roles (20261213T1035): cinco de serie
// (Administrador, Responsable de departamento, Comercial, Técnico y Solo lectura) y los propios del despacho. La base
// es la que cumple lo que dice cada rol (políticas de fichas y tareas); aquí solo se enseña y se cambia.

export type Alcance = 'suyo' | 'departamento' | 'todo'
export type Cambio = 'nada' | Alcance
export type Permiso = 'borrar' | 'exportar' | 'importes' | 'ajustes'
export type ObjetoRol = 'fichas' | 'tareas' | 'conversaciones'

/** Una fila de conta_crm_roles. */
export interface RolDef {
  clave: string; nombre: string; que: string | null
  fichas: Alcance; tareas: Alcance; conversaciones: Alcance; cambiar: Cambio
  borrar: boolean; exportar: boolean; importes: boolean; ajustes: boolean
  orden: number; de_serie: boolean; personas: number
}

/** Lo que se puede cambiar de un rol. */
export type DatosRol = Partial<Pick<RolDef, 'nombre' | 'que' | ObjetoRol | 'cambiar' | Permiso>> & { como?: string }

/** Los cinco de serie, tal como vienen (lo mismo que _conta_crm_rol_serie). Sirven mientras se leen los de la base. */
export const ROLES_DE_SERIE: readonly RolDef[] = [
  { clave: 'administrador', nombre: 'Administrador', que: 'Ve y cambia todo, monta el equipo y los ajustes.', fichas: 'todo', tareas: 'todo', conversaciones: 'todo', cambiar: 'todo', borrar: true, exportar: true, importes: true, ajustes: true, orden: 10, de_serie: true, personas: 0 },
  { clave: 'encargado', nombre: 'Responsable de departamento', que: 'Ve y cambia lo de su departamento; exporta y ve importes.', fichas: 'departamento', tareas: 'departamento', conversaciones: 'departamento', cambiar: 'departamento', borrar: true, exportar: true, importes: true, ajustes: false, orden: 20, de_serie: true, personas: 0 },
  { clave: 'comercial', nombre: 'Comercial', que: 'Ve y cambia lo suyo y lo que no tiene dueño; ve importes.', fichas: 'suyo', tareas: 'suyo', conversaciones: 'suyo', cambiar: 'suyo', borrar: false, exportar: false, importes: true, ajustes: false, orden: 30, de_serie: true, personas: 0 },
  { clave: 'empleado', nombre: 'Técnico', que: 'Ve y cambia lo suyo y lo que no tiene dueño.', fichas: 'suyo', tareas: 'suyo', conversaciones: 'suyo', cambiar: 'suyo', borrar: false, exportar: false, importes: false, ajustes: false, orden: 40, de_serie: true, personas: 0 },
  { clave: 'lectura', nombre: 'Solo lectura', que: 'Ve todo y no cambia nada.', fichas: 'todo', tareas: 'todo', conversaciones: 'todo', cambiar: 'nada', borrar: false, exportar: false, importes: true, ajustes: false, orden: 50, de_serie: true, personas: 0 },
]

/** El rol que tiene quien no tiene ninguno puesto (y no es administrador de Sumied). */
export const ROL_POR_DEFECTO = 'empleado'

export const OBJETOS: readonly { objeto: ObjetoRol; nombre: string }[] = [
  { objeto: 'fichas', nombre: 'Fichas' },
  { objeto: 'tareas', nombre: 'Tareas' },
  { objeto: 'conversaciones', nombre: 'Conversaciones' },
]

export const ALCANCES: readonly { valor: Alcance; nombre: string }[] = [
  { valor: 'suyo', nombre: 'Lo suyo' },
  { valor: 'departamento', nombre: 'Su departamento' },
  { valor: 'todo', nombre: 'Todo' },
]

export const CAMBIOS: readonly { valor: Cambio; nombre: string }[] = [
  { valor: 'nada', nombre: 'Nada' },
  ...ALCANCES,
]

export const PERMISOS: readonly { permiso: Permiso; nombre: string; que: string; luego?: string }[] = [
  { permiso: 'borrar', nombre: 'Borrar', que: 'Archivar fichas y tareas (se pueden recuperar).', luego: 'Hoy archiva solo quien cambia ajustes; se aplica con las fichas nuevas.' },
  { permiso: 'exportar', nombre: 'Exportar', que: 'Descargar listas a Excel.', luego: 'Se aplica cuando llegue Exportar.' },
  { permiso: 'importes', nombre: 'Ver importes', que: 'Precios, cobros y totales de venta.', luego: 'Se aplica con los informes de ventas.' },
  { permiso: 'ajustes', nombre: 'Cambiar ajustes', que: 'Montar el equipo, los roles, los embudos y las reglas.' },
]

/** Lo que aún no cumple la base, dicho donde se cambia (no se esconde que se guarda sin efecto todavía). */
export const LUEGO_CONVERSACIONES = 'Con «Lo suyo» ve también lo de las colas en que está (Equipo › Colas).'

export function nombreDeAlcance(a: Alcance | Cambio): string {
  return CAMBIOS.find((c) => c.valor === a)?.nombre ?? a
}

/** El nombre de un rol por su clave: el del despacho si lo hay; si no, el de serie; si no, la clave tal cual. */
export function nombreDeRolEn(roles: readonly RolDef[] | undefined, clave: string | null | undefined): string {
  if (!clave) return 'Sin rol'
  return (roles ?? []).find((r) => r.clave === clave)?.nombre ?? ROLES_DE_SERIE.find((r) => r.clave === clave)?.nombre ?? clave
}

/** Lo que dice un rol en una línea, para la lista y el desplegable del rol de una persona. */
export function resumenRol(r: Pick<RolDef, ObjetoRol | 'cambiar' | 'ajustes'>): string {
  if (r.ajustes && r.fichas === 'todo' && r.cambiar === 'todo') return 'Ve y cambia todo, y monta el CRM.'
  const ve = r.fichas === r.tareas ? nombreDeAlcance(r.fichas).toLowerCase() : `${nombreDeAlcance(r.fichas).toLowerCase()} en fichas, ${nombreDeAlcance(r.tareas).toLowerCase()} en tareas`
  const verTxt = ve === 'su departamento' ? 'lo de su departamento' : ve
  if (r.cambiar === 'nada') return `Ve ${verTxt} y no cambia nada.`
  const cambia = nombreDeAlcance(r.cambiar).toLowerCase()
  const cambiaTxt = cambia === 'su departamento' ? 'lo de su departamento' : cambia
  return cambiaTxt === verTxt ? `Ve y cambia ${verTxt}.` : `Ve ${verTxt} y cambia ${cambiaTxt}.`
}

/** ¿Qué ha cambiado entre el rol guardado y lo editado? Solo lo distinto, para mandar a la base. */
export function cambiosDeRol(antes: RolDef, ahora: RolDef): DatosRol {
  const d: DatosRol = {}
  if (ahora.nombre.trim() !== antes.nombre) d.nombre = ahora.nombre.trim()
  if ((ahora.que ?? '').trim() !== (antes.que ?? '')) d.que = (ahora.que ?? '').trim()
  for (const o of OBJETOS) if (ahora[o.objeto] !== antes[o.objeto]) d[o.objeto] = ahora[o.objeto]
  if (ahora.cambiar !== antes.cambiar) d.cambiar = ahora.cambiar
  for (const p of PERMISOS) if (ahora[p.permiso] !== antes[p.permiso]) d[p.permiso] = ahora[p.permiso]
  return d
}

/** El rol de serie de la clave (para saber si uno de serie está cambiado). */
export function deSerie(clave: string): RolDef | undefined {
  return ROLES_DE_SERIE.find((r) => r.clave === clave)
}

/** ¿Un rol de serie está cambiado respecto a como viene? */
export function estaCambiado(r: RolDef): boolean {
  const s = deSerie(r.clave)
  if (!s || !r.de_serie) return false
  return Object.keys(cambiosDeRol(s, r)).length > 0
}

/** Por qué no se puede guardar (o null si se puede). Lo mismo que comprueba la base, dicho antes de llamar. */
export function problemaDeRol(r: Pick<RolDef, 'clave' | 'nombre'>, roles: readonly RolDef[]): string | null {
  const nombre = r.nombre.trim().replace(/\s+/g, ' ')
  if (!nombre) return 'Escribe el nombre del rol.'
  if (nombre.length > 40) return 'El nombre del rol, como mucho 40 letras.'
  if (roles.some((x) => x.clave !== r.clave && x.nombre.toLowerCase() === nombre.toLowerCase())) return `Ya hay un rol que se llama «${nombre}».`
  return null
}

/** A qué rol puede pasar la gente de un rol propio que se quita: a cualquiera menos a él. */
export function destinosAlQuitar(roles: readonly RolDef[], clave: string): RolDef[] {
  return roles.filter((r) => r.clave !== clave)
}

/** Ordenados como los da la base: los de serie primero, luego los propios por su orden y nombre. */
export function ordenarRoles(roles: readonly RolDef[]): RolDef[] {
  return [...roles].sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre, 'es'))
}
