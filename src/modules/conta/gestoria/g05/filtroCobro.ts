// src/modules/conta/gestoria/g05/filtroCobro.ts
//
// SEL1 · Filtrar, marcar y sumar los recibos de «Revisar el cobro». MODELO PURO (sin red ni React; todo en céntimos).
// Solo mira y suma: no cambia qué se lanza (eso llega con SEL2). Pensado para reutilizarlo en el recobro (SEL3) y en CUO1.
// Regla del importe: el que manda es el de GoCardless (hasta la pausa); el de Sumied va al lado. Si difieren, la fila
// «No cuadra con GoCardless» y su casilla queda bloqueada.

import type { ReciboEnRevision } from '../../../../../supabase/functions/_shared/cobro/revision'
import type { FichaCobro } from '@/modules/conta/crm/clientes/ficha/modeloAsiSeCobra'
import { extrasDeLasLineas, type Frente } from './frenteAGocardless'

export type Estado = 'igual' | 'cambios' | 'nuevo' | 'aviso' | 'frena' | 'no_cuadra' | 'repetido'
export const ESTADOS: { id: Estado; texto: string }[] = [
  { id: 'igual', texto: 'Igual' }, { id: 'cambios', texto: 'Con cambios' }, { id: 'nuevo', texto: 'Nuevo' },
  { id: 'aviso', texto: 'Con aviso' }, { id: 'frena', texto: 'Frena' }, { id: 'no_cuadra', texto: 'No cuadra con GoCardless' },
  { id: 'repetido', texto: 'Cargo repetido' },
]

export type TipoCliente = 'company' | 'self_employed' | null

export interface FilaCobro {
  clave: string
  partyId: string
  cliente: string
  nif: string | null
  codigo: string | null
  tipo: TipoCliente
  conceptos: string[]
  /** Lo que cobra Sumied (céntimos). */
  sumiedCent: number
  /** Lo que cobra GoCardless (céntimos); null si no hay lectura de GoCardless para este cliente. */
  gcCent: number | null
  /** De lo que cobra Sumied, lo que son trabajos extra: van en su nota y nunca están en las suscripciones de GoCardless, así que no se comparan. */
  extrasCent?: number
  baseCent: number
  ivaCent: number
  estados: Estado[]
}

export interface Filtro {
  q: string
  concepto: string
  tipo: '' | 'company' | 'self_employed'
  /** Euros, como se teclean («12,50»); vacío = sin límite. */
  desde: string
  hasta: string
  estados: Estado[]
}
export const FILTRO_VACIO: Filtro = { q: '', concepto: '', tipo: '', desde: '', hasta: '', estados: [] }

const sinTildes = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** «12,50» o «12.50» → 1250 céntimos; vacío o ilegible → null. */
export function aCentimos(txt: string): number | null {
  const t = txt.trim().replace(',', '.')
  if (!t || !/^\d+(\.\d{0,2})?$/.test(t)) return null
  return Math.round(Number(t) * 100)
}

/** El importe que manda: el de GoCardless si lo hay (más sus trabajos extra, que solo cobra Sumied); si no, el de Sumied. */
export const importeQueManda = (f: FilaCobro): number => (f.gcCent === null ? f.sumiedCent : f.gcCent + (f.extrasCent ?? 0))

export const noCuadra = (f: FilaCobro): boolean => f.gcCent !== null && importeQueManda(f) !== f.sumiedCent

export function filtrar(filas: readonly FilaCobro[], fl: Filtro): FilaCobro[] {
  const q = sinTildes(fl.q.trim())
  const desde = aCentimos(fl.desde); const hasta = aCentimos(fl.hasta)
  const c = sinTildes(fl.concepto.trim())
  return filas.filter((f) => {
    if (q && !sinTildes(`${f.cliente} ${f.nif ?? ''} ${f.codigo ?? ''}`).includes(q)) return false
    if (c && !f.conceptos.some((x) => sinTildes(x).includes(c))) return false
    if (fl.tipo && f.tipo !== fl.tipo) return false
    const im = importeQueManda(f)
    if (desde !== null && im < desde) return false
    if (hasta !== null && im > hasta) return false
    if (fl.estados.length && !fl.estados.some((e) => f.estados.includes(e))) return false
    return true
  })
}

/** Cuántas filas hay con cada estado (sobre todas, para que el chip diga siempre su número). */
export function contarEstados(filas: readonly FilaCobro[]): Record<Estado, number> {
  const n = { igual: 0, cambios: 0, nuevo: 0, aviso: 0, frena: 0, no_cuadra: 0, repetido: 0 } as Record<Estado, number>
  for (const f of filas) for (const e of f.estados) n[e]++
  return n
}

/** Se puede marcar: lo que no cuadra con GoCardless, o ya se cobra allí con un cargo suelto igual (EP1), queda bloqueado. */
export const sePuedeMarcar = (f: FilaCobro): boolean => !f.estados.includes('no_cuadra') && !f.estados.includes('repetido')

