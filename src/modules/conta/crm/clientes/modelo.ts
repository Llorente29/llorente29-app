// src/modules/conta/crm/clientes/modelo.ts
//
// CRM22 · Módulo 3 del mapa del CRM (Fichas), PR 2 de 5: la LISTA DE CLIENTES. Lo que no necesita base ni navegador
// (tests/unit/modules/conta/crm/clientes.test.ts). Los datos salen de la identidad única del CRM21: el cliente (party),
// su estado ESTIMADO (conta_crm_cliente_estado), sus fuentes externas (conta_crm_fuente) y los duplicados propuestos
// (conta_crm_duplicado). Aquí solo se leen; nada se escribe, ni en Sumied ni en Bitrix24.
//
// Regla 7 del proyecto: la lista no esconde ninguna fila. Un filtro es una elección de quien mira (y cada uno dice
// cuántos son); el orden decide lo que sale primero, nunca lo que existe.

/** Una fila de conta_crm_cliente_estado con su cliente. */
import type { ListaExcel } from '@/modules/conta/crm/listas/excel'
import { normalizarTelefono } from '@/modules/conta/crm/modelo'

export interface FilaEstado {
  party_id: string
  estado: 'activo' | 'inactivo'
  estimado: boolean
  revisar: boolean
  porque: string
  cobro_al_mes: number | string | null
  solo_renta: boolean
  fuentes: number
  party: { name: string | null; tax_id: string | null; archived_at: string | null } | null
}

/** Lo que se sabe de contacto de un cliente, sacado de sus empresas en el CRM externo. */
export interface Contacto { correo: string | null; telefono: string | null; url: string | null }

export type ClaseDuplicado = 'confirmar' | 'revisar'

export interface Cliente {
  id: string
  nombre: string
  nif: string | null
  estado: 'activo' | 'inactivo'
  estimado: boolean
  revisar: boolean
  porque: string
  cobroAlMes: number | null
  soloRenta: boolean
  fuentes: number
  archivado: boolean
  correo: string | null
  telefono: string | null
  urlExterna: string | null
  duplicado: ClaseDuplicado | null
  /** SUS1 · Suspendido por impago en alguna empresa (lo marca la pantalla con conta_clientes_suspendidos). */
  suspendido?: boolean
}

export type Filtro = 'todos' | 'activos' | 'inactivos' | 'revisar' | 'solo_renta' | 'duplicados' | 'suspendidos'
export type Orden = 'nombre' | 'cobro' | 'revisar'

export const FILTROS: { id: Filtro; etiqueta: string }[] = [
  { id: 'activos', etiqueta: 'Activos' },
  { id: 'inactivos', etiqueta: 'Inactivos' },
  { id: 'revisar', etiqueta: 'Por revisar' },
  { id: 'solo_renta', etiqueta: 'Solo renta' },
  { id: 'duplicados', etiqueta: 'Posibles duplicados' },
  { id: 'suspendidos', etiqueta: 'Suspendidos' },
  { id: 'todos', etiqueta: 'Todos' },
]

