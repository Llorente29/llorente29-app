// src/modules/conta/gestoria/cuotas/cuotasDelMes.ts
//
// CUO1 · «Lo que se cobrará en {mes}», cuota a cuota, frente a GoCardless. Puro: sin pintar y sin base (lo prueba
// tests/unit/modules/conta/gestoria/cuotasDelMes.test.ts). Regla de Julio (19/12, innegociable): hasta la pausa de las suscripciones
// (C4) la cifra a cobrar es la de GoCardless, al céntimo. Aquí se ve cuota a cuota si Sumied la iguala y, si no, se calcula la base que
// la iguala. NO duplica el cálculo: cada importe sale de reciboDelMes (_shared/tarifa/precio.ts), el mismo que usa el cobro, con el
// fiscal de la empresa (base + IVA − retención, línea a línea). frenteAGocardless.ts (Q08) hace lo mismo por cliente; esto baja a la cuota.
import { catalogoYAsignaciones, preciosDeMeses } from '../../../../../supabase/functions/_shared/cobro/datos'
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
export interface SuscripcionGc {
  gcId: string; gcClienteId: string; nombre: string; importe: number | null; fecha: string | null; estado: string
  /** PREV3 · Cada cuánto cobra (intervalo 'monthly'/'yearly' y cada N), su importe de siempre y su fin, para saber si cobra en un mes posterior al
   *  próximo cobro: una mensual que cobra el 24/12 vuelve a cobrar el 24/01. */
  intervalo?: string | null; cada?: number | null; importeBase?: number | null; fin?: string | null
}

/** PREV3 · Lo que una suscripción cobra en un mes: su próximo cobro si cae en él o, si es mensual y ese cobro es de un mes anterior, el
 *  mismo día del mes con su importe de siempre (salvo que acabe antes). Null si no cobra en el mes. */
export function cobroEnElMes(s: SuscripcionGc | undefined, mes: string): { fecha: string; importe: number } | null {
  if (!s || s.estado !== 'active' || !s.fecha || s.importe === null) return null
  const m = s.fecha.slice(0, 7)
  if (m === mes) return { fecha: s.fecha, importe: s.importe }
  if (m > mes || s.intervalo !== 'monthly' || (s.cada ?? 1) !== 1 || s.importeBase == null) return null
  const [a, b] = mes.split('-').map(Number)
  const ultimo = new Date(Date.UTC(a!, b!, 0)).getUTCDate()
  const fecha = `${mes}-${String(Math.min(Number(s.fecha.slice(8, 10)), ultimo)).padStart(2, '0')}`
  if (s.fin && s.fin < fecha) return null
  return { fecha, importe: s.importeBase }
}
export interface ClienteGc { gcId: string; nombre: string | null; partyId: string | null }
/** PREV3 · Un cargo suelto de GoCardless (conta_gc_cobro sin suscripción) que aún no se ha pasado: también se cobra ese mes. */
export interface CargoSueltoGc { gcId: string; gcClienteId: string | null; fecha: string; importe: number; descripcion: string; estado: string }

