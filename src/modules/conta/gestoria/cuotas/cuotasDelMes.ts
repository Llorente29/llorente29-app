// src/modules/conta/gestoria/cuotas/cuotasDelMes.ts
//
// CUO1 · «Lo que se cobrará en {mes}», cuota a cuota, frente a GoCardless. Puro: sin pintar y sin base (lo prueba
// tests/unit/modules/conta/gestoria/cuotasDelMes.test.ts). Regla de Julio (19/12, innegociable): hasta la pausa de las suscripciones
// (C4) la cifra a cobrar es la de GoCardless, al céntimo. Aquí se ve cuota a cuota si Sumied la iguala y, si no, se calcula la base que
// la iguala. NO duplica el cálculo: cada importe sale de reciboDelMes (_shared/tarifa/precio.ts), el mismo que usa el cobro, con el
// fiscal de la empresa (base + IVA − retención, línea a línea). frenteAGocardless.ts (Q08) hace lo mismo por cliente; esto baja a la cuota.
import { catalogoYAsignaciones } from '../../../../../supabase/functions/_shared/cobro/datos'
import { cuotaDeBase, euros as eur, reciboDelMes, vale, type LineaDelRecibo } from '../../../../../supabase/functions/_shared/tarifa/precio'
import { mesSiguiente } from '../../../../../supabase/functions/_shared/cobro/recibo'
import { figura } from '../vista'

type Fila = Record<string, unknown>
const filas = (x: unknown): Fila[] => (Array.isArray(x) ? (x as Fila[]) : [])
const txt = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null)
const centimos = (v: unknown): number => Math.round(Number(v ?? 0) * 100)

/** Lo que devuelve la pantalla de Clientes (conta_pantalla_clientes) y lo fiscal del cobro: lo mismo que lee G04. */
export interface Pantalla {
  clientes: Fila[]; servicios: Fila[]; precios: Fila[]; asignaciones: Fila[]; niveles: Fila[]; paquetes: Fila[]
  lineasDePaquete: Fila[]; ajustes: Fila[]; fiscal?: unknown
}
/** Una suscripción de GoCardless (conta_gc_suscripcion) y un cliente de GoCardless (conta_gc_cliente). */
export interface SuscripcionGc { gcId: string; gcClienteId: string; nombre: string; importe: number | null; fecha: string | null; estado: string }
export interface ClienteGc { gcId: string; nombre: string | null; partyId: string | null }

/** PREV1 · 'sin_ficha': GoCardless cobra a alguien que no tiene ficha en Sumied (no se puede facturar solo). */
export type EstadoCuota = 'cuadra' | 'no_cuadra' | 'solo_sumied' | 'solo_gc' | 'sin_atar' | 'sin_ficha'
export const ESTADOS: readonly EstadoCuota[] = ['no_cuadra', 'sin_ficha', 'solo_sumied', 'solo_gc', 'sin_atar', 'cuadra']

export interface Igualar {
  puede: boolean
  /** El importe_propio (la BASE, en céntimos) que deja a Sumied igual que GoCardless, comprobado recalculando. */
  baseCent?: number
  /** Si no puede, por qué, en palabras de la calle (lo decide la persona responsable). */
  porque?: string
}

export interface FilaCuota {
  clave: string
  lineaId: string | null
  gcId: string | null
  /** PREV1 · Id del cliente en GoCardless (para el Excel y para «Crear ficha»). */
  gcClienteId: string | null
  /** PREV1 · Día del cobro de GoCardless (AAAA-MM-DD). Null: GoCardless no cobra esta cuota en el mes. */
  fecha: string | null
  /** PREV1 · Por qué no se cobra este mes (solo si GoCardless no la cobra), para el Excel. */
  motivo: string | null
  clienteId: string | null
  cliente: string
  nif: string | null
  codigo: string | null
  figura: string
  concepto: string
  baseCent: number | null
  /** Lo que cobraría Sumied de esta cuota (base + IVA − retención con tarifas sin IVA). Null: sin cálculo. */
  sumiedCent: number | null
  /** Lo que GoCardless cobra en el mes por la suscripción de esta cuota. Null: no cobra en el mes. */
  gcCent: number | null
  estado: EstadoCuota
  /** GoCardless − Sumied, en céntimos (solo si cobran los dos o uno de ellos). */
  difCent: number
  igualar: Igualar
  /** El importe propio que tiene ahora la cuota (€), para que la base no pise un cambio hecho mientras tanto. Null: precio de la tarifa. */
  propioAntes: number | null
}

