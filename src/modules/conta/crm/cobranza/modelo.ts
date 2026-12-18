// src/modules/conta/crm/cobranza/modelo.ts
//
// CBV1 · Cobranza viva · La lista de una tarea de cobranza, a partir de lo que da conta_crm_cobranza_lista
// (20261218T0030). La deuda se clasifica con EL motor de impagados y se cuenta con la misma vara que «Te deben» de
// Recibos y cobros (debeDe), para que las dos pantallas digan lo mismo (regla 31). Aquí no se escribe nada.
import { clasificar, euros, type CuotaClasificada } from '../../../../../supabase/functions/_shared/cobros/impagados.ts'
import { cuotasDeLaBase } from '../../../../../supabase/functions/_shared/cobros/desgloseCarta.ts'
import { cuentaParaTeDeben, debeDe } from '@/modules/conta/facturacion/recibos/teDeben'

/** De dónde sale la deuda: se dice en pantalla para que nadie crea que están todas las facturas. */
export const ORIGEN_DEUDA = 'Devoluciones de GoCardless desde 01/11 y deuda anterior apuntada. Las facturas que nunca se cargaron no están aquí.'

export interface EmpresaBase {
  company_id: string
  empresa: string | null
  hoy: string
  cuotas: Record<string, unknown>[]
  cobros_sin_cuota: Record<string, unknown>[]
}

export interface ClienteBase {
  party_id: string
  nombre: string
  aviso: { n: number; de: number; at: string } | null
  suspendido_desde: string | null
  gestion: { tipo: 'nota' | 'llamada'; texto: string; at: string } | null
}

export interface ListaBase {
  tarea_id: string
  mes: string
  responsable: string | null
  abierta_el: string
  hoy: string
  cartera: number
  empresas: EmpresaBase[]
  clientes: ClienteBase[]
}

export type EstadoCobranza = 'por_reclamar' | 'baja_moroso' | 'cobrado'

export const ESTADO_EN_PALABRAS: Readonly<Record<EstadoCobranza, string>> = {
  por_reclamar: 'Por reclamar',
  baja_moroso: 'Baja/moroso',
  cobrado: 'Cobrado',
}

export interface FilaCobranza {
  partyId: string
  nombre: string
  /** Lo que debe hoy, en céntimos (la vara de «Te deben»). */
  debeCent: number
  /** Lo cobrado desde que se abrió la tarea, en céntimos. */
  cobradoCent: number
  cobradoEl: string | null
  /** Días desde la devolución más antigua que sigue sin pagar. */
  dias: number
  cuotas: number
  carta: string
  estado: EstadoCobranza
  gestion: string | null
}

export type Orden = 'importe' | 'antiguedad'

export interface Resumen {
  clientes: number
  debeCent: number
  cobrados: number
  bajas: number
  frase: string
}

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

/** Las cuotas clasificadas de todas las empresas de la lista, cada una con el «hoy» de su empresa. */
export function cuotasDeLista(l: ListaBase): CuotaClasificada[] {
  return l.empresas.flatMap((e) => {
    const { cuotas, sinCuota } = cuotasDeLaBase(e.cuotas, e.cobros_sin_cuota)
    return clasificar(cuotas, sinCuota, e.hoy || l.hoy)
  })
}

function textoCarta(a: ClienteBase['aviso']): string {
  if (!a) return 'Sin carta'
  return `Aviso ${a.n} de ${a.de} · ${ddmm(a.at.slice(0, 10))}`
}

function textoGestion(g: ClienteBase['gestion']): string | null {
  if (!g) return null
  return `${g.tipo === 'llamada' ? 'Llamada' : 'Nota'} del ${ddmm(g.at.slice(0, 10))}: ${g.texto}`
}

/**
 * Una fila por cliente: los que deben hoy y los que han pagado desde que se abrió la tarea (tachados). Quien ya había
 * pagado antes de abrirla no sale: no hay nada que hacer con él este mes.
 */
