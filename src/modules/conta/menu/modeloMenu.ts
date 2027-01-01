// src/modules/conta/menu/modeloMenu.ts
//
// Sumied (26/12) · Las cuentas del menú nuevo, sin React: qué sale en esta empresa, qué pantalla está abierta, sus vecinas de
// tarjeta y las pestañas de pantallas abiertas. Los datos, en datosMenu.ts.

import { rutasDelMenuDeAntes } from '@/modules/conta/cinta360/queSale'
import { cumple, type Contexto } from '@/modules/conta/mapa/condiciones'
import { normal, type Resultado } from '@/modules/conta/marco/nuevo/buscar'
import { AREAS, HOY, INICIO, MEDIDAS, REVISAR, ZONAS, type Area, type Pantalla, type Tarjeta } from './datosMenu'

/** Con solo el CRM contratado, lo que queda del menú. */
const CON_SOLO_CRM: readonly string[] = ['clientes', 'crm', 'ajustes']
const quedaConSoloCrm = (a: Area, t: Tarjeta) => a.id === 'crm' || t.conSoloCrm === true || t.tambienConCrm === true

/** Las áreas con lo que sale en esta empresa; una tarjeta sin nada, fuera. */
export function areasQueSalen(ctx: Contexto): Area[] {
  const rutas = rutasDelMenuDeAntes(ctx)
  const despacho = llevaClientes(ctx)
  // Una empresa con el CRM tiene sus clientes, pero nada de lo que es solo de un despacho.
  const empresaConCrm = !despacho && ctx.crm === true
  const sale = (a: Area, p: Pantalla) => (despacho || !p.soloDespacho) && cumple(p.solo, ctx) && (rutas.has(p.saleCon ?? p.ruta) || (!p.segun && (!a.interruptor || ctx.interruptores.has(a.interruptor))))
  return AREAS.filter((a) => cumple(a.solo, ctx) && (!ctx.soloCrm || CON_SOLO_CRM.includes(a.id))).map((a) => ({
    ...a,
    nombre: despacho || (empresaConCrm && a.tarjetas.some((t) => t.tambienConCrm)) ? a.nombre : a.nombreSinDespacho ?? a.nombre,
    tarjetas: a.tarjetas.filter((t) => (despacho || !t.soloDespacho || (empresaConCrm && t.tambienConCrm)) && (!ctx.soloCrm || quedaConSoloCrm(a, t))).map((t) => ({ ...t, pantallas: t.pantallas.filter((p) => sale(a, p)) })).filter((t) => t.pantallas.length + (t.sinHacer?.length ?? 0) > 0),
  })).filter((a) => a.tarjetas.some((t) => t.pantallas.length > 0))
}

/** Los apartados de un área, en su orden; la que no se parte, ninguno. */
export const apartadosDe = (a: Area): string[] => [...new Set(a.tarjetas.flatMap((t) => (t.apartado ? [t.apartado] : [])))]

/** ¿La cuenta es un despacho? Una empresa suelta no ve la cartera, las cuotas ni «Todos los clientes». */
export const llevaClientes = (ctx: Contexto): boolean => ctx.asesoria === true || ctx.gestoria === true

/** Los botones sueltos que salen: «Hoy» es la cola del CRM, así que solo con él. */
export const sueltasQueSalen = (ctx: Contexto): Pantalla[] => [HOY, REVISAR].filter((p) => cumple(p.solo, ctx) && !(ctx.soloCrm && p.id === REVISAR.id))

/** La dirección de una vecina con lo que se lleva de la de ahora. */
export function rutaDeVecina(ruta: string, conserva: readonly string[] | undefined, search: string): string {
  const hay = new URLSearchParams(search)
  const lleva = (conserva ?? []).flatMap((k) => { const v = hay.get(k); return v ? [[k, v]] : [] })
  return lleva.length ? `${ruta}${ruta.includes('?') ? '&' : '?'}${new URLSearchParams(lleva)}` : ruta
}

/** Lo que aún no está en Sumied de un área, para este tipo de empresa. */
export function faltanEn(area: Area, ctx: Contexto): string[] {
  return Object.entries(area.faltan ?? {}).flatMap(([k, xs]) => (k === 'siempre' || cumple(k as Pantalla['solo'], ctx) ? [...xs] : []))
}

export type Cuentas = Partial<Record<string, number | null>>
/** Lo que espera en una pantalla: 0 si no cuenta nada o aún no se sabe (un número que falta no se inventa: no sale). */
export const cuentaDe = (p: Pantalla, cuentas: Cuentas): number => (p.cuenta ?? []).reduce((s, c) => s + (cuentas[c] ?? 0), 0)
/** Lo de un área: lo de sus pantallas, y lo que sale en dos (el Diario y Asientos por aprobar), una sola vez. */
export const cuentaDelArea = (a: Area, cuentas: Cuentas): number =>
  [...new Set(a.tarjetas.flatMap((t) => t.pantallas.flatMap((p) => p.cuenta ?? [])))].reduce((s, c) => s + (cuentas[c] ?? 0), 0)