export const ESTADO_EN_PALABRAS: Record<EstadoCuota, string> = {
  cuadra: 'Cuadra', no_cuadra: 'No cuadra', solo_sumied: 'Solo en Sumied', solo_gc: 'Solo en GoCardless', sin_atar: 'Sin atar', sin_ficha: 'Sin ficha',
}

/**
 * La base (céntimos) cuyo IVA y retención, redondeados línea a línea como el cobro (cuotaDeBase), dan EXACTAMENTE lo que cobra
 * GoCardless: base + IVA − retención = gcCent. Entre las que lo dan, la más cercana a la actual. Null si ninguna (no se inventa).
 */
export function baseInversa(gcCent: number, ivaPct: number, retPct: number, actualCent: number | null = null): number | null {
  if (gcCent < 0) return null
  const b0 = Math.round(gcCent / (1 + ivaPct / 100 - retPct / 100))
  const sirven: number[] = []
  for (let b = Math.max(0, b0 - 6); b <= b0 + 6; b++) if (b + cuotaDeBase(b, ivaPct) - cuotaDeBase(b, retPct) === gcCent) sirven.push(b)
  if (!sirven.length) return null
  const ref = actualCent ?? b0
  return sirven.sort((a, b) => Math.abs(a - ref) - Math.abs(b - ref) || a - b)[0]!
}

const MOTIVO_SIN_COBRO = 'GoCardless no cobra esta cuota en el mes'
const mesDe = (d: unknown): string => String(d ?? '').slice(0, 7)

/** El cálculo del cobro de una cliente: sus líneas del mes, por id de asignación. Con el importe de una línea cambiado si se dice. */
function lineasDeCliente(p: Pantalla, empresa: string, clienteId: string, mes: string, cambio?: { id: string; importePropio: number }): Map<string, LineaDelRecibo> {
  const asignaciones = filas(p.asignaciones).map((a) => (cambio && a.id === cambio.id ? { ...a, importe_propio: cambio.importePropio } : a))
  const { catalogo, asignaciones: as } = catalogoYAsignaciones({
    servicios: filas(p.servicios), precios: filas(p.precios), asignaciones, niveles: filas(p.niveles), paquetes: filas(p.paquetes),
    lineasDePaquete: filas(p.lineasDePaquete), ajustes: filas(p.ajustes).filter((a) => a.company_id === empresa), fiscal: p.fiscal,
  }, { conSueltos: false })
  return new Map(reciboDelMes(catalogo, as, clienteId, empresa, mes).lineas.map((l) => [l.asignacionId, l]))
}

