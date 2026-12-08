// src/modules/conta/seleccion/modelo.ts
//
// E7a · «Selección de empresa» (maqueta E7, estados 1, 1b, 2 y 3; decisión de Julio del 08/12): lo que se ve, sin React
// ni base. La lista viene de conta_seleccion_empresas (migración 20261216T0100): con despacho, sus empresas; sin despacho,
// las de las cuentas de quien entra. Aquí: buscar por código, nombre o NIF; los filtros; las fijadas, las últimas y todas;
// el contador; moverse con las flechas; y lo que se resalta de lo buscado.
// Arreglo E7a (08/12): quien está en varias cuentas (mis_empresas) elige arriba de la ventana la cuenta cuyas empresas ve,
// con una pestaña por cuenta (vistaDeFabrica, pestanas, filasDeLaVista), como dejaba el desplegable de antes.

import type { CuentaMia } from '@/modules/multitenancy/lib/misEmpresas'

/** Una empresa de la lista (una fila de conta_seleccion_empresas, en camelCase). */
export interface EmpresaLista {
  /** La fila en el despacho (conta_despacho_empresa), si la tiene; nula en las de la propia cuenta sin código ni responsable. */
  registro: string | null
  codigo: string | null
  origen: 'erp10' | 'sumied'
  /** La empresa de Sumied donde lleva su contabilidad. Nula: aún no está en Sumied (llega con la E7b). */
  empresa: string | null
  cuenta: string | null
  cuentaNombre: string | null
  /** La razón social (como la rejilla de ERP10); si no la tiene, el nombre comercial. */
  nombre: string
  /** El nombre comercial, si lo tiene. */
  comercial: string | null
  nif: string | null
  poblacion: string | null
  provincia: string | null
  activa: boolean
  /** Quien entra es de la cuenta de esa empresa: puede abrirla. */
  puedeAbrir: boolean
  contabilidadDesde: string | null
  ejercicioAbierto: string | null
  responsable: string | null
  responsableNombre: string | null
  fijada: boolean
  abiertaEn: string | null
  ultimaEn: string | null
  ultimaQuien: string | null
}

export interface Despacho {
  id: string
  nombre: string
  logo: string | null
  empresasDe: 'erp10' | 'sumied'
  administrador: boolean
}

export interface ListaSeleccion { despacho: Despacho | null; empresas: EmpresaLista[] }

export interface Filtros {
  /** «Incluir no activas». */
  noActivas: boolean
  /** Responsable: null, todos; si no, el id de la persona (o 'sin' para las que no tienen). */
  responsable: string | null
}

export const FILTROS_DE_FABRICA: Filtros = { noActivas: false, responsable: null }

/** Lo que dice cada cosa que aún no está: la misma frase en toda la ventana. */
export const AUN_NO = 'Aún no está en Sumied.'

/** Cuántas «Últimas que has abierto» salen arriba (la maqueta: cuatro). */
export const ULTIMAS = 4

const s = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)

/** De la respuesta de la base a la lista. Lo que no viene, nulo; nunca se inventa. */
export function deLaBase(r: unknown): ListaSeleccion {
  const o = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>
  const d = o.despacho && typeof o.despacho === 'object' ? o.despacho as Record<string, unknown> : null
  const filas = Array.isArray(o.empresas) ? o.empresas as Record<string, unknown>[] : []
  return {
    despacho: d && s(d.id) ? {
      id: String(d.id), nombre: s(d.nombre) ?? 'Despacho', logo: s(d.logo),
      empresasDe: d.empresas_de === 'erp10' ? 'erp10' : 'sumied', administrador: d.administrador === true,
    } : null,
    empresas: filas.map((f) => ({
      registro: s(f.registro), codigo: s(f.codigo), origen: f.origen === 'erp10' ? 'erp10' : 'sumied',
      empresa: s(f.empresa), cuenta: s(f.cuenta), cuentaNombre: s(f.cuenta_nombre),
      nombre: s(f.nombre) ?? 'Sin nombre', comercial: s(f.comercial), nif: s(f.nif),
      poblacion: s(f.poblacion), provincia: s(f.provincia), activa: f.activa !== false, puedeAbrir: f.puede_abrir === true,
      contabilidadDesde: s(f.contabilidad_desde), ejercicioAbierto: f.ejercicio_abierto == null ? null : String(f.ejercicio_abierto),
      responsable: s(f.responsable), responsableNombre: s(f.responsable_nombre),
      fijada: f.fijada === true, abiertaEn: s(f.abierta_en), ultimaEn: s(f.ultima_en), ultimaQuien: s(f.ultima_quien),
    })),
  }
}

