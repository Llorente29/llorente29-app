// src/modules/conta/seleccion/modelo.ts
//
// E7a · «Selección de empresa» (maqueta E7, estados 1, 1b, 2 y 3; decisión de Julio del 08/12): lo que se ve, sin React
// ni base. La lista viene de conta_seleccion_empresas (migración 20261216T0100): con despacho, sus empresas; sin despacho,
// las de las cuentas de quien entra. Aquí: buscar por código, nombre o NIF; los filtros; las fijadas, las últimas y todas;
// el contador; moverse con las flechas; y lo que se resalta de lo buscado.
// Arreglo E7a (08/12): quien está en varias cuentas (mis_empresas) elige arriba de la ventana la cuenta cuyas empresas ve,
// con una pestaña por cuenta (vistaDeFabrica, pestanas, filasDeCuenta), como dejaba el desplegable de antes.
// E7a2 (08/12): la pestaña de un despacho enseña su lista COMPLETA aunque no sea la cuenta abierta
// (conta_seleccion_empresas_de); las cuentas que cuelgan de la lista de un despacho tuyo no tienen pestaña; con más de
// cinco, un desplegable «Cuenta» con buscador. Y para 1.000 empresas: lo que se busca, precalculado (encaja).
// E7b (09/12): con la lista leída de ERP10, lo que le lleva el despacho a cada empresa (Laboral, Contabilidad,
// Obligaciones, Facturación, Renta), su alta y su baja, si ya no está en ERP10, sus filtros (encendidos solo cuando hay
// datos) y «Lista del despacho al día con ERP10 · hace N min».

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
  /** E7b · Lo que dice ERP10 (null: la lista de ERP10 aún no la ha traído). */
  erp10: Erp10Empresa | null
  /** E7b · Estaba en ERP10 y la última lectura ya no la trae (desde cuándo). */
  faltaEnErp10: string | null
}

/** E7b · La contabilidad que le lleva el despacho, como los filtros de ERP10. */
export type Contabilidad = 'general' | 'directa' | 'modulos'

/** E7b · Lo que le lleva el despacho a una empresa, según ERP10, y su alta y baja. */
export interface Erp10Empresa {
  laboral: boolean
  contabilidad: Contabilidad | null
  obligaciones: boolean
  renta: boolean
  facturacion: boolean
  facturacionServicios: boolean
  alta: string | null
  baja: string | null
}

/** E7b · La última lectura de la lista de ERP10 del despacho. */
export interface LecturaErp10 { leidaEn: string; total: number; nuevas: number; cambiadas: number; bajas: number; faltan: number; codigoRepetido: string[] }

export interface Despacho {
  id: string
  nombre: string
  logo: string | null
  empresasDe: 'erp10' | 'sumied'
  administrador: boolean
  /** E7b · Tiene la conexión con la lista de ERP10 (las claves, en el Vault: aquí no se sabe si están). */
  erp10Conexion: boolean
  /** E7b · La última lectura de la lista de ERP10 (null: nunca). */
  erp10Lectura: LecturaErp10 | null
}

/** Un despacho de quien entra, con cuántas empresas activas tiene su lista (para su pestaña). */
export interface DespachoMio { id: string; nombre: string; activas: number }

export interface ListaSeleccion {
  despacho: Despacho | null
  empresas: EmpresaLista[]
  /** Los despachos de quien entra (E7a2). */
  despachos: DespachoMio[]
  /** Sus cuentas cuyas empresas están todas en la lista de un despacho suyo: se abren desde esa lista (E7a2). */
  cuentasEnDespacho: { cuenta: string; despacho: string }[]
}

export interface Filtros {
  /** «Incluir no activas». */
  noActivas: boolean
  /** Responsable: null, todos; si no, el id de la persona (o 'sin' para las que no tienen). */
  responsable: string | null
  /** E7b · Los filtros de ERP10 (lo que le lleva el despacho). Encendido: solo las que lo tienen. */
  laboral: boolean
  /** Contabilidad: General, Directa y Módulos (con varios, cualquiera de ellos). */
  general: boolean
  directa: boolean
  modulos: boolean
  obligaciones: boolean
  /** Facturación de servicios. */
  servicios: boolean
}

