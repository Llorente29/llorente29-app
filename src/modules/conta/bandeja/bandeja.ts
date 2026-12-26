// src/modules/conta/bandeja/bandeja.ts
//
// Paso 3 de Sumied (20/12) · LA BANDEJA ÚNICA (lienzo «El despacho que se hace solo», tableros Hoy y Contabilidad por
// aprobar), pura, para la prueba. BandejaPage.tsx lee y pinta; services/bandejaService.ts lee y aprueba.
//
// Una lista por persona de lo que espera su sí, de TODOS los clientes: por ahora, contabilidad (facturas recibidas para
// revisar, asientos propuestos y movimientos de banco por confirmar). Cada tipo se cuenta con la MISMA vara que su
// pantalla y que Hoy (regla 31: conta_pendientes): la suma de la Bandeja es la de Hoy.
//
// «Aprobar N» solo aprueba lo que se puede aprobar a ciegas (`deConfianza`): la factura que su ficha da por lista, el
// asiento propuesto con confianza «seguro» y el movimiento que el motor marca para confirmar en bloque (el punto verde).
// Lo demás se ve igual (regla 7: un umbral ordena, no esconde) y se aprueba «Una a una».
//
// «Deshacer»: un asiento validado no se toca (journal_entry_inalterable), así que lo aprobado espera unos segundos antes
// de hacerse (ESPERA_DESHACER). Deshacer en ese rato lo deja como estaba; al salir de la pantalla se hace en el momento.

import type { FilaDocumento } from '@/modules/conta/documentos/documentos'
import type { ParaValidar } from '@/modules/conta/documentos/paraValidarService'
import type { AsientoDiario } from '@/modules/conta/lib/diario'
import type { MovimientoBanco } from '@/modules/conta/lib/bancosVista'
import type { ExternoConv, FilaBandeja } from '@/modules/conta/crm/canal'
import { enVista, espera } from '@/modules/conta/crm/bandejaModelo'

export type TipoBandeja = 'recibidas' | 'libros' | 'bancosConfirmar'

export const TIPOS_BANDEJA: readonly TipoBandeja[] = ['recibidas', 'libros', 'bancosConfirmar']

/** Lo que tarda en hacerse lo aprobado: el rato para «Deshacer». */
export const ESPERA_DESHACER = 8_000

/** Lo que se necesita para aprobarlo, tal cual se leyó. */
export type Fuente =
  | { tipo: 'recibidas'; fila: FilaDocumento; veredicto: ParaValidar | null }
  | { tipo: 'libros'; asiento: AsientoDiario }
  | { tipo: 'bancosConfirmar'; movimiento: MovimientoBanco }

export interface ItemBandeja {
  /** `${tipo}:${id}`: único en la bandeja. */
  clave: string
  tipo: TipoBandeja
  id: string
  empresaId: string
  empresaNombre: string
  /** El proveedor, el concepto del asiento o el del banco. */
  titulo: string
  /** «Factura 2026-0871 · 18/12/2026». */
  detalle: string
  /** En euros, con signo en el banco. null: sin importe. */
  importe: number | null
  fecha: string | null
  /** Entra en «Aprobar N». */
  deConfianza: boolean
  /** Por qué no entra en «Aprobar N» (para «Míralo tú»). null si entra. */
  porQueNo: string | null
  /** Por qué Sumied lo propone así. */
  porque: string | null
  fuente: Fuente
}

/** Lo leído de una empresa. null en un tipo: no se ha podido leer (y el texto, por qué). */
export interface BandejaEmpresa {
  id: string
  nombre: string
  items: Record<TipoBandeja, ItemBandeja[] | null>
  fallos: Partial<Record<TipoBandeja, string>>
}

const n = (x: number): string => x.toLocaleString('es-ES')
const pl = (x: number, uno: string, varios: string): string => `${n(x)} ${x === 1 ? uno : varios}`