/** La clave de una fila (la empresa de Sumied o, si aún no está, su registro). */
export const claveDe = (e: EmpresaLista): string => e.empresa ?? e.registro ?? `${e.codigo}:${e.nombre}`

/** Para buscar: sin acentos, en minúscula y sin espacios, puntos ni guiones en el NIF. */
export function normal(t: string): string {
  return t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

/** ¿Encaja con lo buscado? Por código, razón social, nombre comercial o NIF (el NIF sin espacios ni guiones). */
export function encaja(e: EmpresaLista, busca: string): boolean {
  const q = normal(busca.trim())
  if (!q) return true
  const nif = (e.nif ?? '').replace(/[\s.-]/g, '').toLowerCase()
  return [e.codigo ?? '', e.nombre, e.comercial ?? ''].some((x) => normal(x).includes(q)) || (!!nif && nif.includes(q.replace(/[\s.-]/g, '')))
}

/** Las que pasan los filtros (sin lo buscado). */
export function pasaFiltros(e: EmpresaLista, f: Filtros): boolean {
  if (!f.noActivas && !e.activa) return false
  if (f.responsable === 'sin') return !e.responsable
  if (f.responsable) return e.responsable === f.responsable
  return true
}

/** Por código (los que tienen, de menor a mayor; numéricos como números) y, sin código, por nombre. */
export function enOrden(a: EmpresaLista, b: EmpresaLista): number {
  if (a.codigo && b.codigo) return a.codigo.localeCompare(b.codigo, 'es', { numeric: true })
  if (a.codigo) return -1
  if (b.codigo) return 1
  return a.nombre.localeCompare(b.nombre, 'es')
}

export interface Grupo { id: 'fijadas' | 'ultimas' | 'todas' | 'encontradas'; titulo: string; nota: string; filas: EmpresaLista[] }

/**
 * Los grupos de la ventana. Sin buscar: Fijadas (las de la estrella), Últimas que has abierto (las cuatro más recientes
 * que no están fijadas) y Todas las empresas del despacho (todas, también las de arriba, como la maqueta). Buscando:
 * solo las que encajan, sin grupos.
 */
export function grupos(lista: EmpresaLista[], busca: string, f: Filtros, conDespacho: boolean): Grupo[] {
  const vistas = lista.filter((e) => pasaFiltros(e, f)).sort(enOrden)
  if (busca.trim()) return [{ id: 'encontradas', titulo: '', nota: '', filas: vistas.filter((e) => encaja(e, busca)) }]
  const fijadas = vistas.filter((e) => e.fijada)
  const ultimas = vistas.filter((e) => !e.fijada && e.abiertaEn)
    .sort((a, b) => (b.abiertaEn ?? '').localeCompare(a.abiertaEn ?? '')).slice(0, ULTIMAS)
  const activas = vistas.filter((e) => e.activa).length
  const nota = f.noActivas ? `· ${vistas.length} en total, ${activas} activas` : `· ${activas} activas`
  const out: Grupo[] = []
  if (fijadas.length) out.push({ id: 'fijadas', titulo: 'Fijadas', nota: '· las que tú has marcado con la estrella', filas: fijadas })
  if (ultimas.length) out.push({ id: 'ultimas', titulo: 'Últimas que has abierto', nota: '· Intro abre la primera', filas: ultimas })
  out.push({ id: 'todas', titulo: conDespacho ? 'Todas las empresas del despacho' : 'Todas tus empresas', nota, filas: vistas })
  return out
}

/** Las filas en el orden en que se recorren con las flechas (una empresa puede salir dos veces: arriba y en Todas). */
export function enFila(gs: Grupo[]): { grupo: Grupo['id']; fila: EmpresaLista }[] {
  return gs.flatMap((g) => g.filas.map((fila) => ({ grupo: g.id, fila })))
}

/** La que queda marcada al abrir o al buscar: la primera de las últimas; si no hay, la primera de la lista. */
export function marcadaAlEmpezar(gs: Grupo[]): number {
  const fs = enFila(gs)
  const i = fs.findIndex((x) => x.grupo === 'ultimas')
  return fs.length === 0 ? -1 : i >= 0 ? i : 0
}

/** Una tecla de flecha o de página: a qué fila se va. */
export function mover(i: number, total: number, tecla: string): number {
  if (total === 0) return -1
  const paso = tecla === 'ArrowDown' ? 1 : tecla === 'ArrowUp' ? -1 : tecla === 'PageDown' ? 10 : tecla === 'PageUp' ? -10 : 0
  if (tecla === 'Home') return 0
  if (tecla === 'End') return total - 1
  return Math.max(0, Math.min(total - 1, (i < 0 ? 0 : i) + paso))
}

/** El contador del pie: «45 empresas activas» o, buscando, «4 de 45 empresas». */
export function contador(lista: EmpresaLista[], gs: Grupo[], busca: string, f: Filtros): { n: number; texto: string } {
  const base = lista.filter((e) => pasaFiltros(e, f))
  if (busca.trim()) {
    const n = gs.find((g) => g.id === 'encontradas')?.filas.length ?? 0
    return { n, texto: `de ${base.length} ${base.length === 1 ? 'empresa' : 'empresas'}` }
  }
  const n = f.noActivas ? base.length : base.filter((e) => e.activa).length
  return { n, texto: f.noActivas ? (n === 1 ? 'empresa' : 'empresas') : (n === 1 ? 'empresa activa' : 'empresas activas') }
}

/** Lo buscado, resaltado: el texto partido en [antes, lo que encaja, después] (sin acentos al comparar). */
export function resaltar(texto: string, busca: string): [string, string, string] | null {
  const q = normal(busca.trim())
  if (!q) return null
  const i = normal(texto).indexOf(q)
  return i < 0 ? null : [texto.slice(0, i), texto.slice(i, i + q.length), texto.slice(i + q.length)]
}

/** Las iniciales de una persona («Marta Ruiz» → «MR»). */
export function iniciales(nombre: string | null): string {
  if (!nombre) return ''
  return nombre.split(/[\s,]+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('')
}

/** «hoy, 09:12», «ayer, 18:40» o «03/12/2026, 10:05», en la hora de Madrid. */
export function cuando(iso: string | null, ahora: Date = new Date()): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const dia = (x: Date) => new Intl.DateTimeFormat('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Madrid' }).format(x)
  const hora = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' }).format(d)
  const ayer = new Date(ahora.getTime() - 86_400_000)
  const que = dia(d) === dia(ahora) ? 'hoy' : dia(d) === dia(ayer) ? 'ayer' : dia(d)
  return `${que}, ${hora}`
}

