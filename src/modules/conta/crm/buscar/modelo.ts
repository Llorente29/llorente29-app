// src/modules/conta/crm/buscar/modelo.ts
//
// CRM14 · El buscador del CRM (Ctrl K), módulo 1 del mapa del CRM, PR 3 (identidad «Definitiva ronda 2»: «Buscar o
// hacer…», grupos Hacer · Ir a · personas…). Un solo sitio para encontrar a una persona (también las que solo están en
// Bitrix24), una ficha (propia o copiada de Bitrix24), una tarea o una conversación, y para hacer lo de cada día sin
// buscar el botón: ir a una pantalla, crear una tarea, cambiar la forma de verlo, volver a Sumied.
//
// Núcleo puro: qué se lee de lo escrito, las acciones, el orden de los grupos y las personas que encajan (sin base ni
// navegador: tests/unit/modules/conta/crm/buscar.test.ts). Lo que vive en la base lo trae buscar/api.ts.
import { buscar as buscarEnEquipo, type PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import type { Forma } from '@/modules/conta/crm/piel/forma'
import { PAGINAS_CRM_EN_MENU } from '@/modules/conta/crm/menu'
import { PLAZOS, type Plazo } from '@/modules/conta/crm/tareas/modelo'

export type TipoGrupo = 'hacer' | 'ir' | 'persona' | 'ficha' | 'tarea' | 'conversacion'

/**
 * Lo que pasa al elegir una opción: ir a una dirección, abrir al lado (sin salir de la pantalla) la ficha de una persona o
 * de un cliente, o cambiar la forma de verlo.
 */
export type Hacer = { ruta: string } | { ficha: string } | { persona: string } | { forma: Partial<Forma> }

export interface Opcion {
  /** Única en toda la lista (key y id para el teclado). */
  clave: string
  tipo: TipoGrupo
  titulo: string
  apoyo?: string | null
  /** Lo que va a la derecha (un importe, «de Bitrix24», un plazo). */
  derecha?: string | null
  /** Lo que ya no cuenta (archivada, desactivada, hecha): sale, en gris y al final de su grupo (regla 7). */
  apagado?: boolean
  /** Para las personas: con qué cara se pinta. */
  persona?: PersonaEquipo
  hacer: Hacer
}

export interface Grupo { tipo: TipoGrupo; nombre: string; opciones: Opcion[]; buscando?: boolean; error?: string | null }

export const NOMBRE_GRUPO: Record<TipoGrupo, string> = {
  hacer: 'Hacer', ir: 'Ir a', persona: 'Personas', ficha: 'Fichas', tarea: 'Tareas', conversacion: 'Conversaciones',
}

/** Cuántas de cada grupo. Seis caben de un vistazo; para más, la pantalla de cada cosa. */
export const POR_GRUPO = 6
/** Desde cuántas letras se pregunta a la base (las personas y las acciones, desde la primera). */
export const MINIMO_BASE = 2

/** Sin tildes ni mayúsculas, como guarda la base `conta_crm_registro.busca` (lower(unaccent(...))). */
export const normal = (t: string): string => t.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-ES').trim()

/** Los signos que rompen el filtro, por un comodín; los que escriba la persona, fuera, y nada suelto en los extremos. */
export const signosSueltos = (t: string): string => t.replace(/[%_*]/g, ' ').replace(/[,()\\"]/g, '%').replace(/\s+/g, ' ').replace(/^[\s%]+|[\s%]+$/g, '')

/** Lo escrito, listo para un ilike de PostgREST: sin comodines, y lo que rompe un `or(...)`, por un comodín, para que
    «Bar Sol, S.L.» se encuentre por su nombre entero, con la coma o sin ella. */
export function paraBuscar(texto: string): string {
  return signosSueltos(normal(texto))
}

/** Si lo escrito parece un teléfono (6 o más cifras con espacios, puntos o guiones), sus cifras; si no, null. */
export function cifrasDeTelefono(texto: string): string | null {
  const t = texto.trim()
  if (!/^\+?[\d\s.-]+$/.test(t)) return null
  const d = t.replace(/\D/g, '')
  return d.length >= 6 ? d : null
}

/** NAV1 · Lo que dice cada página del menú del CRM en el buscador (lo que no esté, sale sin apoyo). */
const APOYO_PAGINA: Record<string, string> = {
  hoy: 'Lo de hoy, lo más urgente arriba',
  clientes: 'La lista de clientes, con su estado',
  bandeja: 'Correo y WhatsApp',
  tareas: 'Lista, tablero y calendario',
  chat: 'El chat del equipo y sus departamentos',
  embudos: 'Constituciones y cobros, paso a paso',
  indicadores: 'Dirección · cuota, margen, pérdida y devoluciones del despacho',
  informes: 'Cómo van las ventas y las respuestas',
  equipo: 'Las personas del despacho',
  copiaBitrix: 'Cómo va la copia',
  responsablesBitrix: 'Por qué una tarea sale sin responsable, y crear o unir usuarios',
}
const PALABRAS_PAGINA: Record<string, string> = {
  hoy: 'inicio hoy urgente agenda',
  clientes: 'clientes fichas empresas lista',
  bandeja: 'bandeja correo whatsapp mensajes conversaciones',
  tareas: 'tareas pendientes calendario tablero',
  chat: 'chat mensajes equipo departamentos grupos',
  embudos: 'embudos tablero pasos constituciones constitucion sociedades alta cobros cobranza notas de cargo recibos deben impagados',
  indicadores: 'indicadores direccion panel cuota margen kpi rentabilidad devoluciones plazos',
  informes: 'informes ventas cifras estadisticas',
  equipo: 'equipo personas empleados compañeros departamentos',
  copiaBitrix: 'bitrix copia bitrix24',
  responsablesBitrix: 'bitrix bitrix24 reparto responsables usuarios invitar duplicados',
}
/** NAV1 · Las pantallas de Clientes que no van en el menú (se abren con sus botones de Clientes). */
export const PAGINAS_DE_CLIENTES = [
  { id: 'duplicados', titulo: 'Duplicados y relaciones', apoyo: 'Clientes › unir fichas repetidas', palabras: 'duplicados repetidos unir fusionar relaciones', ruta: 'crm/clientes/duplicados' },
  { id: 'importar', titulo: 'Importar contactos', apoyo: 'Clientes › desde un Excel o CSV', palabras: 'importar excel csv subir clientes cargar', ruta: 'crm/clientes/importar' },
  { id: 'campos', titulo: 'Campos de la ficha', apoyo: 'Clientes › qué datos pide la ficha de cliente', palabras: 'campos ficha datos personalizar ajustes configurar sector', ruta: 'crm/clientes/campos' },
] as const

interface Accion { clave: string; tipo: 'hacer' | 'ir'; titulo: string; apoyo?: string; palabras: string; hacer: Hacer }

/** Las acciones. `palabras`: lo que alguien escribiría para llegar a ella, además del título. */
export function acciones(base: string, volver: string, forma: Forma): Accion[] {
  const r = (ruta: string) => `${base}/${ruta}`
  return [
    { clave: 'hacer:tarea', tipo: 'hacer', titulo: 'Nueva tarea', apoyo: 'En Tareas, con el cursor ya puesto', palabras: 'crear nueva añadir tarea pendiente encargar', hacer: { ruta: r('crm/tareas?nueva=1') } },
    { clave: 'hacer:cola-bandeja', tipo: 'hacer', titulo: 'Cola de la bandeja', apoyo: 'Tareas creadas solas que no lleva nadie', palabras: 'cola bandeja tareas sin responsable sin asignar nadie correo', hacer: { ruta: r('crm/tareas?vista=cola_bandeja') } },
    { clave: 'hacer:sin-contestar', tipo: 'hacer', titulo: 'Mensajes sin contestar', apoyo: 'La bandeja, solo lo que espera respuesta', palabras: 'mensajes correo whatsapp contestar responder pendientes', hacer: { ruta: r('crm?bandeja=sin_contestar') } },
    forma.tema === 'claro'
      ? { clave: 'hacer:oscuro', tipo: 'hacer', titulo: 'Ver en oscuro', apoyo: 'Tu forma de verlo (solo cambia para ti)', palabras: 'oscuro noche tema color modo', hacer: { forma: { tema: 'oscuro' } } }
      : { clave: 'hacer:claro', tipo: 'hacer', titulo: 'Ver en claro', apoyo: 'Tu forma de verlo (solo cambia para ti)', palabras: 'claro dia tema color modo', hacer: { forma: { tema: 'claro' } } },
    forma.densidad === 'comodo'
      ? { clave: 'hacer:compacto', tipo: 'hacer', titulo: 'Ver compacto', apoyo: 'Más filas en la pantalla (solo para ti)', palabras: 'compacto denso apretado espacio', hacer: { forma: { densidad: 'compacto' } } }
      : { clave: 'hacer:comodo', tipo: 'hacer', titulo: 'Ver cómodo', apoyo: 'Más aire entre filas (solo para ti)', palabras: 'comodo amplio espacio', hacer: { forma: { densidad: 'comodo' } } },
    // NAV1 (navegabilidad, 18/12) · Las páginas salen del menú del CRM (PAGINAS_CRM_EN_MENU): una página nueva del menú
    // sale aquí sola. Más las que se abren desde Clientes, que no van en el menú.
    ...PAGINAS_CRM_EN_MENU.map((p): Accion => ({ clave: `ir:${p.id}`, tipo: 'ir', titulo: p.etiqueta, apoyo: APOYO_PAGINA[p.id], palabras: PALABRAS_PAGINA[p.id] ?? '', hacer: { ruta: r(p.ruta) } })),
    // CRMORG3 · El organigrama (Equipo › Organigrama): árbol por áreas, con la carga de cada uno.
    { clave: 'ir:organigrama', tipo: 'ir', titulo: 'Organigrama', apoyo: 'Equipo › Organigrama: áreas, jefes y carga', palabras: 'organigrama areas área equipos departamentos jefes carga capacidad fiscal contable laboral renta mercantil', hacer: { ruta: r('crm/equipo?pestana=organigrama') } },
    // CRMORG5 · Montar el organigrama en tres pasos: áreas, quién está en cada una (y su jefe) y capacidad.
    { clave: 'ir:montar-organigrama', tipo: 'ir', titulo: 'Montar el organigrama', apoyo: 'Tres pasos: áreas, quién está en cada una y su capacidad', palabras: 'montar organigrama empezar areas área equipo jefes capacidad asistente', hacer: { ruta: r('crm/equipo/empezar') } },
    ...PAGINAS_DE_CLIENTES.map((p): Accion => ({ clave: `ir:${p.id}`, tipo: 'ir', titulo: p.titulo, apoyo: p.apoyo, palabras: p.palabras, hacer: { ruta: r(p.ruta) } })),
    { clave: 'ir:sumied', tipo: 'ir', titulo: 'Volver a Sumied', apoyo: 'A la última pantalla de Sumied', palabras: 'volver salir sumied contabilidad', hacer: { ruta: volver } },
  ]
}

/** Las acciones que encajan: todas las palabras escritas están en el título o en sus palabras. Sin escribir, todas. */
export function accionesQueEncajan(lista: Accion[], texto: string): Opcion[] {
  const palabras = normal(texto).split(/\s+/).filter(Boolean)
  return lista
    .filter((a) => { const h = normal(`${a.titulo} ${a.palabras}`); return palabras.every((p) => h.includes(p)) })
    .map(({ clave, tipo, titulo, apoyo, hacer }) => ({ clave, tipo, titulo, apoyo, hacer }))
}

/**
 * Las personas que encajan, de Sumied y de Bitrix24 (desde la primera letra: el equipo ya está en memoria). Primero las
 * cuyo nombre empieza por lo escrito, luego las de un apellido, luego las que lo contienen en otro sitio; las desactivadas y las de sistema, al
 * final y en gris (regla 7: se ven, no se esconden).
 */
export function personasQueEncajan(equipo: readonly PersonaEquipo[], texto: string): Opcion[] {
  const q = normal(texto)
  if (!q) return []
  // 2: el nombre empieza por lo escrito; 1: un apellido; 0: lo contiene en otro sitio (cargo, teléfono…).
  const encaje = (p: PersonaEquipo) => {
    const w = normal(p.nombre ?? '').split(/\s+/)
    return w[0]?.startsWith(q) ? 2 : w.some((x) => x.startsWith(q)) ? 1 : 0
  }
  const orden = (a: PersonaEquipo, b: PersonaEquipo) =>
    Number(a.grupo !== 'equipo') - Number(b.grupo !== 'equipo') || encaje(b) - encaje(a)
    || (a.nombre ?? '').localeCompare(b.nombre ?? '', 'es')
  return buscarEnEquipo(equipo, texto).sort(orden).slice(0, POR_GRUPO).map((p) => ({
    clave: `persona:${p.clave}`, tipo: 'persona' as const, titulo: p.nombre ?? p.correo ?? 'Sin nombre', persona: p,
    apoyo: [p.cargo, p.departamento].filter(Boolean).join(' · ') || null,
    derecha: p.grupo !== 'equipo' ? (p.grupo === 'desactivado' ? 'Desactivada' : 'De sistema') : (p.con_acceso ? null : 'Solo en Bitrix24'),
    apagado: p.grupo !== 'equipo',
    hacer: { persona: p.clave },
  }))
}

/** El orden de los grupos: con lo escrito, primero lo que se busca (personas, fichas…) y las acciones detrás; sin nada, las acciones. */
export function ordenDeGrupos(texto: string): TipoGrupo[] {
  return normal(texto)
    ? ['persona', 'ficha', 'conversacion', 'tarea', 'hacer', 'ir']
    : ['hacer', 'ir']
}

/** La lista plana, en el orden en que se ve, para moverse con las flechas. */
export const enFila = (grupos: Grupo[]): Opcion[] => grupos.flatMap((g) => g.opciones)

/** Lo que va primero en un grupo de la base: lo vivo; lo apagado detrás, sin perder el orden de cada parte. */
export function vivoPrimero<T extends { apagado?: boolean }>(xs: T[]): T[] {
  return [...xs.filter((x) => !x.apagado), ...xs.filter((x) => x.apagado)]
}

/** El texto de un grupo vacío o que no ha encontrado nada, para que no parezca que no se ha buscado (regla 7). */
export function nadaCon(texto: string): string {
  return `No encuentro nada con «${texto.trim()}». Prueba con otra parte del nombre, un teléfono, un correo o «nueva».`
}

/** El plazo de una tarea, en singular, para una fila («Vencida», «Hoy», «Esta semana»…). */
export function nombrePlazo(p: Plazo): string | null {
  if (p === 'vencidas') return 'Vencida'
  if (p === 'cerradas') return 'Cerrada'
  return PLAZOS.find((x) => x.clave === p)?.nombre ?? null
}