export const FILTROS_DE_FABRICA: Filtros = { noActivas: false, responsable: null, laboral: false, general: false, directa: false, modulos: false, obligaciones: false, servicios: false }

/** E7b · Los filtros de ERP10, en el orden de la barra. */
export const FILTROS_ERP10 = ['laboral', 'general', 'directa', 'modulos', 'obligaciones', 'servicios'] as const
export type FiltroErp10 = (typeof FILTROS_ERP10)[number]

/** E7b · ¿Hay algo de ERP10 en esta lista? Sin eso, sus filtros y columnas no tienen datos (se ven apagados). */
export const conDatosErp10 = (xs: readonly EmpresaLista[]): boolean => xs.some((e) => e.erp10 !== null)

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
  const objetos = (v: unknown) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') as Record<string, unknown>[] : [])
  return {
    despachos: objetos(o.despachos).filter((x) => s(x.id)).map((x) => ({
      id: String(x.id), nombre: s(x.nombre) ?? 'Despacho', activas: typeof x.activas === 'number' ? x.activas : Number(x.activas) || 0,
    })),
    cuentasEnDespacho: objetos(o.cuentas_en_despacho).filter((x) => s(x.cuenta) && s(x.despacho))
      .map((x) => ({ cuenta: String(x.cuenta), despacho: String(x.despacho) })),
    despacho: d && s(d.id) ? {
      id: String(d.id), nombre: s(d.nombre) ?? 'Despacho', logo: s(d.logo),
      empresasDe: d.empresas_de === 'erp10' ? 'erp10' : 'sumied', administrador: d.administrador === true,
      erp10Conexion: d.erp10_conexion === true, erp10Lectura: lecturaDeLaBase(d.erp10_lectura),
    } : null,
    empresas: filas.map((f) => ({
      registro: s(f.registro), codigo: s(f.codigo), origen: f.origen === 'erp10' ? 'erp10' : 'sumied',
      empresa: s(f.empresa), cuenta: s(f.cuenta), cuentaNombre: s(f.cuenta_nombre),
      nombre: s(f.nombre) ?? 'Sin nombre', comercial: s(f.comercial), nif: s(f.nif),
      poblacion: s(f.poblacion), provincia: s(f.provincia), activa: f.activa !== false, puedeAbrir: f.puede_abrir === true,
      contabilidadDesde: s(f.contabilidad_desde), ejercicioAbierto: f.ejercicio_abierto == null ? null : String(f.ejercicio_abierto),
      responsable: s(f.responsable), responsableNombre: s(f.responsable_nombre),
      fijada: f.fijada === true, abiertaEn: s(f.abierta_en), ultimaEn: s(f.ultima_en), ultimaQuien: s(f.ultima_quien),
      erp10: erp10DeLaBase(f.erp10), faltaEnErp10: s(f.erp10_falta_desde),
    })),
  }
}

/** E7b · Lo de ERP10 de una fila (null si no viene). */
export function erp10DeLaBase(v: unknown): Erp10Empresa | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const o = v as Record<string, unknown>
  const c = o.contabilidad
  return {
    laboral: o.laboral === true, contabilidad: c === 'general' || c === 'directa' || c === 'modulos' ? c : null,
    obligaciones: o.obligaciones === true, renta: o.renta === true, facturacion: o.facturacion === true,
    facturacionServicios: o.facturacion_servicios === true, alta: s(o.alta), baja: s(o.baja),
  }
}