/** «7», «128», «999+»: en el menú no cabe más. */
export const cifraCorta = (n: number): string => (n > 999 ? '999+' : String(n))

export interface Sitio {
  area: Area | null
  tarjeta: Tarjeta | null
  pantalla: Pantalla | null
  /** Si la dirección abierta es la de la pantalla (y no una ficha de más adentro) y no hay otra con la misma. */
  exacta: boolean
}

const partes = (ruta: string) => { const [camino, consulta = ''] = ruta.split('?'); return { camino, consulta } }
/** Cuánto casa una ruta del menú con la dirección abierta: 0, nada; más, mejor. */
function casa(ruta: string, camino: string, search: string): number {
  const r = partes(ruta)
  if (r.camino === camino) {
    if (!r.consulta) return 1000
    const hay = new URLSearchParams(search)
    return [...new URLSearchParams(r.consulta)].every(([k, v]) => hay.get(k) === v) ? 2000 : 0
  }
  return !r.consulta && camino.startsWith(`${r.camino}/`) ? r.camino.length : 0
}

/**
 * Dónde está la persona: la pantalla del menú que mejor casa con la dirección (relativa a contabilidad) y su área. Si varias
 * llevan a la misma (los modelos del trimestre), la última pulsada; si no se sabe con cuál entró, ninguna es `exacta`.
 */
export function dondeEstas(
  areas: readonly Area[], camino: string, search: string, pulsada: string | null = null,
  /** El menú ordenado (ordenado/) tiene sus propias zonas y no lleva botones sueltos. */
  { zonas = ZONAS, sueltas = [HOY, REVISAR, INICIO] }: { zonas?: Readonly<Record<string, string>>; sueltas?: readonly Pantalla[] } = {},
): Sitio {
  // Lo que aún no está: su tarjeta, y ninguna pantalla.
  for (const area of areas) for (const tarjeta of area.tarjetas) if (tarjeta.sinHacer?.some((x) => x.ruta === camino)) return { area, tarjeta, pantalla: null, exacta: false }
  let mejor: { n: number; sitio: Sitio } | null = null
  let iguales = 0
  for (const area of areas) for (const tarjeta of area.tarjetas) for (const pantalla of tarjeta.pantallas) {
    const n = Math.max(casa(pantalla.ruta, camino, search), ...(pantalla.formas ?? []).map((f) => casa(f.ruta, camino, search)), pantalla.dentro?.includes(camino) ? 999 : 0)
    if (n === 0 || n < (mejor?.n ?? 0)) continue
    if (mejor && n === mejor.n) { iguales += 1; if (pantalla.id !== pulsada) continue }
    else iguales = 0
    mejor = { n, sitio: { area, tarjeta, pantalla, exacta: n >= 1000 } }
  }
  if ((mejor?.n ?? 0) < 2000) for (const suelta of sueltas) if (casa(suelta.ruta, camino, search) >= 1000) return { area: null, tarjeta: null, pantalla: suelta, exacta: true }
  // Una zona más concreta que la pantalla de más cerca manda (las facturas de un cliente no son del CRM por empezar igual).
  const zona = Object.keys(zonas).filter((z) => camino === z || camino.startsWith(`${z}/`)).sort((a, b) => b.length - a.length)[0]
  if (mejor && (mejor.n >= 1000 || !zona || mejor.n >= zona.length)) return { ...mejor.sitio, exacta: mejor.sitio.exacta && (iguales === 0 || mejor.sitio.pantalla?.id === pulsada) }
  return { area: areas.find((a) => a.id === (zona && zonas[zona])) ?? null, tarjeta: null, pantalla: null, exacta: false }
}

/** Todas las pantallas que salen, con su área: para las favoritas y el buscador. */
export const todasLasQueSalen = (areas: readonly Area[]): { area: Area; tarjeta: Tarjeta; pantalla: Pantalla }[] =>
  areas.flatMap((area) => area.tarjetas.flatMap((tarjeta) => tarjeta.pantallas.map((pantalla) => ({ area, tarjeta, pantalla }))))