/** PREV1 · 'sin_ficha': GoCardless cobra a alguien que no tiene ficha en Sumied (no se puede facturar solo). */
/** PREV3 · 'suelto': un cargo suelto de GoCardless del mes (no es una cuota; suma en lo previsto, no en las diferencias). */
/** PREV5 · Cuando cobra Sumied (trasPausa.ts): 'por_sumied' (cuota que va en su nota), 'extra' (trabajo extra) y 'no_se_cobra' (con su motivo). */
export type EstadoCuota = 'cuadra' | 'no_cuadra' | 'solo_sumied' | 'solo_gc' | 'sin_atar' | 'sin_ficha' | 'suelto' | 'por_sumied' | 'extra' | 'no_se_cobra'
export const ESTADOS: readonly EstadoCuota[] = ['no_cuadra', 'sin_ficha', 'solo_sumied', 'solo_gc', 'sin_atar', 'suelto', 'extra', 'no_se_cobra', 'cuadra', 'por_sumied']
/** Lo que se cobra y no es una cuota. */
export const fueraDeCuota = (e: EstadoCuota) => e === 'suelto' || e === 'extra'
const SIN_DIFERENCIA = new Set<EstadoCuota>(['cuadra', 'suelto', 'por_sumied', 'extra', 'no_se_cobra'])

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
  /** PREV3 · Cuántos cargos de GoCardless hay en la fila (una línea de trabajadores lleva uno por trabajador). */
  cobrosGc?: number
  /** GoCardless − Sumied, en céntimos (solo si cobran los dos o uno de ellos). */
  difCent: number
  igualar: Igualar
  /** El importe propio que tiene ahora la cuota (€), para que la base no pise un cambio hecho mientras tanto. Null: precio de la tarifa. */
  propioAntes: number | null
}