const aNumero = (v: number | string | null): number | null => {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

/** Une las tres lecturas en una fila por cliente. De duplicados, la clase más urgente (confirmar antes que revisar). */
export function armarClientes(
  estados: FilaEstado[],
  contactos: ReadonlyMap<string, Contacto>,
  duplicados: ReadonlyMap<string, ClaseDuplicado>,
): Cliente[] {
  return estados.map((e) => {
    const c = contactos.get(e.party_id)
    return {
      id: e.party_id,
      nombre: (e.party?.name ?? '').trim() || 'Sin nombre',
      nif: e.party?.tax_id?.trim() || null,
      estado: e.estado,
      estimado: e.estimado,
      revisar: e.revisar,
      porque: e.porque,
      cobroAlMes: aNumero(e.cobro_al_mes),
      soloRenta: e.solo_renta,
      fuentes: e.fuentes,
      archivado: !!e.party?.archived_at,
      correo: c?.correo ?? null,
      telefono: c?.telefono ?? null,
      urlExterna: c?.url ?? null,
      duplicado: duplicados.get(e.party_id) ?? null,
    }
  })
}

/** Una fila de duplicados abiertos → por cliente, la clase más urgente. `relacion` no es duplicado y no entra. */
export function duplicadosPorCliente(
  filas: { clase: string; a_party: string | null; b_party: string | null }[],
): Map<string, ClaseDuplicado> {
  const m = new Map<string, ClaseDuplicado>()
  for (const f of filas) {
    if (f.clase !== 'confirmar' && f.clase !== 'revisar') continue
    for (const p of [f.a_party, f.b_party]) {
      if (!p) continue
      if (m.get(p) !== 'confirmar') m.set(p, f.clase)
    }
  }
  return m
}

/** Contacto por cliente: de sus empresas en el CRM externo, el primer correo, teléfono y enlace que haya. */
export function contactosPorCliente(
  filas: { party_id: string | null; correo: string | null; telefono: string | null; url: string | null }[],
): Map<string, Contacto> {
  const m = new Map<string, Contacto>()
  for (const f of filas) {
    if (!f.party_id) continue
    const antes = m.get(f.party_id)
    m.set(f.party_id, {
      correo: antes?.correo || f.correo?.trim() || null,
      telefono: antes?.telefono || f.telefono?.trim() || null,
      url: antes?.url || f.url || null,
    })
  }
  return m
}

export function cumple(c: Cliente, f: Filtro): boolean {
  switch (f) {
    case 'todos': return true
    case 'activos': return c.estado === 'activo'
    case 'inactivos': return c.estado === 'inactivo'
    case 'revisar': return c.revisar
    case 'solo_renta': return c.soloRenta
    case 'duplicados': return c.duplicado !== null
    case 'suspendidos': return !!c.suspendido
  }
}

export function contarPorFiltro(clientes: readonly Cliente[]): Record<Filtro, number> {
  const n: Record<Filtro, number> = { todos: clientes.length, activos: 0, inactivos: 0, revisar: 0, solo_renta: 0, duplicados: 0, suspendidos: 0 }
  for (const c of clientes) {
    if (c.estado === 'activo') n.activos++; else n.inactivos++
    if (c.revisar) n.revisar++
    if (c.soloRenta) n.solo_renta++
    if (c.duplicado) n.duplicados++
    if (c.suspendido) n.suspendidos++
  }
  return n
}

const sinAcentos = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('es-ES')
const soloAlfanum = (t: string) => sinAcentos(t).replace(/[^a-z0-9]/g, '')

/** Buscar por nombre, NIF, correo o teléfono: sin mayúsculas, sin acentos, y el NIF o el teléfono con o sin espacios y guiones. */
export function buscarClientes(clientes: readonly Cliente[], texto: string): Cliente[] {
  const t = sinAcentos(texto.trim())
  if (!t) return [...clientes]
  const palabras = t.split(/\s+/).filter(Boolean)
  const compacto = soloAlfanum(texto)
  const sinPais = /^\+?[\d\s().-]{9,}$/.test(texto.trim()) ? normalizarTelefono(texto)?.replace(/^\+34/, '') : null
  return clientes.filter((c) => {
    const pajar = sinAcentos([c.nombre, c.correo ?? ''].join(' '))
    if (palabras.every((p) => pajar.includes(p))) return true
    // «+34 612…» encuentra al que está apuntado sin el 34, y al revés.
    if (sinPais && c.telefono && normalizarTelefono(c.telefono)?.includes(sinPais)) return true
    return compacto.length >= 3 && [c.nif, c.telefono].some((v) => !!v && soloAlfanum(v).includes(compacto))
  })
}

/** El orden: «nombre» A→Z; «cobro» de más a menos al mes (sin cobro, al final); «revisar» lo dudoso primero. */
export function ordenarClientes(clientes: readonly Cliente[], orden: Orden): Cliente[] {
  const porNombre = (a: Cliente, b: Cliente) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' })
  const copia = [...clientes]
  if (orden === 'cobro') return copia.sort((a, b) => (b.cobroAlMes ?? -1) - (a.cobroAlMes ?? -1) || porNombre(a, b))
  if (orden === 'revisar') {
    const peso = (c: Cliente) => (c.suspendido ? 0 : c.revisar ? 1 : c.duplicado ? 2 : 3)
    return copia.sort((a, b) => peso(a) - peso(b) || porNombre(a, b))
  }
  return copia.sort(porNombre)
}

export function euros(n: number): string {
  return n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: n % 1 === 0 ? 0 : 2, useGrouping: 'always' })
}