/** «01/01/2026» de «2026-01-01». */
export function fecha(iso: string | null): string {
  const m = iso?.match(/^(\d{4})-(\d{2})-(\d{2})/)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : ''
}

/** Por qué no se puede abrir (null: se puede). */
export function porQueNoSeAbre(e: EmpresaLista): string | null {
  if (!e.empresa) return 'Esta empresa aún no lleva su contabilidad en Sumied. Traerla de ERP10 aún no está en Sumied.'
  if (!e.puedeAbrir) return `No tienes entrada en la cuenta de ${e.cuentaNombre ?? 'esa empresa'}. Pide que te den acceso.`
  return null
}

/** «[1522] GESTIÓN DE EVENTOS LUNA SL» (sin código, solo el nombre). */
export function rotulo(e: Pick<EmpresaLista, 'codigo' | 'nombre'>): string {
  return e.codigo ? `[${e.codigo}] ${e.nombre}` : e.nombre
}

/** «Asesoría QBO» → «QBO»: la palabra que no es «Asesoría», «Gestoría» ni «Despacho» (o las iniciales). */
export function siglas(nombre: string): string {
  const palabras = nombre.split(/\s+/).filter((p) => !/^(asesor[ií]a|gestor[ií]a|despacho|de|y|s\.?l\.?|,)$/i.test(p))
  return palabras.length === 1 ? palabras[0] : palabras.map((p) => p[0]).join('').toUpperCase().slice(0, 4) || nombre
}