/** E7b · La última lectura (null si no hay). */
export function lecturaDeLaBase(v: unknown): LecturaErp10 | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const o = v as Record<string, unknown>
  const leidaEn = s(o.leida_en)
  if (!leidaEn) return null
  const n = (k: string) => (typeof o[k] === 'number' ? o[k] as number : Number(o[k]) || 0)
  return { leidaEn, total: n('total'), nuevas: n('nuevas'), cambiadas: n('cambiadas'), bajas: n('bajas'), faltan: n('faltan'),
    codigoRepetido: Array.isArray(o.codigo_repetido) ? (o.codigo_repetido as unknown[]).map(String) : [] }
}

/** E7b · «General», «Directa» o «Módulos». */
export const CONTABILIDAD: Record<Contabilidad, string> = { general: 'General', directa: 'Directa', modulos: 'Módulos' }

/** E7b · «hace un momento», «hace 4 min», «hace 3 h», «ayer, 18:40» o «03/12/2026, 10:05». */
export function haceCuanto(iso: string | null, ahora: Date = new Date()): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const min = Math.floor((ahora.getTime() - d.getTime()) / 60_000)
  if (min < 1) return 'hace un momento'
  if (min < 60) return `hace ${min} min`
  if (min < 12 * 60) return `hace ${Math.floor(min / 60)} h`
  return cuando(iso, ahora)
}

/** E7b · La línea de la lista de ERP10 (pie de la ventana y barra de Despacho › Empresas). null: no va (no viene de ERP10). */
export function lineaErp10(d: Despacho | null, ahora: Date = new Date(), larga = true): { texto: string; apagada: boolean } | null {
  if (!d || d.empresasDe !== 'erp10') return null
  if (!d.erp10Conexion) return { texto: larga ? 'Lista del despacho sin conectar con ERP10' : 'Sin conectar con ERP10', apagada: true }
  if (!d.erp10Lectura) return { texto: larga ? 'Lista del despacho aún sin leer de ERP10' : 'Aún sin leer de ERP10', apagada: true }
  const h = haceCuanto(d.erp10Lectura.leidaEn, ahora)
  return { texto: larga ? `Lista del despacho al día con ERP10 · ${h}` : `Al día con ERP10 · ${h}`, apagada: false }
}

/** La clave de una fila (la empresa de Sumied o, si aún no está, su registro). */
export const claveDe = (e: EmpresaLista): string => e.empresa ?? e.registro ?? `${e.codigo}:${e.nombre}`