export const ESTADO_EN_PALABRAS: Record<EstadoCuota, string> = {
  cuadra: 'Cuadra', no_cuadra: 'No cuadra', solo_sumied: 'Solo en Sumied', solo_gc: 'Solo en GoCardless', sin_atar: 'Sin atar', sin_ficha: 'Sin ficha',
  suelto: 'Cargo suelto', por_sumied: 'Se cobra', extra: 'Trabajo extra', no_se_cobra: 'No se cobra este mes',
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
/** Los estados de un cargo de GoCardless que aún se va a pasar (o se está pasando). */
const SUELTO_PENDIENTE = new Set(['pending_customer_approval', 'pending_submission', 'submitted'])
const mesDe = (d: unknown): string => String(d ?? '').slice(0, 7)

/** El cálculo del cobro de una cliente: sus líneas del mes, por id de asignación. Con el importe de una línea cambiado si se dice. */
function lineasDeCliente(p: Pantalla, empresa: string, clienteId: string, mes: string, cambio?: { id: string; importePropio: number }): Map<string, LineaDelRecibo> {
  return calculoDeCliente(p, empresa, clienteId, mes, cambio).lineas
}

/**
 * El cálculo del cobro de una cliente y, PREV3, a qué línea va cada trabajador: el cobro junta los trabajadores de un mismo servicio en la
 * línea del primero (catalogoYAsignaciones), y cada trabajador tiene su propia suscripción en GoCardless. grupoDe: id de la línea del
 * trabajador → id de la línea que lo cobra.
 */
function calculoDeCliente(p: Pantalla, empresa: string, clienteId: string, mes: string, cambio?: { id: string; importePropio: number }): { lineas: Map<string, LineaDelRecibo>; grupoDe: Map<string, string> } {
  const asignaciones = filas(p.asignaciones).map((a) => (cambio && a.id === cambio.id ? { ...a, importe_propio: cambio.importePropio } : a))
  const { catalogo, asignaciones: as } = catalogoYAsignaciones({
    servicios: filas(p.servicios), precios: filas(p.precios), asignaciones, niveles: filas(p.niveles), paquetes: filas(p.paquetes),
    lineasDePaquete: filas(p.lineasDePaquete), ajustes: filas(p.ajustes).filter((a) => a.company_id === empresa), fiscal: p.fiscal,
  }, { conSueltos: false })
  const grupoDe = new Map<string, string>()
  for (const g of as) for (const t of g.trabajadores ?? []) if (t.lineaId && `linea:${t.lineaId}` !== g.id) grupoDe.set(`linea:${t.lineaId}`, g.id)
  return { lineas: new Map(reciboDelMes(catalogo, as, clienteId, empresa, mes).lineas.map((l) => [l.asignacionId, l])), grupoDe }
}

/** Todas las cuotas del mes de una empresa, frente a GoCardless. */
export function cuotasDelMes(p: Pantalla, susc: readonly SuscripcionGc[], gcClientes: readonly ClienteGc[], empresa: string, mes: string, sueltos: readonly CargoSueltoGc[] = []): FilaCuota[] {
  const gcPorId = new Map(susc.map((s) => [s.gcId, s]))
  const cobro = new Map(susc.map((s) => [s.gcId, cobroEnElMes(s, mes)]))
  const cobraEnElMes = (s: SuscripcionGc | undefined): s is SuscripcionGc => !!s && !!cobro.get(s.gcId)
  const importeDe = (s: SuscripcionGc) => centimos(cobro.get(s.gcId)!.importe)
  const fechaDe = (s: SuscripcionGc) => cobro.get(s.gcId)!.fecha
  const clientes = new Map(filas(p.clientes).filter((c) => c.empresa_id === empresa).map((c) => [String(c.cliente_id), c]))
  const nombreGc = new Map(gcClientes.map((c) => [c.gcId, c]))
  const fichaDelGc = new Map<string, string>()
  for (const c of filas(p.clientes)) if (c.empresa_id === empresa && c.cliente_en_gocardless) fichaDelGc.set(String(c.cliente_en_gocardless), String(c.cliente_id))
  for (const c of gcClientes) if (c.partyId && !fichaDelGc.has(c.gcId)) fichaDelGc.set(c.gcId, c.partyId)

  const porCliente = new Map<string, ReturnType<typeof calculoDeCliente>>()
  const calculoDe = (id: string) => { let m = porCliente.get(id); if (!m) { m = calculoDeCliente(p, empresa, id, mes); porCliente.set(id, m) } return m }
  const lineasDe = (id: string) => calculoDe(id).lineas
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
  const delMes = (a: Fila) => {
    const id = String(a.id)
    return a.empresa_id === empresa && a.tipo === 'cuota' && id.startsWith('linea:') && vale(mesDe(a.desde), a.hasta ? mesDe(a.hasta) : null, mes)
  }
  // PREV3 · El cobro junta los trabajadores de un servicio en la línea del primero, pero en GoCardless cada trabajador tiene su propia
  // suscripción. Antes solo se emparejaba la del primero y las demás salían «solo en GoCardless» y la línea «no cuadra», siendo el mismo
  // dinero. Ahora la línea suma lo que GoCardless cobra en el mes por todas las suscripciones de sus trabajadores.
  const deTrabajadores = new Map<string, string[]>()
  // La línea del grupo lleva el id del primer trabajador, que puede ser uno ya de baja (fuera del mes): entonces la fila la lleva el primer
  // trabajador del mes («anfitrión»), con el cálculo del grupo. Si no, el grupo no salía y sus suscripciones quedaban «solo en GoCardless».
  const porId = new Map(filas(p.asignaciones).map((a) => [String(a.id), a]))
  const anfitrion = new Map<string, string>()
  for (const a of filas(p.asignaciones)) {
    if (!delMes(a)) continue
    const grupo = calculoDe(String(a.cliente_id)).grupoDe.get(String(a.id))
    if (!grupo) continue
    const g = txt(a.suscripcion_gc_id)
    if (g) deTrabajadores.set(grupo, [...(deTrabajadores.get(grupo) ?? []), g])
    const cabeza = porId.get(grupo)
    if ((!cabeza || !delMes(cabeza)) && !anfitrion.has(grupo)) anfitrion.set(grupo, String(a.id))
  }
  const anfitrionDe = new Map([...anfitrion.entries()].map(([g, id]) => [id, g]))
  for (const a of filas(p.asignaciones)) {
    if (!delMes(a)) continue
    const id = String(a.id)
    const grupoAcogido = anfitrionDe.get(id)
    const linea = lineasDe(String(a.cliente_id)).get(grupoAcogido ?? id)
    if (!linea) continue // una anual fuera de su mes, o un trabajador sumado a otra línea (su suscripción va en esa línea)
    const gcId = txt(a.suscripcion_gc_id)
    const todas = [...new Set([...(gcId ? [gcId] : []), ...(deTrabajadores.get(grupoAcogido ?? id) ?? [])])]
    const cobran = todas.map((g) => gcPorId.get(g)).filter(cobraEnElMes)
    for (const s of cobran) vistas.add(s.gcId)
    const s = cobran[0] ?? (gcId ? gcPorId.get(gcId) : undefined)
    const gcCent = cobran.length ? cobran.reduce((t, x) => t + importeDe(x), 0) : null
    const sumiedCent = linea.importeCent
    const estado: EstadoCuota = !todas.length ? 'sin_atar' : gcCent === null ? 'solo_sumied' : sumiedCent === gcCent ? 'cuadra' : 'no_cuadra'
    const concepto = [linea.texto, txt(a.detalle)].filter(Boolean).join(' · ')
    const fecha = cobran.length ? cobran.map(fechaDe).sort()[0]! : null
    const fila: FilaCuota = {
      clave: id, lineaId: id.slice('linea:'.length), gcId: s?.gcId ?? gcId, gcClienteId: s?.gcClienteId ?? null, fecha, motivo: estado === 'solo_sumied' ? MOTIVO_SIN_COBRO : null, clienteId: String(a.cliente_id), ...quien(String(a.cliente_id), s?.gcClienteId ?? null),
      concepto, baseCent: linea.fiscal?.baseCent ?? sumiedCent, sumiedCent, gcCent, estado,
      difCent: (gcCent ?? 0) - (sumiedCent ?? 0), igualar: { puede: false }, propioAntes: a.importe_propio == null ? null : Number(a.importe_propio), cobrosGc: cobran.length,
    }
    if (estado === 'no_cuadra') fila.igualar = comoIgualar(p, empresa, mes, a, linea, gcCent!)
    if (estado === 'no_cuadra' && cobran.length > 1) fila.igualar = { puede: false, porque: `GoCardless cobra ${cobran.length} suscripciones de trabajadores por ${eur(gcCent!)} y Sumied cuenta ${linea.trabajadores ?? '?'} trabajadores por ${sumiedCent == null ? 'sin precio' : eur(sumiedCent)}: falta o sobra algún trabajador.` }
    salida.push(fila)
  }
  for (const s of susc) {
    if (!cobraEnElMes(s) || vistas.has(s.gcId)) continue
    const cli = fichaDelGc.get(s.gcClienteId) ?? null
    salida.push({
      clave: `gc:${s.gcId}`, lineaId: null, gcId: s.gcId, gcClienteId: s.gcClienteId, fecha: fechaDe(s), motivo: null, clienteId: cli, ...quien(cli, s.gcClienteId), concepto: s.nombre, baseCent: null, sumiedCent: null,
      gcCent: importeDe(s), estado: cli ? 'solo_gc' : 'sin_ficha', difCent: importeDe(s), propioAntes: null, igualar: { puede: false, porque: cli ? 'No hay cuota en Sumied para esta suscripción: se crea desde la ficha del cliente.' : 'GoCardless cobra a alguien que no tiene ficha en Sumied: no se puede facturar solo. Se crea la ficha.' },
    })
  }
  // PREV3 · Los cargos sueltos que GoCardless pasará en el mes: suman en lo previsto (lo que dice el panel de GoCardless), no son cuotas.
  for (const c of sueltos) {
    if (c.fecha.slice(0, 7) !== mes || !SUELTO_PENDIENTE.has(c.estado)) continue
    const cli = c.gcClienteId ? fichaDelGc.get(c.gcClienteId) ?? null : null
    salida.push({
      clave: `suelto:${c.gcId}`, lineaId: null, gcId: c.gcId, gcClienteId: c.gcClienteId, fecha: c.fecha, motivo: null, clienteId: cli, ...quien(cli, c.gcClienteId), concepto: c.descripcion || 'Cargo suelto',
      baseCent: null, sumiedCent: null, gcCent: centimos(c.importe), estado: 'suelto', difCent: 0, propioAntes: null,
      igualar: { puede: false, porque: 'Cargo suelto de GoCardless (no es una cuota): se cobra una vez este mes.' },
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
  const puesto = preciosDeMeses(a).find((x) => vale(x.desde, x.hasta, mes))
  if (puesto) return { puede: false, porque: `Tiene un precio puesto para este mes (${puesto.motivo}): se cambia o se quita desde la ficha del cliente, en «Su tarifa».` }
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
  /** PREV3 · Los cargos sueltos de GoCardless del mes: cuántos y por cuánto. */
  sueltos: number
  sueltosCent: number
}

export function resumirCuotas(f: readonly FilaCuota[]): Resumen {
  const porEstado = { cuadra: 0, no_cuadra: 0, solo_sumied: 0, solo_gc: 0, sin_atar: 0, sin_ficha: 0, suelto: 0, por_sumied: 0, extra: 0, no_se_cobra: 0 } as Record<EstadoCuota, number>
  for (const r of f) porEstado[r.estado]++
  const gcCent = f.reduce((s, r) => s + (r.gcCent ?? 0), 0)
  const sumiedCent = f.reduce((s, r) => s + (r.sumiedCent ?? 0), 0)
  const distintas = f.filter((r) => !SIN_DIFERENCIA.has(r.estado))
  const fechas = f.map((r) => r.fecha).filter((x): x is string => !!x).sort()
  return {
    cuotas: f.length, gcCent, sumiedCent, difCent: f.reduce((t, r) => t + r.difCent, 0), distintas: distintas.length, distintasCent: distintas.reduce((s, r) => s + Math.abs(r.difCent), 0), porEstado,
    cobros: f.reduce((t, r) => t + (r.gcCent === null ? 0 : r.cobrosGc ?? 1), 0), primera: fechas[0] ?? null, ultima: fechas[fechas.length - 1] ?? null,
    sinFicha: porEstado.sin_ficha, sinFichaCent: f.filter((r) => r.estado === 'sin_ficha').reduce((s, r) => s + (r.gcCent ?? 0), 0),
    sueltos: porEstado.suelto + porEstado.extra, sueltosCent: f.filter((r) => fueraDeCuota(r.estado)).reduce((s, r) => s + (r.gcCent ?? 0), 0),
  }
}

/** PREV3 · El mes con más cobros pendientes de las suscripciones activas de GoCardless: donde abre la pantalla si no se dice el mes
 *  (el de hoy enseñaba casi nada en cuanto se pasaban los cargos del mes). Null si no hay ninguno. */
export function mesDelProximoCobro(susc: readonly SuscripcionGc[], hoy: string): string | null {
  const n = new Map<string, number>()
  for (const s of susc) if (s.estado === 'active' && s.fecha && s.fecha >= hoy.slice(0, 10)) n.set(s.fecha.slice(0, 7), (n.get(s.fecha.slice(0, 7)) ?? 0) + 1)
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null
}

/** PREV3 · Lo que GoCardless intentó cobrar un mes (cuotas y sueltos; sin los cancelados antes de pasarse): la vara para comparar. */
export interface MesAnteriorGc { cargos: number; cent: number; deCuotas: number; deCuotasCent: number }
export function resumirMesGc(cobros: readonly { importe: number; estado: string; deSuscripcion: boolean }[]): MesAnteriorGc {
  const v = cobros.filter((c) => c.estado !== 'cancelled' && c.estado !== 'customer_approval_denied')
  const c = v.filter((x) => x.deSuscripcion)
  return { cargos: v.length, cent: v.reduce((t, x) => t + centimos(x.importe), 0), deCuotas: c.length, deCuotasCent: c.reduce((t, x) => t + centimos(x.importe), 0) }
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