/** La línea de las teclas de la ventana (maqueta E7). */
export const TECLAS: readonly [string, string][] = [['↑ ↓', 'moverse'], ['Intro', 'abre'], ['F', 'fija la marcada arriba'], ['Esc', 'cierra']]

// ── Varias cuentas (arreglo E7a, 08/12) ─────────────────────────────────────────────────────────────────────────────
// conta_seleccion_empresas da un solo despacho (el de la cuenta abierta o el primero de los suyos). Quien está en varias
// cuentas ve arriba una pestaña por cuenta: la del despacho, con su lista; las demás, con sus empresas de Sumied (las de
// mis_empresas). Abrir una de otra cuenta abre esa cuenta entera, como el desplegable de antes. Con una sola cuenta, nada.

export interface Pestana { id: string; nombre: string; n: number; abierta: boolean }

/** ¿Sale la fila de pestañas? Con más de una cuenta. */
export const conPestanas = (cuentas: CuentaMia[]): boolean => cuentas.length > 1

/** Las pestañas: una por cuenta, en el orden de mis_empresas; la del despacho cuenta las de su lista. */
export function pestanas(cuentas: CuentaMia[], lista: ListaSeleccion | null): Pestana[] {
  const desp = lista?.despacho?.id ?? null
  return cuentas.map((c) => ({
    id: c.account_id, nombre: c.nombre, abierta: c.activa,
    n: c.account_id === desp ? lista!.empresas.filter((e) => e.activa).length : c.sociedades.length,
  }))
}

/** La pestaña al abrir la ventana: la cuenta abierta; si no está entre las suyas, la del despacho; si no, la primera. */
export function vistaDeFabrica(cuentas: CuentaMia[], cuentaAbierta: string | null, lista: ListaSeleccion | null): string | null {
  if (cuentaAbierta && cuentas.some((c) => c.account_id === cuentaAbierta)) return cuentaAbierta
  return lista?.despacho?.id ?? cuentas[0]?.account_id ?? null
}

/** ¿La pestaña es la lista que da la base tal cual (con sus fijadas, últimas, códigos y responsables)? */
export function esLaDeLaBase(vista: string | null, cuentas: CuentaMia[], lista: ListaSeleccion | null): boolean {
  return !conPestanas(cuentas) || !vista || vista === (lista?.despacho?.id ?? null)
}

/**
 * Las empresas de la pestaña. La del despacho (o con una sola cuenta): la lista de la base tal cual. Otra cuenta: las
 * filas de la base de esa cuenta (sin despacho, la base ya las trae con su NIF y su estrella) y, las que no vengan, de
 * mis_empresas (nombre y razón social; se abren igual).
 */
export function filasDeLaVista(vista: string | null, cuentas: CuentaMia[], lista: ListaSeleccion | null): EmpresaLista[] {
  if (esLaDeLaBase(vista, cuentas, lista)) return lista?.empresas ?? []
  const c = cuentas.find((x) => x.account_id === vista)
  if (!c) return []
  const deLaBase = (lista?.despacho ? [] : lista?.empresas ?? []).filter((e) => e.cuenta === c.account_id)
  const ya = new Set(deLaBase.map((e) => e.empresa))
  const resto: EmpresaLista[] = c.sociedades.filter((so) => !ya.has(so.id)).map((so) => ({
    registro: null, codigo: null, origen: 'sumied', empresa: so.id, cuenta: c.account_id, cuentaNombre: c.nombre,
    nombre: so.razon_social || so.nombre, comercial: so.nombre || null, nif: null, poblacion: null, provincia: null,
    activa: true, puedeAbrir: true, contabilidadDesde: null, ejercicioAbierto: null, responsable: null, responsableNombre: null,
    fijada: false, abiertaEn: null, ultimaEn: null, ultimaQuien: null,
  }))
  return [...deLaBase, ...resto]
}