/** Para buscar: sin acentos, en minúscula y sin espacios, puntos ni guiones en el NIF. */
export function normal(t: string): string {
  return t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

// Lo que se busca de cada fila, calculado una vez por fila (E7a2: con 1.000 empresas, cada tecla no vuelve a quitar
// acentos a 3.000 textos). Se va solo cuando la fila se va (la lista se vuelve a leer: filas nuevas).
const BUSCABLE = new WeakMap<EmpresaLista, { textos: string[]; nif: string }>()
function buscable(e: EmpresaLista): { textos: string[]; nif: string } {
  let b = BUSCABLE.get(e)
  if (!b) {
    b = { textos: [e.codigo ?? '', e.nombre, e.comercial ?? ''].map(normal), nif: (e.nif ?? '').replace(/[\s.-]/g, '').toLowerCase() }
    BUSCABLE.set(e, b)
  }
  return b
}

/** ¿Encaja con lo buscado? Por código, razón social, nombre comercial o NIF (el NIF sin espacios ni guiones). */
export function encaja(e: EmpresaLista, busca: string): boolean {
  const q = normal(busca.trim())
  if (!q) return true
  const b = buscable(e)
  return b.textos.some((x) => x.includes(q)) || (!!b.nif && b.nif.includes(q.replace(/[\s.-]/g, '')))
}

/** Las que pasan los filtros (sin lo buscado). */
export function pasaFiltros(e: EmpresaLista, f: Filtros): boolean {
  if (!f.noActivas && !e.activa) return false
  // E7b · Los de ERP10: encendido, solo las que lo tienen (la contabilidad, cualquiera de las encendidas).
  const x = e.erp10
  if (f.laboral && !x?.laboral) return false
  if ((f.general || f.directa || f.modulos) && !(x?.contabilidad && f[x.contabilidad])) return false
  if (f.obligaciones && !x?.obligaciones) return false
  if (f.servicios && !x?.facturacionServicios) return false
  if (f.responsable === 'sin') return !e.responsable
  if (f.responsable) return e.responsable === f.responsable
  return true
}

// Un solo comparador para toda la lista (E7a2: localeCompare con opciones crea uno en cada comparación; con 1.000
// empresas eran 10.000 por tecla).
const COTEJO_CODIGO = new Intl.Collator('es', { numeric: true })
const COTEJO_NOMBRE = new Intl.Collator('es')

/** Por código (los que tienen, de menor a mayor; numéricos como números) y, sin código, por nombre. */
export function enOrden(a: EmpresaLista, b: EmpresaLista): number {
  if (a.codigo && b.codigo) return COTEJO_CODIGO.compare(a.codigo, b.codigo)
  if (a.codigo) return -1
  if (b.codigo) return 1
  return COTEJO_NOMBRE.compare(a.nombre, b.nombre)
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
  if (!e.empresa) return 'Esta empresa está solo en ERP10: aún no lleva su contabilidad en Sumied. Traerla de ERP10 aún no está en Sumied.'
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

// ── Varias cuentas (arreglo E7a y E7a2, 08/12) ──────────────────────────────────────────────────────────────────────
// Quien está en varias cuentas ve arriba una pestaña por cuenta. La de un despacho, con su lista COMPLETA (la de la base,
// conta_seleccion_empresas_de); las cuentas cuyas empresas están todas en la lista de un despacho suyo (un cliente con su
// propia cuenta) no tienen pestaña: se abren desde esa lista. Con más de cinco, un desplegable «Cuenta» con buscador.
// Abrir una de otra cuenta abre esa cuenta entera. Con una sola pestaña (o una sola cuenta), nada nuevo.

export interface Pestana { id: string; nombre: string; n: number; abierta: boolean; despacho: boolean }

/** Más de estas pestañas no caben: un desplegable «Cuenta» con buscador. */
export const MAX_PESTANAS = 5

/** La cuenta (que no es despacho) → el despacho de cuya lista cuelga. */
export function colgadas(lista: ListaSeleccion | null): Map<string, string> {
  const desp = new Set((lista?.despachos ?? []).map((d) => d.id))
  return new Map((lista?.cuentasEnDespacho ?? []).filter((x) => desp.has(x.despacho)).map((x) => [x.cuenta, x.despacho]))
}

/**
 * Las pestañas: una por cuenta, en el orden de mis_empresas, sin las que cuelgan de un despacho tuyo. La de un despacho
 * cuenta las activas de su lista; las demás, sus empresas de Sumied. El punto («abierta») va en la cuenta abierta o, si
 * cuelga de un despacho, en el despacho.
 */
export function pestanas(cuentas: CuentaMia[], lista: ListaSeleccion | null): Pestana[] {
  const cuelga = colgadas(lista)
  const desp = new Map((lista?.despachos ?? []).map((d) => [d.id, d]))
  // Una base de antes de la E7a2 (sin «despachos»): el despacho que da, con su lista.
  if (lista?.despacho && !desp.has(lista.despacho.id)) {
    desp.set(lista.despacho.id, { id: lista.despacho.id, nombre: lista.despacho.nombre, activas: lista.empresas.filter((e) => e.activa).length })
  }
  const abiertaCuelga = cuentas.find((c) => c.activa && cuelga.has(c.account_id))
  const despachoDeLaAbierta = abiertaCuelga ? cuelga.get(abiertaCuelga.account_id) : undefined
  return cuentas.filter((c) => !cuelga.has(c.account_id)).map((c) => {
    const d = desp.get(c.account_id)
    return {
      id: c.account_id, nombre: c.nombre, despacho: !!d,
      abierta: c.activa || c.account_id === despachoDeLaAbierta,
      n: d ? d.activas : c.sociedades.length,
    }
  })
}

/** ¿Sale la fila de pestañas (o el desplegable)? Con más de una. */
export const conPestanas = (ps: Pestana[]): boolean => ps.length > 1

/** ¿Desplegable «Cuenta» en vez de pestañas? Con más de cinco. */
export const conDesplegable = (ps: Pestana[]): boolean => ps.length > MAX_PESTANAS

/**
 * La pestaña al abrir la ventana: la cuenta abierta; si cuelga de un despacho, ese despacho; si no, el despacho que da la
 * base; si no, la primera.
 */
export function vistaDeFabrica(ps: Pestana[], cuentaAbierta: string | null, lista: ListaSeleccion | null): string | null {
  const hay = (id: string | null | undefined): id is string => !!id && ps.some((p) => p.id === id)
  if (hay(cuentaAbierta)) return cuentaAbierta
  const d = cuentaAbierta ? colgadas(lista).get(cuentaAbierta) : undefined
  if (hay(d)) return d
  if (hay(lista?.despacho?.id)) return lista!.despacho!.id
  return ps[0]?.id ?? lista?.despacho?.id ?? null
}

/**
 * Qué lista enseña la pestaña:
 *   · 'base'     la que da la base sin pedir despacho (con una sola pestaña, siempre; o la pestaña de ese despacho);
 *   · 'despacho' la lista completa de OTRO despacho tuyo (conta_seleccion_empresas_de con su id);
 *   · 'cuenta'   una cuenta que no es despacho (filasDeCuenta).
 */
export function queLista(vista: string | null, ps: Pestana[], lista: ListaSeleccion | null): 'base' | 'despacho' | 'cuenta' {
  if (!conPestanas(ps) || !vista || vista === (lista?.despacho?.id ?? null)) return 'base'
  return ps.find((p) => p.id === vista)?.despacho ? 'despacho' : 'cuenta'
}

/**
 * Las empresas de una cuenta que no es despacho: las filas de la base de esa cuenta (sin despacho, la base ya las trae
 * con su NIF y su estrella) y, las que no vengan, de mis_empresas (nombre y razón social; se abren igual).
 */
export function filasDeCuenta(c: CuentaMia | null, lista: ListaSeleccion | null): EmpresaLista[] {
  if (!c) return []
  const deLaBase = (lista?.despacho ? [] : lista?.empresas ?? []).filter((e) => e.cuenta === c.account_id)
  const ya = new Set(deLaBase.map((e) => e.empresa))
  const resto: EmpresaLista[] = c.sociedades.filter((so) => !ya.has(so.id)).map((so) => ({
    registro: null, codigo: null, origen: 'sumied', empresa: so.id, cuenta: c.account_id, cuentaNombre: c.nombre,
    nombre: so.razon_social || so.nombre, comercial: so.nombre || null, nif: null, poblacion: null, provincia: null,
    activa: true, puedeAbrir: true, contabilidadDesde: null, ejercicioAbierto: null, responsable: null, responsableNombre: null,
    fijada: false, abiertaEn: null, ultimaEn: null, ultimaQuien: null, erp10: null, faltaEnErp10: null,
  }))
  return [...deLaBase, ...resto]
}

/** Las pestañas que encajan con lo buscado en el desplegable «Cuenta» (por nombre, sin acentos). */
export function cuentasQueEncajan(ps: Pestana[], busca: string): Pestana[] {
  const q = normal(busca.trim())
  return q ? ps.filter((p) => normal(p.nombre).includes(q)) : ps
}

// ── Muchas filas (E7a2): la rejilla solo pinta las que se ven ─────────────────────────────────────────────────────────

/** Desde cuántas filas (con los títulos de grupo) la rejilla pinta solo las que se ven. Por debajo, todas, como siempre. */
export const UMBRAL_VIRTUAL = 150

/** Cuántas filas de más se pintan por encima y por debajo de lo que se ve (para que al rodar no se vea el hueco). */
export const MARGEN_VIRTUAL = 12

/** Dónde empieza cada fila (en px, desde el principio del cuerpo de la tabla) y el alto total, con los altos de cada una. */
export function posiciones(altos: number[]): { desde: number[]; total: number } {
  const desde = new Array<number>(altos.length)
  let y = 0
  for (let k = 0; k < altos.length; k++) { desde[k] = y; y += altos[k] }
  return { desde, total: y }
}

/** Las filas que hay que pintar: [primera, última + 1), para lo que se ve entre `arriba` y `arriba + alto` (px). */
export function tramo(desde: number[], total: number, arriba: number, alto: number, margen = MARGEN_VIRTUAL): [number, number] {
  const n = desde.length
  if (n === 0) return [0, 0]
  const y0 = Math.max(0, Math.min(arriba, total))
  const y1 = Math.max(y0, Math.min(arriba + Math.max(alto, 0), total))
  // La primera que empieza después de y: búsqueda binaria.
  const primeraDespues = (y: number) => { let a = 0; let b = n; while (a < b) { const m = (a + b) >> 1; if (desde[m] <= y) a = m + 1; else b = m } return a }
  const ini = Math.max(0, primeraDespues(y0) - 1 - margen)
  const fin = Math.min(n, primeraDespues(y1) + margen)
  return [ini, fin]
}

/** Lo que tiene que rodar el contenedor para que se vea la fila [y, y + alto) (null: ya se ve). */
export function rodarPara(y: number, alto: number, arriba: number, visible: number): number | null {
  if (y < arriba) return y
  if (y + alto > arriba + visible) return y + alto - visible
  return null
}

/** Lo que pinta la rejilla, en orden: el título de un grupo o una empresa (con su número al recorrer). */
export type Pieza = { tipo: 'grupo'; g: Grupo } | { tipo: 'fila'; g: Grupo; e: EmpresaLista; yo: number }

/** Los grupos, en una sola fila de piezas (títulos y empresas), como se pintan. */
export function piezasDe(grupos: Grupo[]): Pieza[] {
  const out: Pieza[] = []
  let yo = 0
  for (const g of grupos) {
    if (g.titulo) out.push({ tipo: 'grupo', g })
    for (const e of g.filas) out.push({ tipo: 'fila', g, e, yo: yo++ })
  }
  return out
}

/**
 * La estrella recién puesta, mientras una lectura vieja pueda traerla como estaba. `hasta`: el número de la última lectura
 * salida cuando la base contestó (null: aún sin contestar).
 */
export type EstrellasPendientes = Map<string, { fijada: boolean; hasta: number | null }>

/**
 * Lo que llega de la lectura número `n`, con las estrellas pendientes encima. Una lectura salida DESPUÉS de que la base
 * guardara la estrella ya es la verdad: la estrella deja de estar pendiente (se borra del mapa).
 */
export function conEstrellas(l: ListaSeleccion, n: number, estrellas: EstrellasPendientes): ListaSeleccion {
  for (const [id, x] of estrellas) if (x.hasta !== null && n > x.hasta) estrellas.delete(id)
  if (!estrellas.size) return l
  return { ...l, empresas: l.empresas.map((e) => { const x = e.empresa ? estrellas.get(e.empresa) : undefined; return x ? { ...e, fijada: x.fijada } : e }) }
}

/** Las empresas con las que se puede probar: en la lista del despacho y con código numérico; las de laboral, primero. */
export function empresasParaProbar(xs: readonly EmpresaLista[]): EmpresaLista[] {
  return xs.filter((e) => e.registro && e.codigo && /^\d+$/.test(e.codigo))
    .sort((a, b) => Number(!!b.erp10?.laboral) - Number(!!a.erp10?.laboral) || Number(a.codigo) - Number(b.codigo))
}