/** «Buscar todo» con los nombres del menú: primero lo que empieza por lo escrito. `completa` da la dirección entera. */
export function buscarEnElMenu(q: string, areas: readonly Area[], completa: (r: string) => string, arriba: readonly Pantalla[] = [HOY, REVISAR, INICIO]): Resultado[] {
  const palabras = normal(q).split(/\s+/).filter(Boolean)
  if (palabras.length === 0) return []
  const sueltas = arriba.map((p) => ({ nombre: p.nombre, apoyo: 'Menú', ruta: p.ruta, id: p.id }))
  const delMenu = todasLasQueSalen(areas).flatMap(({ area, tarjeta, pantalla: p }) => {
    const nombre = p.numero ? `${p.numero} · ${p.nombre}` : p.nombre
    const apoyo = [area.nombre, tarjeta.apartado, tarjeta.titulo].filter(Boolean).join(' › ')
    return [{ nombre, apoyo, ruta: p.ruta, id: p.id }, ...(p.formas ?? []).map((f) => ({ nombre: `${nombre}, ${f.nombre}`, apoyo, ruta: f.ruta, id: `${p.id}-${f.nombre}` }))]
  })
  return [...sueltas, ...delMenu]
    .filter((x) => palabras.every((w) => normal(`${x.nombre} ${x.apoyo}`).includes(w)))
    .sort((a, b) => Number(!normal(a.nombre).startsWith(palabras[0])) - Number(!normal(b.nombre).startsWith(palabras[0])))
    .map((x) => ({ clave: `menu:${x.id}`, tipo: 'opcion', titulo: x.nombre, apoyo: x.apoyo, ruta: completa(x.ruta) }))
}

/**
 * Una pantalla por la que se ha pasado. `empresa` null: es de todos los clientes. `url`: por dónde iba, para volver ahí.
 * `trabajada`: se ha hecho algo en ella; `fijada`: se queda siempre a mano; `uso`: cuándo se miró por última vez (sube de uno en uno).
 */
export interface Abierta { pantalla: string; nombre: string; empresa: string | null; nombreEmpresa: string | null; url: string; trabajada?: boolean; fijada?: boolean; uso?: number }
export const claveAbierta = (a: Pick<Abierta, 'pantalla' | 'empresa'>): string => `${a.pantalla}|${a.empresa ?? ''}`
const usoDe = (a: Abierta): number => a.uso ?? 0
const porUso = (a: Abierta, b: Abierta): number => usoDe(b) - usoDe(a)

/** Se mira `a`: se apunta por dónde va y que es la última usada; no se queda abierta por eso. Se olvidan las más viejas sin fijar. */
export function visitar(lista: readonly Abierta[], a: Abierta, max: number = MEDIDAS.recordadas): Abierta[] {
  const uso = Math.max(0, ...lista.map(usoDe)) + 1
  const esta = lista.some((x) => claveAbierta(x) === claveAbierta(a))
  const con = esta ? lista.map((x) => (claveAbierta(x) === claveAbierta(a) ? { ...x, ...a, uso } : x)) : [...lista, { ...a, uso }]
  const sobran = new Set(con.filter((x) => !x.fijada).sort(porUso).slice(Math.max(0, max - con.filter((x) => x.fijada).length)))
  return con.filter((x) => !sobran.has(x))
}
/** Cambia una (trabajar en ella, fijarla, cerrarla) sin moverla de sitio. */
export const ponerEnAbierta = (lista: readonly Abierta[], clave: string, que: Pick<Abierta, 'trabajada' | 'fijada'>): readonly Abierta[] =>
  lista.map((x) => (claveAbierta(x) === clave ? { ...x, ...que } : x))

/**
 * Las que están abiertas y las recientes (Julio, 26/12). Abierta: fijada, o que se haya trabajado en ella. Caben `max`: si hay
 * más, se quedan las fijadas y las que se han usado hace menos. Las demás, y por las que solo se ha pasado, en Recientes, de
 * la última a la más vieja.
 */
export function repartirAbiertas(lista: readonly Abierta[], max: number = MEDIDAS.abiertas): { abiertas: Abierta[]; recientes: Abierta[] } {
  const caben = new Set(lista.filter((x) => x.fijada || x.trabajada).sort((a, b) => Number(!!b.fijada) - Number(!!a.fijada) || porUso(a, b)).slice(0, max))
  return {
    abiertas: [...lista.filter((x) => caben.has(x) && x.fijada), ...lista.filter((x) => caben.has(x) && !x.fijada)],
    recientes: lista.filter((x) => !caben.has(x)).sort(porUso),
  }
}
export function leerAbiertas(texto: string | null): Abierta[] {
  try {
    const v: unknown = JSON.parse(texto ?? '[]')
    if (!Array.isArray(v)) return []
    return v.filter((x): x is Abierta => typeof x?.pantalla === 'string' && typeof x?.nombre === 'string' && typeof x?.url === 'string').slice(-MEDIDAS.recordadas)
  } catch { return [] }
}

/** Dos letras para la ficha de la empresa: «Talleres Norte, S.L.» → TN. */
export function letrasDeEmpresa(nombre: string | null | undefined): string {
  const palabras = (nombre ?? '').match(/[\p{L}\p{N}]+/gu) ?? []
  return palabras.slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '·'
}