/** Marcar o desmarcar las que se ven (las bloqueadas ni se marcan). Devuelve la nueva marca. */
export function marcarLasQueSeVen(marcadas: ReadonlySet<string>, vistas: readonly FilaCobro[], marcar: boolean): Set<string> {
  const s = new Set(marcadas)
  for (const f of vistas) {
    if (!sePuedeMarcar(f)) continue
    if (marcar) s.add(f.clave); else s.delete(f.clave)
  }
  return s
}

export interface Suma {
  marcadas: number
  total: number
  /** Al céntimo: lo marcado (importe que manda). */
  totalCent: number
  baseCent: number
  ivaCent: number
  /** Lo que queda fuera (no marcado), en céntimos. */
  fueraCent: number
}

export function sumar(filas: readonly FilaCobro[], marcadas: ReadonlySet<string>): Suma {
  const s: Suma = { marcadas: 0, total: filas.length, totalCent: 0, baseCent: 0, ivaCent: 0, fueraCent: 0 }
  for (const f of filas) {
    if (marcadas.has(f.clave)) { s.marcadas++; s.totalCent += importeQueManda(f); s.baseCent += f.baseCent; s.ivaCent += f.ivaCent }
    else s.fueraCent += importeQueManda(f)
  }
  return s
}

// ── La vista guardada en la URL: ?q=&con=&tipo=&de=&a=&est=igual,frena ──
export function filtroAUrl(fl: Filtro): Record<string, string> {
  const o: Record<string, string> = {}
  if (fl.q) o.q = fl.q
  if (fl.concepto) o.con = fl.concepto
  if (fl.tipo) o.tipo = fl.tipo
  if (fl.desde) o.de = fl.desde
  if (fl.hasta) o.a = fl.hasta
  if (fl.estados.length) o.est = fl.estados.join(',')
  return o
}

export function filtroDeUrl(p: URLSearchParams): Filtro {
  const validos = new Set<string>(ESTADOS.map((e) => e.id))
  const tipo = p.get('tipo')
  return {
    q: p.get('q') ?? '', concepto: p.get('con') ?? '',
    tipo: tipo === 'company' || tipo === 'self_employed' ? tipo : '',
    desde: p.get('de') ?? '', hasta: p.get('a') ?? '',
    estados: (p.get('est') ?? '').split(',').filter((e): e is Estado => validos.has(e)),
  }
}

// ── De lo que ya sabe la pantalla a filas ──

/**
 * Una fila por recibo del mes. GoCardless viene del «frente» (por ficha); el aviso y lo que frena, de la comprobación de CB1;
 * base e IVA, del desglose de las líneas (o de la nota de la ficha, o, sin desglose, todo base).
 */
export function filasDelCobro(recibos: readonly ReciboEnRevision[], frente: Frente | null, comprobacion: readonly FichaCobro[] | undefined, repetidos: ReadonlySet<string> = new Set()): FilaCobro[] {
  const gc = new Map<string, number>()
  if (frente) for (const f of frente.filas) if (f.partyId && f.gcCent > 0) gc.set(f.partyId, f.gcCent)
  const ficha = new Map((comprobacion ?? []).map((f) => [f.party_id, f]))
  const vistos = new Set<string>()
  const filas: FilaCobro[] = []
  for (const x of recibos) {
    const r = x.recibo
    if (vistos.has(r.clave)) continue
    vistos.add(r.clave)
    const fc = ficha.get(r.clienteId)
    const gcCent = gc.get(r.clienteId) ?? null
    const conDesglose = r.lineas.length > 0 && r.lineas.every((l) => l.fiscal)
    const baseCent = conDesglose ? r.lineas.reduce((s, l) => s + (l.fiscal?.baseCent ?? 0), 0) : fc?.nota ? fc.nota.base_cent : r.totalCent
    const ivaCent = conDesglose ? r.lineas.reduce((s, l) => s + (l.fiscal?.ivaCent ?? 0), 0) : fc?.nota ? fc.nota.iva_cent : 0
    const estados: Estado[] = []
    estados.push(r.igualQueElMesPasado && !r.pideClic && !r.parado.length && x.mandato.vale ? 'igual' : 'cambios')
    if (r.anteriorCent === null) estados.push('nuevo')
    if (fc?.estado === 'aviso') estados.push('aviso')
    if (r.parado.length || !x.mandato.vale || fc?.estado === 'frena') estados.push('frena')
    const extrasCent = extrasDeLasLineas(r.lineas)
    if (gcCent !== null && gcCent + extrasCent !== r.totalCent) estados.push('no_cuadra')
    if (repetidos.has(r.clave)) estados.push('repetido')
    filas.push({
      clave: r.clave, partyId: r.clienteId, cliente: x.cliente, nif: fc?.nif ?? null, codigo: null, tipo: fc?.tipo ?? null,
      conceptos: r.lineas.map((l) => l.texto), sumiedCent: r.totalCent, gcCent, extrasCent, baseCent, ivaCent, estados,
    })
  }
  return filas.sort((a, b) => a.cliente.localeCompare(b.cliente, 'es'))
}