export function filasDeLista(l: ListaBase): FilaCobranza[] {
  const porCliente = new Map<string, CuotaClasificada[]>()
  for (const c of cuotasDeLista(l)) porCliente.set(c.partyId, [...(porCliente.get(c.partyId) ?? []), c])
  const datos = new Map(l.clientes.map((c) => [c.party_id, c]))
  const filas: FilaCobranza[] = []
  for (const [partyId, cs] of porCliente) {
    const vistas = new Set<string>()
    let debeCent = 0
    let cobradoCent = 0
    let cobradoEl: string | null = null
    let dias = 0
    let cuotas = 0
    for (const c of cs) {
      if (vistas.has(c.gcId)) continue
      vistas.add(c.gcId)
      const d = debeDe(c)
      if (d > 0) {
        debeCent += d
        cuotas += 1
        dias = Math.max(dias, c.dias)
      } else if (cuentaParaTeDeben(c) && c.situacion === 'pagado' && c.pagadoEl && c.pagadoEl >= l.abierta_el) {
        cobradoCent += c.cent
        if (!cobradoEl || c.pagadoEl > cobradoEl) cobradoEl = c.pagadoEl
      }
    }
    if (debeCent <= 0 && cobradoCent <= 0) continue
    const cli = datos.get(partyId)
    const estado: EstadoCobranza = debeCent <= 0 ? 'cobrado' : cli?.suspendido_desde ? 'baja_moroso' : 'por_reclamar'
    filas.push({
      partyId,
      nombre: cli?.nombre ?? cs[0]?.cliente ?? 'Cliente sin nombre',
      debeCent, cobradoCent, cobradoEl, dias, cuotas,
      carta: textoCarta(cli?.aviso ?? null),
      estado,
      gestion: textoGestion(cli?.gestion ?? null),
    })
  }
  return filas
}

/** El orden: lo que se debe primero (por importe o por antigüedad) y lo cobrado al final, tachado. Nada se esconde (regla 7). */
export function ordenar(filas: readonly FilaCobranza[], orden: Orden): FilaCobranza[] {
  const peso = (f: FilaCobranza) => (f.estado === 'cobrado' ? 1 : 0)
  return [...filas].sort((a, b) =>
    peso(a) - peso(b)
    || (orden === 'importe' ? b.debeCent - a.debeCent || b.dias - a.dias : b.dias - a.dias || b.debeCent - a.debeCent)
    || a.nombre.localeCompare(b.nombre, 'es'))
}

/** «11 clientes · 2.929,70 € · 3 cobrados desde el 31/12 · 2 baja/moroso». */
export function resumenDe(filas: readonly FilaCobranza[], abiertaEl: string): Resumen {
  const deben = filas.filter((f) => f.debeCent > 0)
  const debeCent = deben.reduce((s, f) => s + f.debeCent, 0)
  const cobrados = filas.filter((f) => f.estado === 'cobrado').length
  const bajas = filas.filter((f) => f.estado === 'baja_moroso').length
  const partes = [
    `${deben.length} ${deben.length === 1 ? 'cliente' : 'clientes'}`,
    euros(debeCent),
    `${cobrados} ${cobrados === 1 ? 'cobrado' : 'cobrados'} desde el ${ddmm(abiertaEl)}`,
  ]
  if (bajas > 0) partes.push(`${bajas} baja/moroso`)
  return { clientes: deben.length, debeCent, cobrados, bajas, frase: partes.join(' · ') }
}

export function cuentaPorEstado(filas: readonly FilaCobranza[]): Record<EstadoCobranza, number> {
  const n: Record<EstadoCobranza, number> = { por_reclamar: 0, baja_moroso: 0, cobrado: 0 }
  for (const f of filas) n[f.estado] += 1
  return n
}

export const antiguedad = (dias: number) => (dias === 1 ? '1 día' : `${dias} días`)
export { euros }