/** Todas las cuotas del mes de una empresa, frente a GoCardless. */
export function cuotasDelMes(p: Pantalla, susc: readonly SuscripcionGc[], gcClientes: readonly ClienteGc[], empresa: string, mes: string): FilaCuota[] {
  const gcPorId = new Map(susc.map((s) => [s.gcId, s]))
  const cobraEnElMes = (s: SuscripcionGc | undefined): s is SuscripcionGc => !!s && s.estado === 'active' && !!s.fecha && s.fecha.slice(0, 7) === mes && s.importe !== null
  const clientes = new Map(filas(p.clientes).filter((c) => c.empresa_id === empresa).map((c) => [String(c.cliente_id), c]))
  const nombreGc = new Map(gcClientes.map((c) => [c.gcId, c]))
  const fichaDelGc = new Map<string, string>()
  for (const c of filas(p.clientes)) if (c.empresa_id === empresa && c.cliente_en_gocardless) fichaDelGc.set(String(c.cliente_en_gocardless), String(c.cliente_id))
  for (const c of gcClientes) if (c.partyId && !fichaDelGc.has(c.gcId)) fichaDelGc.set(c.gcId, c.partyId)

  const porCliente = new Map<string, Map<string, LineaDelRecibo>>()
  const lineasDe = (id: string) => { let m = porCliente.get(id); if (!m) { m = lineasDeCliente(p, empresa, id, mes); porCliente.set(id, m) } return m }
  const quien = (id: string | null, gcClienteId: string | null) => {
    const c = id ? clientes.get(id) : undefined
    const nif = txt(c?.nif)
    return {
      cliente: txt(c?.cliente) ?? txt(nombreGc.get(gcClienteId ?? '')?.nombre) ?? gcClienteId ?? 'Sin ficha', nif,
      codigo: txt(c?.ficha_en_el_crm), figura: figura(nif) ?? 'Sin NIF',
    }
  }

  const salida: FilaCuota[] = []
  const vistas = new Set<string>()
  for (const a of filas(p.asignaciones)) {
    const id = String(a.id)
    if (a.empresa_id !== empresa || a.tipo !== 'cuota' || !id.startsWith('linea:') || !vale(mesDe(a.desde), a.hasta ? mesDe(a.hasta) : null, mes)) continue
    const linea = lineasDe(String(a.cliente_id)).get(id)
    if (!linea) continue // una anual fuera de su mes, o un trabajador sumado a otra línea
    const gcId = txt(a.suscripcion_gc_id)
    const s = gcId ? gcPorId.get(gcId) : undefined
    const gcCent = cobraEnElMes(s) ? centimos(s.importe) : null
    if (gcCent !== null && gcId) vistas.add(gcId)
    const sumiedCent = linea.importeCent
    const estado: EstadoCuota = !gcId ? 'sin_atar' : gcCent === null ? 'solo_sumied' : sumiedCent === gcCent ? 'cuadra' : 'no_cuadra'
    const concepto = [linea.texto, txt(a.detalle)].filter(Boolean).join(' · ')
    const fila: FilaCuota = {
      clave: id, lineaId: id.slice('linea:'.length), gcId, gcClienteId: s?.gcClienteId ?? null, fecha: gcCent === null ? null : s!.fecha, motivo: estado === 'solo_sumied' ? MOTIVO_SIN_COBRO : null, clienteId: String(a.cliente_id), ...quien(String(a.cliente_id), s?.gcClienteId ?? null),
      concepto, baseCent: linea.fiscal?.baseCent ?? sumiedCent, sumiedCent, gcCent, estado,
      difCent: (gcCent ?? 0) - (sumiedCent ?? 0), igualar: { puede: false }, propioAntes: a.importe_propio == null ? null : Number(a.importe_propio),
    }
    if (estado === 'no_cuadra') fila.igualar = comoIgualar(p, empresa, mes, a, linea, gcCent!)
    salida.push(fila)
  }
  for (const s of susc) {
    if (!cobraEnElMes(s) || vistas.has(s.gcId)) continue
    const cli = fichaDelGc.get(s.gcClienteId) ?? null
    salida.push({
      clave: `gc:${s.gcId}`, lineaId: null, gcId: s.gcId, gcClienteId: s.gcClienteId, fecha: s.fecha, motivo: null, clienteId: cli, ...quien(cli, s.gcClienteId), concepto: s.nombre, baseCent: null, sumiedCent: null,
      gcCent: centimos(s.importe), estado: cli ? 'solo_gc' : 'sin_ficha', difCent: centimos(s.importe), propioAntes: null, igualar: { puede: false, porque: cli ? 'No hay cuota en Sumied para esta suscripción: se crea desde la ficha del cliente.' : 'GoCardless cobra a alguien que no tiene ficha en Sumied: no se puede facturar solo. Se crea la ficha.' },
    })
  }
  return salida.sort((x, y) => ESTADOS.indexOf(x.estado) - ESTADOS.indexOf(y.estado) || (x.fecha ?? '9999').localeCompare(y.fecha ?? '9999') || Math.abs(y.difCent) - Math.abs(x.difCent) || x.cliente.localeCompare(y.cliente, 'es') || x.concepto.localeCompare(y.concepto, 'es'))
}