/** La frase de debajo del título. */
export function resumenClientes(n: Record<Filtro, number>, cobroAlMes: number): string {
  if (n.todos === 0) return 'Aún no hay clientes en esta cuenta.'
  const s = (k: number, uno: string, varios: string) => `${k.toLocaleString('es-ES', { useGrouping: 'always' })} ${k === 1 ? uno : varios}`
  return `${s(n.todos, 'cliente', 'clientes')}: ${s(n.activos, 'activo', 'activos')} (${euros(cobroAlMes)} al mes en cuotas) y ${s(n.inactivos, 'inactivo', 'inactivos')}. El estado es una estimación.`
}

/** SUS1 · Marca los clientes suspendidos (los que están en el conjunto). No quita ni añade filas. */
export function marcarSuspendidos(clientes: readonly Cliente[], suspendidos: ReadonlySet<string>): Cliente[] {
  if (!suspendidos.size) return clientes.map((c) => (c.suspendido ? { ...c, suspendido: false } : c))
  return clientes.map((c) => (suspendidos.has(c.id) ? { ...c, suspendido: true } : c.suspendido ? { ...c, suspendido: false } : c))
}

/** CRML1 · La lista de clientes en Excel, tal como se ve (con su filtro, su búsqueda y su orden) y entera. */
export function excelDeListaClientes(nombre: string, lista: readonly Cliente[]): ListaExcel {
  const si = (v: unknown) => (v ? 'Sí' : null)
  return {
    nombre, columnas: ['Cliente', 'NIF', 'Estado', 'Por qué', 'Al mes', 'Teléfono', 'Correo', 'Suspendido', 'Por revisar', 'Solo renta', 'Posible duplicado', 'Archivado'],
    filas: lista.map((c) => [c.nombre, c.nif, `${c.estado === 'activo' ? 'Activo' : 'Inactivo'}${c.estimado ? ' (estimado)' : ''}`, c.porque, c.cobroAlMes ? { cent: Math.round(c.cobroAlMes * 100) } : null,
      c.telefono, c.correo, si(c.suspendido), si(c.revisar), si(c.soloRenta), si(c.duplicado), si(c.archivado)]),
  }
}


/* ── CLI27 · La lista como tabla de CRM ─────────────────────────────────────────────────────────────────────────────── */

/** Lo que la tabla enseña de cada cliente además de su estado (conta_crm_clientes_lista). */
export interface ExtraCliente {
  cobra: string | null; contable: string | null; debe_cent: number; tareas: number
  situacion: string | null; ultimo_mes: string | null; ultimo_cent: number | null
}
/** Cada cliente está en un grupo y solo en uno: los cinco suman «Todos». */
export type Grupo = 'activos' | 'revisar' | 'solo_renta' | 'bajas' | 'sin_clasificar'
export const GRUPOS: { id: Grupo | 'todos'; etiqueta: string }[] = [
  { id: 'activos', etiqueta: 'Activos' }, { id: 'revisar', etiqueta: 'Por revisar' }, { id: 'solo_renta', etiqueta: 'Solo renta' },
  { id: 'bajas', etiqueta: 'Bajas' }, { id: 'sin_clasificar', etiqueta: 'Sin clasificar' }, { id: 'todos', etiqueta: 'Todos' },
]
export function grupoDe(c: Cliente, x?: ExtraCliente): Grupo {
  if (c.estado === 'activo') return 'activos'
  if (c.revisar) return 'revisar'
  if (c.soloRenta) return 'solo_renta'
  return x?.situacion === 'baja' ? 'bajas' : 'sin_clasificar'
}
/** Una sociedad, por la letra de su NIF. Sin NIF no se sabe. */
export const esSociedad = (nif: string | null): boolean | null => (nif ? /^[A-HJNP-SUVW]/i.test(nif) : null)