export const NOMBRE_TIPO: Record<TipoBandeja, { corto: string; titulo: string; apoyo: string; uno: string; varios: string; aprobada: string; aprobadas: string }> = {
  recibidas: { corto: 'Facturas', titulo: 'Facturas recibidas para revisar', apoyo: 'Ya contabilizadas. Solo tienes que mirar si estás de acuerdo.',
    uno: 'factura', varios: 'facturas', aprobada: 'Aprobada', aprobadas: 'Aprobadas' },
  libros: { corto: 'Asientos', titulo: 'Asientos propuestos', apoyo: 'Te los he preparado yo. Al aprobarlos quedan validados en el libro.',
    uno: 'asiento', varios: 'asientos', aprobada: 'Validado', aprobadas: 'Validados' },
  bancosConfirmar: { corto: 'Banco', titulo: 'Movimientos de banco por confirmar', apoyo: 'Cuadran con una factura o un asiento; solo falta tu visto bueno.',
    uno: 'movimiento', varios: 'movimientos', aprobada: 'Confirmado', aprobadas: 'Confirmados' },
}

const fechaCorta = (f: string | null): string => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}` : '')

// ── De lo leído a la fila de la bandeja ───────────────────────────────────────────────────────────

export function itemDeFactura(e: { id: string; nombre: string }, fila: FilaDocumento, veredicto: ParaValidar | null): ItemBandeja {
  const lista = veredicto?.lista === true
  return {
    clave: `recibidas:${fila.id}`, tipo: 'recibidas', id: fila.id, empresaId: e.id, empresaNombre: e.nombre,
    titulo: fila.proveedor.nombre ?? 'Proveedor sin identificar',
    detalle: [fila.numero ? `Factura ${fila.numero}` : 'Factura sin número', fechaCorta(fila.fecha)].filter(Boolean).join(' · '),
    importe: fila.total, fecha: fila.fecha,
    deConfianza: lista,
    porQueNo: lista ? null : veredicto ? (veredicto.comprobando ? 'Aún estoy preparando su asiento' : veredicto.motivo) : 'No he podido comprobarla',
    porque: fila.porque,
    fuente: { tipo: 'recibidas', fila, veredicto },
  }
}

/** Lo que pide un asiento para aprobarlo a ciegas. null: se puede. */
export function porQueNoAsiento(a: AsientoDiario): string | null {
  if (a.estado === 'borrador') return 'Es un borrador: alguien lo está escribiendo'
  // Las ventas de una plataforma se validan con su PDF (conDiez): desde su asiento.
  if (a.origen === 'sales_day') return 'Se valida con su resumen de ventas, desde el asiento'
  if (a.confianza !== 'seguro') return a.confianza === 'duda' ? 'Tengo dudas: míralo tú' : 'No estoy seguro del todo: míralo tú'
  return null
}

export function itemDeAsiento(e: { id: string; nombre: string }, a: AsientoDiario): ItemBandeja {
  const no = porQueNoAsiento(a)
  const debe = a.apuntes.reduce((s, x) => s + x.debe, 0)
  return {
    clave: `libros:${a.id}`, tipo: 'libros', id: a.id, empresaId: e.id, empresaNombre: e.nombre,
    titulo: a.concepto || 'Asiento sin concepto',
    detalle: [a.estado === 'borrador' ? 'Borrador' : 'Propuesto', fechaCorta(a.fecha)].filter(Boolean).join(' · '),
    importe: Math.round(debe * 100) / 100, fecha: a.fecha,
    deConfianza: no === null, porQueNo: no, porque: a.porque,
    fuente: { tipo: 'libros', asiento: a },
  }
}

/** Igual que `preseleccionado` y `confirmable` de lib/conciliarVista (se le pasa el veredicto para que esto siga puro). */
export function itemDeMovimiento(e: { id: string; nombre: string }, m: MovimientoBanco, v: { confirmable: boolean; preseleccionado: boolean }): ItemBandeja {
  const no = v.preseleccionado ? null
    : !v.confirmable ? (m.propuesta?.alternativas?.length ? 'Hay que elegir entre dos' : m.propuesta?.pideTicket ? 'Falta el ticket' : 'Míralo en Bancos')
      : m.propuesta?.facturaSinAprobar ? 'Casa con una factura aún sin aprobar' : 'No estoy seguro del todo: míralo tú'
  return {
    clave: `bancosConfirmar:${m.id}`, tipo: 'bancosConfirmar', id: m.id, empresaId: e.id, empresaNombre: e.nombre,
    titulo: m.conceptoLimpio || m.conceptoBanco || 'Movimiento sin concepto',
    detalle: [m.propuesta?.que ? `Con ${m.propuesta.que}` : null, fechaCorta(m.fecha)].filter(Boolean).join(' · '),
    importe: m.importeCent / 100, fecha: m.fecha,
    deConfianza: no === null, porQueNo: no, porque: m.porque,
    fuente: { tipo: 'bancosConfirmar', movimiento: m },
  }
}

// ── La bandeja entera ─────────────────────────────────────────────────────────────────────────────

/** Los de un tipo, de todas las empresas: primero lo que se aprueba a ciegas, y por fecha (lo más antiguo, antes). */
export function itemsDe(empresas: readonly BandejaEmpresa[], tipo: TipoBandeja, fuera: ReadonlySet<string> = new Set()): ItemBandeja[] {
  return empresas.flatMap((e) => e.items[tipo] ?? []).filter((x) => !fuera.has(x.clave))
    .sort((a, b) => Number(b.deConfianza) - Number(a.deConfianza) || (a.fecha ?? '').localeCompare(b.fecha ?? '')
      || a.empresaNombre.localeCompare(b.empresaNombre, 'es') || a.id.localeCompare(b.id))
}

export interface ResumenTipo {
  tipo: TipoBandeja
  total: number
  deConfianza: number
  /** Los clientes con algo de este tipo, de más a menos. */
  clientes: { id: string; nombre: string; n: number }[]
  /** Clientes en los que no se ha podido leer. */
  sinLeer: number
}

export function resumen(empresas: readonly BandejaEmpresa[], tipo: TipoBandeja, fuera: ReadonlySet<string> = new Set()): ResumenTipo {
  const xs = itemsDe(empresas, tipo, fuera)
  const por = new Map<string, { id: string; nombre: string; n: number }>()
  for (const x of xs) {
    const c = por.get(x.empresaId) ?? { id: x.empresaId, nombre: x.empresaNombre, n: 0 }
    c.n++
    por.set(x.empresaId, c)
  }
  return {
    tipo, total: xs.length, deConfianza: xs.filter((x) => x.deConfianza).length,
    clientes: [...por.values()].sort((a, b) => b.n - a.n || a.nombre.localeCompare(b.nombre, 'es')),
    sinLeer: empresas.filter((e) => e.items[tipo] === null).length,
  }
}

// ── 26/12 · Los filtros, para un despacho con muchos clientes ─────────────────────────────────────────
//
// Se filtra lo leído ANTES de contarlo: la cifra, las filas y «Aprobar N» dicen siempre lo que se ve. Van en la dirección
// (`cliente`, `estado`, `q`), así que se vuelve a lo mismo con «atrás» y se puede llegar ya filtrado.

export type EstadoFiltro = 'todas' | 'listas' | 'mirar'
export interface Filtro { cliente: string | null; estado: EstadoFiltro; texto: string }
export const SIN_FILTRO: Filtro = { cliente: null, estado: 'todas', texto: '' }
/** `cliente=esta`: la empresa elegida, sea cual sea (el menú de la empresa llega así). */
export const CLIENTE_ESTA = 'esta'

export function leerFiltro(q: URLSearchParams, activa: string | null): Filtro {
  const c = q.get('cliente')
  const e = q.get('estado')
  return { cliente: c === CLIENTE_ESTA ? activa : c || null, estado: e === 'listas' || e === 'mirar' ? e : 'todas', texto: q.get('q') ?? '' }
}
export const hayFiltro = (f: Filtro): boolean => f.cliente !== null || f.estado !== 'todas' || f.texto.trim() !== ''

const llano = (t: string): string => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** El importe como se escribe al buscarlo: «1234,5», «1234,50» y «1.234,50». */
const importes = (x: number | null): string => (x === null ? '' : `${x.toLocaleString('es-ES', { minimumFractionDigits: 2, useGrouping: true })} ${x.toFixed(2).replace('.', ',')}`)

export function filtrar(empresas: readonly BandejaEmpresa[], f: Filtro): BandejaEmpresa[] {
  const palabras = llano(f.texto).split(/\s+/).filter(Boolean)
  const pasa = (x: ItemBandeja) => {
    if (f.estado !== 'todas' && x.deConfianza !== (f.estado === 'listas')) return false
    if (palabras.length === 0) return true
    const donde = llano(`${x.titulo} ${x.detalle} ${x.empresaNombre} ${importes(x.importe)}`)
    return palabras.every((w) => donde.includes(w))
  }
  return empresas.filter((e) => f.cliente === null || e.id === f.cliente).map((e) => ({
    ...e,
    items: { recibidas: e.items.recibidas?.filter(pasa) ?? null, libros: e.items.libros?.filter(pasa) ?? null, bancosConfirmar: e.items.bancosConfirmar?.filter(pasa) ?? null },
  }))
}

export interface ClienteBandeja { id: string; nombre: string; total: number; listas: number; por: Record<TipoBandeja, number> }

/** Cuánto espera en cada cliente, de más a menos; los que no tienen nada, fuera. */
export function porCliente(empresas: readonly BandejaEmpresa[], fuera: ReadonlySet<string> = new Set()): ClienteBandeja[] {
  return empresas.map((e) => {
    const c: ClienteBandeja = { id: e.id, nombre: e.nombre, total: 0, listas: 0, por: { recibidas: 0, libros: 0, bancosConfirmar: 0 } }
    for (const t of TIPOS_BANDEJA) for (const x of e.items[t] ?? []) {
      if (fuera.has(x.clave)) continue
      c.total++; c.por[t]++
      if (x.deConfianza) c.listas++
    }
    return c
  }).filter((c) => c.total > 0).sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre, 'es'))
}

/** Marcar con Mayúsculas: de la última marcada a esta, las que se pueden aprobar. */
export function tramo(lista: readonly ItemBandeja[], desde: string | null, hasta: string): string[] {
  const j = lista.findIndex((x) => x.clave === hasta)
  const i = desde === null ? j : lista.findIndex((x) => x.clave === desde)
  if (j < 0) return []
  const [a, b] = i < 0 ? [j, j] : [Math.min(i, j), Math.max(i, j)]
  return lista.slice(a, b + 1).filter((x) => x.deConfianza).map((x) => x.clave)
}

/** El total de la bandeja (el contador de la barra): lo mismo que «Para aprobar» de Hoy en estos tres tipos. */
export const totalBandeja = (empresas: readonly BandejaEmpresa[], fuera: ReadonlySet<string> = new Set()): number =>
  TIPOS_BANDEJA.reduce((s, t) => s + itemsDe(empresas, t, fuera).length, 0)

/** «en Carpintería Olmedo» · «en 3 clientes». */
export function enClientes(clientes: readonly { nombre: string }[]): string {
  if (clientes.length === 0) return ''
  return clientes.length === 1 ? `en ${clientes[0].nombre}` : `en ${n(clientes.length)} clientes`
}

/** «Quién lo preparó» de la fila: «21 las he dejado listas yo · en 3 clientes». */
export function quienFila(r: ResumenTipo): string {
  const t = NOMBRE_TIPO[r.tipo]
  const partes: string[] = []
  if (r.deConfianza === r.total) partes.push(r.total === 1 ? 'La he dejado lista yo' : 'Las he dejado listas yo')
  else if (r.deConfianza > 0) partes.push(`${n(r.deConfianza)} listas para aprobar; ${pl(r.total - r.deConfianza, t.uno, t.varios)} para mirar tú`)
  else partes.push('Necesito que las mires tú')
  partes.push(enClientes(r.clientes))
  if (r.sinLeer > 0) partes.push(`sin leer en ${pl(r.sinLeer, 'cliente', 'clientes')}`)
  return partes.filter(Boolean).join(' · ')
}

// ── Lo que dice al aprobar (regla 8: con contenido) ──────────────────────────────────────────────

const clientesDe = (xs: readonly ItemBandeja[]): string[] => [...new Set(xs.map((x) => x.empresaNombre))]

/** Mientras espera: «Aprobadas 12 facturas de 3 clientes. Las apunto en unos segundos.» */
export function textoEnEspera(tipo: TipoBandeja, xs: readonly ItemBandeja[]): string {
  const t = NOMBRE_TIPO[tipo]
  if (xs.length === 1) {
    const x = xs[0]
    return `${t.aprobada} ${tipo === 'recibidas' ? 'la factura' : tipo === 'libros' ? 'el asiento' : 'el movimiento'} «${x.titulo}» de ${x.empresaNombre}. Lo apunto en unos segundos.`
  }
  const cs = clientesDe(xs)
  return `${t.aprobadas} ${pl(xs.length, t.uno, t.varios)} de ${cs.length === 1 ? cs[0] : pl(cs.length, 'cliente', 'clientes')}. Lo apunto en unos segundos.`
}

export interface Resultado { bien: { clave: string; texto: string }[]; mal: { clave: string; nombre: string; porque: string }[] }

/** Lo hecho: «Validados 12 asientos de 3 clientes.» · «Aprobadas 10 de 12 facturas. No he podido: …». */
export function textoResultado(tipo: TipoBandeja, xs: readonly ItemBandeja[], r: Resultado): { texto: string; tono: 'ok' | 'falta' } {
  const t = NOMBRE_TIPO[tipo]
  const bien = xs.filter((x) => r.bien.some((b) => b.clave === x.clave))
  if (r.mal.length === 0) {
    if (xs.length === 1) return { texto: r.bien[0]?.texto || `${t.aprobada}: ${xs[0].titulo}.`, tono: 'ok' }
    const cs = clientesDe(bien)
    return { texto: `${t.aprobadas} ${pl(bien.length, t.uno, t.varios)} de ${cs.length === 1 ? cs[0] : pl(cs.length, 'cliente', 'clientes')}.`, tono: 'ok' }
  }
  const no = r.mal.slice(0, 3).map((m) => `${m.nombre}: ${m.porque}`).join(' · ')
  const mas = r.mal.length > 3 ? ` y ${pl(r.mal.length - 3, 'más', 'más')}` : ''
  return { texto: `${t.aprobadas} ${n(bien.length)} de ${pl(xs.length, t.uno, t.varios)}. No he podido: ${no}${mas}. Siguen en la bandeja.`, tono: 'falta' }
}

/** La siguiente al aprobar una: la de después en la lista; si era la última, la primera que quede. */
export function siguiente(lista: readonly ItemBandeja[], clave: string): string | null {
  const i = lista.findIndex((x) => x.clave === clave)
  const resto = lista.filter((x) => x.clave !== clave)
  if (resto.length === 0) return null
  return (resto[i] ?? resto[0]).clave
}

// ── 21/12 · Lo del CRM: las conversaciones sin contestar ─────────────────────────────────────────────
//
// No se aprueban aquí: la fila lleva a la bandeja del CRM en su vista «Sin contestar». Se cuentan con la MISMA vara que
// esa vista (regla 31: bandejaModelo.enVista), así que la cifra de la fila es la que se ve al llegar. No suman al total
// de la cabecera: ese es el de Hoy (lo que espera tu sí en contabilidad).

export interface ResumenCrm {
  total: number
  correo: number
  whatsapp: number
  /** Cuánto lleva esperando la que más («3 días»), y si pasa de las 2 h del aviso del CRM. */
  laQueMas: { texto: string; urgente: boolean } | null
}

/** Las sin contestar de la bandeja del CRM. `externas`: las copiadas de Bitrix24 (se contestan allí: no cuentan). */
export function resumenCrm(lista: readonly FilaBandeja[], externas: readonly ExternoConv[], ahora: Date = new Date()): ResumenCrm {
  const ext = new Map(externas.map((e) => [e.id, e]))
  const sin = lista.map((c) => { const e = ext.get(c.id); return e ? { ...c, ...e, id: c.id } : c })
    .filter((c) => enVista(c, 'sin_contestar', null))
  const masVieja = sin.filter((c) => c.ultima_entrada_at).sort((a, b) => Date.parse(a.ultima_entrada_at ?? '') - Date.parse(b.ultima_entrada_at ?? ''))[0]
  return {
    total: sin.length,
    correo: sin.filter((c) => c.canal === 'correo').length,
    whatsapp: sin.filter((c) => c.canal === 'whatsapp').length,
    laQueMas: masVieja ? espera(masVieja, ahora) : null,
  }
}

/** «Conversaciones sin contestar», en singular si es una. */
export const queCrm = (total: number): string => (total === 1 ? 'Conversación sin contestar' : 'Conversaciones sin contestar')

/** «4 por correo y 2 por WhatsApp · la que más lleva, 3 días». */
export function quienCrm(r: ResumenCrm): string {
  const canales = [r.correo > 0 ? `${n(r.correo)} por correo` : '', r.whatsapp > 0 ? `${n(r.whatsapp)} por WhatsApp` : ''].filter(Boolean)
  const donde = canales.length === 2 ? canales.join(' y ') : r.correo > 0 ? 'Por correo' : 'Por WhatsApp'
  return [donde, r.laQueMas ? `la que más lleva, ${r.laQueMas.texto}` : ''].filter(Boolean).join(' · ')
}

export { n as numeroEs, pl as pluralEs }