/**
 * Qué base deja la cuota igual que GoCardless, y la COMPRUEBA: se vuelve a calcular el cobro del cliente con esa base y tiene que
 * dar exactamente lo de GoCardless. Si no hay base exacta, no se toca y se dice por qué.
 */
function comoIgualar(p: Pantalla, empresa: string, mes: string, a: Fila, linea: LineaDelRecibo, gcCent: number): Igualar {
  if (a.empleado_nombre) return { puede: false, porque: 'Va por trabajador: el importe de GoCardless es el total de varios, no se puede poner en una sola línea.' }
  if (a.periodo === 'unidad') return { puede: false, porque: 'Se cobra por uso: no tiene un importe fijo que igualar.' }
  const fiscal = linea.fiscal
  const base = fiscal ? baseInversa(gcCent, fiscal.ivaPct, fiscal.retencionPct, fiscal.baseCent) : gcCent
  if (base === null) {
    const f = fiscal!
    return { puede: false, porque: `Ninguna base da ${eur(gcCent)} con un ${f.ivaPct} % de IVA${f.retencionPct ? ` y un ${f.retencionPct} % de retención` : ''}: lo decide la persona responsable.` }
  }
  const cambio = { id: String(a.id), importePropio: base / 100 }
  const despues = lineasDeCliente(p, empresa, String(a.cliente_id), mes, cambio).get(String(a.id))
  if (!despues || despues.importeCent !== gcCent) {
    return { puede: false, porque: `Con esa base saldría ${despues?.importeCent == null ? 'sin precio' : eur(despues.importeCent)} y no ${eur(gcCent)}: no se toca; lo decide la persona responsable.` }
  }
  // Una cuota anual de la tarifa sale entera en su mes y no en los demás; con un importe propio al mes saldría cada mes. El mes siguiente
  // tiene que estar igual que antes (si salía, sigue saliendo con lo mismo; si no salía, sigue sin salir).
  const sig = mesSiguiente(mes)
  const antesSig = lineasDeCliente(p, empresa, String(a.cliente_id), sig).get(String(a.id))
  const despuesSig = lineasDeCliente(p, empresa, String(a.cliente_id), sig, cambio).get(String(a.id))
  if (!!antesSig !== !!despuesSig || (despuesSig && despuesSig.importeCent !== despues.importeCent)) {
    return { puede: false, porque: 'Es una cuota anual o cambia de un mes a otro: igualarla la cobraría cada mes. Lo decide la persona responsable.' }
  }
  return { puede: true, baseCent: base }
}

/** `desde` y `hasta` (AAAA-MM-DD, ambos incluidos): filtran por la fecha de cobro de GoCardless; sin fecha, la cuota no entra si hay fechas. */
export interface Filtro { q: string; concepto: string; estado: EstadoCuota | ''; figura: string; desde: string; hasta: string }
export const SIN_FILTRO: Filtro = { q: '', concepto: '', estado: '', figura: '', desde: '', hasta: '' }
const sinTildes = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Filtra por nombre, NIF o código; por concepto; por estado; y por tipo de cliente. Es lo que reutilizará SEL1. */
export function filtrarCuotas(f: readonly FilaCuota[], x: Filtro): FilaCuota[] {
  const q = sinTildes(x.q.trim())
  const c = sinTildes(x.concepto.trim())
  return f.filter((r) =>
    (!q || [r.cliente, r.nif ?? '', r.codigo ?? ''].some((t) => sinTildes(t).includes(q))) &&
    (!c || sinTildes(r.concepto).includes(c)) && (!x.estado || r.estado === x.estado) && (!x.figura || r.figura === x.figura) &&
    (!x.desde || (!!r.fecha && r.fecha >= x.desde)) && (!x.hasta || (!!r.fecha && r.fecha <= x.hasta)))
}

