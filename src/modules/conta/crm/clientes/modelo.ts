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

export function euros(n: number): string {
  return n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: n % 1 === 0 ? 0 : 2, useGrouping: 'always' })
}

/** SUS1 · Marca los clientes suspendidos (los que están en el conjunto). No quita ni añade filas. */
export function marcarSuspendidos(clientes: readonly Cliente[], suspendidos: ReadonlySet<string>): Cliente[] {
  if (!suspendidos.size) return clientes.map((c) => (c.suspendido ? { ...c, suspendido: false } : c))
  return clientes.map((c) => (suspendidos.has(c.id) ? { ...c, suspendido: true } : c.suspendido ? { ...c, suspendido: false } : c))
}

/* ── CLI27 · La lista como tabla de CRM ─────────────────────────────────────────────────────────────────────────────── */

/** Lo que la tabla enseña de cada cliente además de su estado (conta_crm_clientes_lista). */
export interface ExtraCliente {
  /** Las empresas que le cobran una cuota en marcha o a las que paga por transferencia. */
  cobra: string[]
  /** CLI29 · Paga cada mes por transferencia o Bizum, sin cuota domiciliada. */
  transferencia?: boolean
  contable: string | null; tareas: number
  situacion: string | null; ultimo_mes: string | null; ultimo_cent: number | null
}
/** `cobradoras` vacía: la cuenta no cobra por GoCardless, o quien mira no ve los cobros (RLS). */
export interface ExtrasClientes { cobradoras: string[]; clientes: Record<string, ExtraCliente> }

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
  // Inactivo y ya no estimado: una persona dijo «Ya no» (conta_crm_cliente_decidir).
  return x?.situacion === 'baja' || !c.estimado ? 'bajas' : 'sin_clasificar'
}

/** Sociedad o autónomo, por la letra de su NIF. Sin NIF no se sabe. */
export const tipoDe = (nif: string | null): 'Sociedad' | 'Autónomo' | '' => (!nif ? '' : /^[A-HJNP-SUVW]/i.test(nif) ? 'Sociedad' : 'Autónomo')

/** El nombre de una empresa en una palabra: de «APELLIDOS, NOMBRE», el nombre; de una sociedad, la primera palabra. */
export function enCorto(nombre: string): string {
  const persona = /,/.test(nombre) && !/,\s*S\.?\s*[LAC]/i.test(nombre)
  const p = (persona ? nombre.split(',')[1] : nombre).trim().split(/[\s,]+/)[0]
  return persona ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : p
}

const POR_TRANSFERENCIA = ' · transferencia'

/** CLI29 · Quién le cobra, en palabras; quien paga por transferencia lo dice. */
export function cobraEnPalabras(nombres: readonly (string | undefined)[], transferencia?: boolean): string | null {
  const t = nombres.filter(Boolean).join(' y ')
  return t ? t + (transferencia ? POR_TRANSFERENCIA : '') : null
}

/** Lo mismo en la columna estrecha: el nombre corto de cada empresa. */
export function cobraEnCorto(f: { cobra: string | null }): string | undefined {
  if (!f.cobra) return undefined
  const transferencia = f.cobra.endsWith(POR_TRANSFERENCIA)
  const t = (transferencia ? f.cobra.slice(0, -POR_TRANSFERENCIA.length) : f.cobra).split(' y ').map(enCorto).join(' y ')
  return t + (transferencia ? ' · transf.' : '')
}

/** Una línea de la tabla: el cliente con lo suyo ya unido. */
export interface FilaCliente extends Cliente {
  x: ExtraCliente
  grupo: Grupo
  /** Su empresa de contabilidad en Sumied, si se la llevamos. */
  empresa?: string
  /** El nombre de quien lo lleva. */
  quien: string | null
  /** Quién le cobra, en palabras. */
  cobra: string | null
  /** Lo que debe hoy, con la cuenta de Recibos y deudas. null: no se sabe (no se ha podido leer o no ve los cobros). */
  debeCent: number | null
  /** CLI30 · Antes de noviembre sin pago comprobado: aparte, no suma en «Debe». */
  antesCent?: number | null
}

export type Tramo = 'todos' | 'deben' | 'antes' | 'suspendidos' | 'sin_responsable' | 'baja'
export const TRAMOS: { id: Tramo; nombre: string; vale: (f: FilaCliente) => boolean }[] = [
  { id: 'todos', nombre: 'Todos', vale: () => true },
  { id: 'deben', nombre: 'Deben', vale: (f) => (f.debeCent ?? 0) > 0 },
  { id: 'antes', nombre: 'Antes de noviembre', vale: (f) => (f.antesCent ?? 0) > 0 },
  { id: 'suspendidos', nombre: 'Suspendidos', vale: (f) => !!f.suspendido },
  { id: 'sin_responsable', nombre: 'Sin responsable', vale: (f) => !f.x.contable },
  { id: 'baja', nombre: 'De baja en Bitrix', vale: (f) => f.x.situacion === 'baja' },
]

/** Una palabra por cliente, lo más urgente primero. «Al día» solo si se sabe lo que debe. */
export function situacionDe(f: FilaCliente): { texto: string; tono?: 'ok' | 'falta' | 'duda' } {
  if (f.suspendido) return { texto: 'Suspendido', tono: 'falta' }
  if ((f.debeCent ?? 0) > 0) return { texto: 'Debe', tono: 'falta' }
  if (f.grupo === 'activos') {
    if (f.x.situacion === 'baja') return { texto: 'De baja en Bitrix', tono: 'duda' }
    return f.debeCent === null ? { texto: 'Activo' } : { texto: 'Al día', tono: 'ok' }
  }
  return { texto: { revisar: 'Por revisar', solo_renta: 'Solo renta', bajas: 'Baja', sin_clasificar: 'Sin clasificar' }[f.grupo], tono: f.grupo === 'revisar' ? 'duda' : undefined }
}

export const cuotaCent = (f: Cliente) => Math.round((f.cobroAlMes ?? 0) * 100)

/** La lista en Excel, tal como se ve (con su pestaña, sus filtros y su orden) y entera. */
export function excelDeListaClientes(nombre: string, lista: readonly FilaCliente[]): ListaExcel {
  const si = (v: unknown) => (v ? 'Sí' : null)
  return {
    nombre, columnas: ['Cliente', 'NIF', 'Tipo', 'Lo lleva', 'Grupo', 'Situación', 'Cobra', 'Cuota al mes', 'Debe', 'Antes de noviembre, sin confirmar', 'Tareas', 'Teléfono', 'Correo', 'Contabilidad en Sumied', 'Último pago, mes', 'Último pago', 'Posible duplicado', 'Archivado'],
    filas: lista.map((f) => [f.nombre, f.nif, tipoDe(f.nif) || null, f.quien ?? (f.x.contable ? 'Ya no está' : 'Sin responsable'), GRUPOS.find((g) => g.id === f.grupo)!.etiqueta, situacionDe(f).texto, f.cobra,
      cuotaCent(f) ? { cent: cuotaCent(f) } : null, f.debeCent ? { cent: f.debeCent } : null, f.antesCent ? { cent: f.antesCent } : null, f.x.tareas || null, f.telefono, f.correo, si(f.empresa), f.x.ultimo_mes, f.x.ultimo_cent ? { cent: f.x.ultimo_cent } : null, si(f.duplicado), si(f.archivado)]),
  }
}