export interface Resumen {
  cuotas: number
  gcCent: number
  sumiedCent: number
  difCent: number
  /** Cuántas cuotas no son iguales (no cuadra, solo en uno o sin atar) y por cuánto en total. */
  distintas: number
  distintasCent: number
  porEstado: Record<EstadoCuota, number>
  /** PREV1 · Lo que GoCardless cobra en el mes: cuántos cobros, primera y última fecha. */
  cobros: number
  primera: string | null
  ultima: string | null
  /** PREV1 · Las que no tienen ficha: cuántas y por cuánto (GoCardless). */
  sinFicha: number
  sinFichaCent: number
}

export function resumirCuotas(f: readonly FilaCuota[]): Resumen {
  const porEstado = { cuadra: 0, no_cuadra: 0, solo_sumied: 0, solo_gc: 0, sin_atar: 0, sin_ficha: 0 } as Record<EstadoCuota, number>
  for (const r of f) porEstado[r.estado]++
  const gcCent = f.reduce((s, r) => s + (r.gcCent ?? 0), 0)
  const sumiedCent = f.reduce((s, r) => s + (r.sumiedCent ?? 0), 0)
  const distintas = f.filter((r) => r.estado !== 'cuadra')
  const fechas = f.map((r) => r.fecha).filter((x): x is string => !!x).sort()
  return {
    cuotas: f.length, gcCent, sumiedCent, difCent: gcCent - sumiedCent, distintas: distintas.length, distintasCent: distintas.reduce((s, r) => s + Math.abs(r.difCent), 0), porEstado,
    cobros: f.filter((r) => r.gcCent !== null).length, primera: fechas[0] ?? null, ultima: fechas[fechas.length - 1] ?? null,
    sinFicha: porEstado.sin_ficha, sinFichaCent: f.filter((r) => r.estado === 'sin_ficha').reduce((s, r) => s + (r.gcCent ?? 0), 0),
  }
}

export const CABECERA_EXCEL = ['Fecha de cobro', 'Cliente', 'NIF', 'Código', 'Tipo', 'Concepto', 'Base (€)', 'Cobraría Sumied (€)', 'Cobrará GoCardless (€)', 'Diferencia (€)', 'Estado', 'Id GoCardless', 'Motivo (fuera)']

/** Las filas del Excel: las mismas que la pantalla (ya filtradas) y, al final, una fila de totales. */
export function filasExcel(f: readonly FilaCuota[]): (string | number | null)[][] {
  const r = resumirCuotas(f)
  const base = f.reduce((s, x) => s + (x.baseCent ?? 0), 0)
  return [
    ...f.map((x) => [x.fecha, x.cliente, x.nif, x.codigo, x.figura, x.concepto, x.baseCent === null ? null : x.baseCent / 100, x.sumiedCent === null ? null : x.sumiedCent / 100,
      x.gcCent === null ? null : x.gcCent / 100, x.difCent / 100, ESTADO_EN_PALABRAS[x.estado], x.gcClienteId, x.motivo]),
    [null, `TOTAL · ${r.cuotas} cuotas`, null, null, null, null, base / 100, r.sumiedCent / 100, r.gcCent / 100, r.difCent / 100, `${r.distintas} distintas`, null, null],
  ]
}

export const nombreExcel = (empresa: string, mes: string) =>
  `cobro_${empresa.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '')}_${mes}.xlsx`

/** Las que se pueden igualar en bloque («todas las que no cuadran»): las que cuadran en la comprobación. */
export const igualables = (f: readonly FilaCuota[]) => f.filter((r) => r.estado === 'no_cuadra' && r.igualar.puede)
