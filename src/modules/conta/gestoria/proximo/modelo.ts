// src/modules/conta/gestoria/proximo/modelo.ts
//
// PCO1 · «Próximo cobro»: qué se va a cobrar en el mes, a quién y por qué cambia frente al anterior. Puro: sin pintar y sin base (lo prueba
// tests/unit/modules/conta/gestoria/proximoCobro.test.ts). SOLO LEE: no prepara, no aprueba y no envía nada.
// La cifra es lo que se le va a cargar a cada cliente, y sale de tres sitios sin contar nada dos veces:
//   1. los cargos que GoCardless ya tiene en el mes (de una suscripción, sueltos o de una nota de Sumied), pasados o por pasar;
//   2. las suscripciones activas que cobrarán en el mes y aún no tienen su cargo (cobroEnElMes);
//   3. las notas de Sumied sin cargo y, si la empresa cobra desde Sumied y aún no ha preparado el mes, su cálculo (cuotasDelMes).
// Una empresa que no cobra desde Sumied solo suma lo de GoCardless: es lo único que se le va a cargar a nadie.
import { cobroEnElMes, type ClienteGc, type FilaCuota, type SuscripcionGc } from '../cuotas/cuotasDelMes'
import { diaEnPalabras, mesAnterior, nombreDelMes } from '../../../../../supabase/functions/_shared/cobro/recibo'
import { euros } from '../../../../../supabase/functions/_shared/tarifa/precio'

export interface CargoGc { gcId: string; gcClienteId: string | null; suscripcionId: string | null; fecha: string; cent: number; concepto: string; estado: string }
export interface Nota {
  partyId: string; cliente: string; mes: string; gcCobroId: string | null; cobrarCent: number | null
  /** De lo que se cobra, los trabajos extra (sus líneas llevan extraId), con su concepto. */
  extras: { concepto: string; cent: number }[]
  estado: string; decision: string; parado: string[]
}
export interface CambioDeCuota { partyId: string; suscripcionId: string | null; cuando: string; quien: string | null }
export interface FichaCorta { partyId: string; nombre: string; nif: string | null; gcClienteId: string | null }
export interface Entrada {
  mes: string
  /** El interruptor de la empresa: Sumied crea los cargos con sus notas. */
  cobraSumied: boolean
  /** Ya se han preparado las notas del mes: quien no tiene nota no se cobra. */
  mesPreparado: boolean
  cargos: readonly CargoGc[]; susc: readonly SuscripcionGc[]; gcClientes: readonly ClienteGc[]; fichas: readonly FichaCorta[]
  notas: readonly Nota[]
  /** Las cuotas del mes según la tarifa de cada cliente (cuotasDelMes). */
  cuotas: readonly FilaCuota[]
  fuera: readonly { partyId: string; motivo: string }[]
  cambios: readonly CambioDeCuota[]
}

export type Aviso = 'sin_ficha' | 'dos_veces' | 'parado' | 'fuera_pero_cobra' | 'distinto'
export interface FilaCobro {
  clave: string; partyId: string | null; cliente: string; nif: string | null
  cuotaCent: number; puntualCent: number; ahoraCent: number; antesCent: number; difCent: number
  /** Quién crea el cargo. */
  por: 'GoCardless' | 'Sumied' | null
  dia: string | null
  motivo: string
  avisos: { tipo: Aviso; texto: string }[]
}
export interface NoSeCobra { partyId: string; cliente: string; cent: number; texto: string }
export type ClavePuente = 'antes' | 'altas' | 'cuotas' | 'puntuales' | 'ahora'
export interface ProximoCobro {
  mes: string; mesAntes: string
  filas: FilaCobro[]
  totalCent: number; antesCent: number; recibos: number; recibosAntes: number
  gocardlessCent: number; sumiedCent: number
  primerDia: string | null; ultimoDia: string | null
  puente: { clave: ClavePuente; cent: number; n: number }[]
  porResolver: FilaCobro[]
  noSeCobran: NoSeCobra[]
}

const MUERTO = new Set(['cancelled', 'customer_approval_denied'])
const NO_SALE = new Set(['cancelado', 'devuelto', 'retrocedido'])
const cent = (n: number) => Math.round(n * 100)
const suma = <T,>(xs: readonly T[], f: (x: T) => number) => xs.reduce((t, x) => t + f(x), 0)

/** Una pieza de lo que paga un cliente en un mes. */
interface Pieza { id: string; concepto: string; cent: number; puntual: boolean; fecha: string | null; por: 'GoCardless' | 'Sumied'; suscripcionId: string | null }

function piezasDeGocardless(mes: string, e: Entrada, claveDe: (gc: string | null) => string): Map<string, Pieza[]> {
  const nombreSusc = new Map(e.susc.map((s) => [s.gcId, s.nombre]))
  const notaDe = new Map(e.notas.filter((n) => n.gcCobroId).map((n) => [n.gcCobroId!, n]))
  const porCliente = new Map<string, Pieza[]>()
  const poner = (clave: string, p: Pieza) => { const l = porCliente.get(clave); if (l) l.push(p); else porCliente.set(clave, [p]) }
  const yaPasada = new Set<string>()
  for (const c of e.cargos) {
    if (c.fecha.slice(0, 7) !== mes) continue
    // Cancelado también cuenta como «ya pasada»: la suscripción no vuelve a cobrar ese mes.
    if (c.suscripcionId) yaPasada.add(c.suscripcionId)
    if (MUERTO.has(c.estado)) continue
    const nota = notaDe.get(c.gcId)
    const clave = nota ? nota.partyId : claveDe(c.gcClienteId)
    const base = { fecha: c.fecha, por: nota ? 'Sumied' as const : 'GoCardless' as const, suscripcionId: c.suscripcionId }
    if (nota) {
      const extras = suma(nota.extras, (x) => x.cent)
      if (c.cent - extras !== 0) poner(clave, { ...base, id: 'nota', concepto: 'Cuota', cent: c.cent - extras, puntual: false })
      nota.extras.forEach((x, i) => poner(clave, { ...base, id: `extra:${c.gcId}:${i}`, concepto: x.concepto, cent: x.cent, puntual: true }))
    } else {
      poner(clave, { ...base, id: c.suscripcionId ? `s:${c.suscripcionId}` : `c:${c.gcId}`, concepto: (c.suscripcionId && nombreSusc.get(c.suscripcionId)) || c.concepto || (c.suscripcionId ? 'Cuota' : 'Cargo suelto'), cent: c.cent, puntual: !c.suscripcionId })
    }
  }
  for (const s of e.susc) {
    const x = yaPasada.has(s.gcId) ? null : cobroEnElMes(s, mes)
    if (x) poner(claveDe(s.gcClienteId), { id: `s:${s.gcId}`, concepto: s.nombre || 'Cuota', cent: cent(x.importe), puntual: false, fecha: x.fecha, por: 'GoCardless', suscripcionId: s.gcId })
  }
  return porCliente
}

const fechaCorta = (iso: string) => new Date(iso).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long' })

/** Por qué paga distinto, comparando pieza a pieza lo de antes y lo de ahora. */
function porque(antes: readonly Pieza[], ahora: readonly Pieza[], mesAntes: string, cambios: readonly CambioDeCuota[], fuera: string | null): string {
  const en = nombreDelMes(mesAntes)
  const En = `En ${en}`
  if (!ahora.length) return fuera ? `Este mes no se le cobra: ${fuera}.` : 'Este mes no se le cobra.'
  if (!antes.length) return `${En} no se le cobró. ${ahora.map((p) => p.concepto).join(', ')}.`
  const t: string[] = []
  const cuotaA = antes.filter((p) => !p.puntual); const cuotaB = ahora.filter((p) => !p.puntual)
  const mismaFuente = cuotaA.every((p) => p.id !== 'nota') && cuotaB.every((p) => p.id !== 'nota')
  if (mismaFuente) {
    const de = new Map(cuotaA.map((p) => [p.id, p])); const a = new Map(cuotaB.map((p) => [p.id, p]))
    for (const p of a.values()) {
      const v = de.get(p.id)
      if (!v) { t.push(`Se añade «${p.concepto}», ${euros(p.cent)}.`); continue }
      if (v.cent === p.cent) continue
      const quien = cambios.find((c) => c.suscripcionId && c.suscripcionId === p.suscripcionId)
      t.push(`«${p.concepto}» pasa de ${euros(v.cent)} a ${euros(p.cent)}.${quien ? ` Lo cambió ${quien.quien ?? 'alguien del despacho'} el ${fechaCorta(quien.cuando)}.` : ''}`)
    }
    for (const p of de.values()) if (!a.has(p.id)) t.push(`Este mes no lleva «${p.concepto}», ${euros(p.cent)}.`)
  } else {
    const x = suma(cuotaA, (p) => p.cent); const y = suma(cuotaB, (p) => p.cent)
    if (x !== y) {
      const quien = cambios[0]
      t.push(`La cuota pasa de ${euros(x)} a ${euros(y)}.${quien ? ` Último cambio: ${quien.quien ?? 'alguien del despacho'}, el ${fechaCorta(quien.cuando)}.` : ''}`)
    }
  }
  for (const p of ahora) if (p.puntual) t.push(`${p.concepto}, ${euros(p.cent)}.`)
  for (const p of antes) if (p.puntual) t.push(`${En} pagó además ${p.concepto}, ${euros(p.cent)}.`)
  return t.join(' ') || 'Sin cambios.'
}

/**
 * El mes con el que se abre. Primero, el que Sumied ya ha mandado a cobrar; si no, el de las suscripciones de GoCardless; con todas pausadas
 * porque cobra Sumied, el último con notas preparadas; y si no hay nada, el de hoy.
 */
export function mesConElQueSeAbre(hoy: string, deSuscripciones: string | null, notas: readonly { mes: string; mandada: boolean }[]): string {
  const vivas = notas.filter((n) => n.mes >= hoy.slice(0, 7))
  const ultimo = (x: typeof vivas) => x.map((n) => n.mes).sort().at(-1)
  return ultimo(vivas.filter((n) => n.mandada)) ?? deSuscripciones ?? ultimo([...vivas]) ?? hoy.slice(0, 7)
}

export function proximoCobro(e: Entrada): ProximoCobro {
  const mesAntes = mesAnterior(e.mes)
  const fichaDelGc = new Map<string, string>()
  for (const f of e.fichas) if (f.gcClienteId) fichaDelGc.set(f.gcClienteId, f.partyId)
  for (const c of e.gcClientes) if (c.partyId && !fichaDelGc.has(c.gcId)) fichaDelGc.set(c.gcId, c.partyId)
  const claveDe = (gc: string | null) => (gc && fichaDelGc.get(gc)) || `gc:${gc ?? 'sin cliente'}`

  const ahora = piezasDeGocardless(e.mes, e, claveDe)
  const antes = piezasDeGocardless(mesAntes, e, claveDe)
  const fueraDe = new Map(e.fuera.map((x) => [x.partyId, x.motivo]))
  const segunTarifa = new Map<string, number>()
  for (const c of e.cuotas) if (c.clienteId && c.estado !== 'suelto' && c.sumiedCent !== null) segunTarifa.set(c.clienteId, (segunTarifa.get(c.clienteId) ?? 0) + c.sumiedCent)
  const avisos = new Map<string, FilaCobro['avisos']>()
  const avisar = (clave: string, tipo: Aviso, texto: string) => avisos.set(clave, [...(avisos.get(clave) ?? []), { tipo, texto }])

  // Las notas del mes. La que ya tiene su cargo leído de GoCardless está contada arriba.
  const conCargo = new Set(e.cargos.map((c) => c.gcId))
  const conNota = new Set<string>()
  for (const n of e.notas) {
    if (n.mes !== e.mes) continue
    conNota.add(n.partyId)
    if (n.decision === 'este_mes_no') { if (!fueraDe.has(n.partyId)) fueraDe.set(n.partyId, 'se dejó fuera de este mes'); continue }
    if (NO_SALE.has(n.estado)) continue
    // Con el cobro de Sumied ya creado, la suscripción que sigue viva (o el cargo que dejó creado al pausarla) es OTRO cobro: se cuentan los dos.
    if (n.gcCobroId) {
      const otra = suma((ahora.get(n.partyId) ?? []).filter((p) => p.suscripcionId), (p) => p.cent)
      if (otra > 0) avisar(n.partyId, 'dos_veces', `Se le cobra dos veces: ${euros(otra)} de su suscripción de GoCardless y ${euros(n.cobrarCent ?? 0)} desde Sumied.`)
      if (conCargo.has(n.gcCobroId)) continue
    }
    // Sin el interruptor, una nota sin cargo es solo una prueba: Sumied no se la va a cargar a nadie.
    if (!e.cobraSumied && !n.gcCobroId) continue
    if (n.parado.length || n.cobrarCent === null) { avisar(n.partyId, 'parado', `Su cobro está parado: ${n.parado.join('; ') || 'no tiene importe'}.`); continue }
    const suyas = ahora.get(n.partyId) ?? []
    const gc = n.gcCobroId ? 0 : suma(suyas.filter((p) => p.suscripcionId), (p) => p.cent)
    if (gc > 0) { avisar(n.partyId, 'dos_veces', `GoCardless le cobra ${euros(gc)} de su suscripción y Sumied tiene preparado otro cobro de ${euros(n.cobrarCent)}. Si no se para uno, pagaría dos veces.`); continue }
    const extras = suma(n.extras, (x) => x.cent)
    const piezas: Pieza[] = n.extras.map((x, i) => ({ id: `extra:${i}`, concepto: x.concepto, cent: x.cent, puntual: true, fecha: null, por: 'Sumied', suscripcionId: null }))
    if (n.cobrarCent - extras !== 0) piezas.unshift({ id: 'nota', concepto: 'Cuota', cent: n.cobrarCent - extras, puntual: false, fecha: null, por: 'Sumied', suscripcionId: null })
    ahora.set(n.partyId, [...suyas, ...piezas])
  }
  // Cobra Sumied y el mes está sin preparar: lo que saldrá, según la tarifa de cada cliente.
  if (e.cobraSumied && !e.mesPreparado) {
    for (const [id, c] of segunTarifa) {
      if (c <= 0 || conNota.has(id) || fueraDe.has(id) || (ahora.get(id) ?? []).some((p) => !p.puntual)) continue
      ahora.set(id, [{ id: 'nota', concepto: 'Cuota', cent: c, puntual: false, fecha: null, por: 'Sumied', suscripcionId: null }, ...(ahora.get(id) ?? [])])
    }
  }

  const ficha = new Map(e.fichas.map((f) => [f.partyId, f]))
  const nombreGc = new Map(e.gcClientes.map((c) => [`gc:${c.gcId}`, c.nombre]))
  const nombreNota = new Map(e.notas.map((n) => [n.partyId, n.cliente]))
  const filas = [...new Set([...ahora.keys(), ...antes.keys(), ...avisos.keys()])].map((clave): FilaCobro => {
    const a = antes.get(clave) ?? []; const b = ahora.get(clave) ?? []
    const partyId = clave.startsWith('gc:') ? null : clave
    const cuotaCent = suma(b.filter((p) => !p.puntual), (p) => p.cent); const puntualCent = suma(b.filter((p) => p.puntual), (p) => p.cent)
    const ahoraCent = cuotaCent + puntualCent; const antesCent = suma(a, (p) => p.cent)
    if (!partyId && ahoraCent) avisar(clave, 'sin_ficha', `GoCardless le cobra ${euros(ahoraCent)} y no tiene ficha en Sumied: no se le puede facturar.`)
    const suscCent = suma(b.filter((p) => p.suscripcionId), (p) => p.cent)
    if (partyId && suscCent) {
      const fuera = fueraDe.get(partyId)
      if (fuera) avisar(clave, 'fuera_pero_cobra', `Se dejó fuera de este mes (${fuera}), pero GoCardless le sigue cobrando ${euros(suscCent)}.`)
      const tarifa = segunTarifa.get(partyId) ?? 0
      if (tarifa !== suscCent) avisar(clave, 'distinto', tarifa ? `GoCardless le cobra ${euros(suscCent)} y según su tarifa serían ${euros(tarifa)}.` : `GoCardless le cobra ${euros(suscCent)} y no tiene ninguna cuota en Sumied para este mes.`)
    }
    const dias = b.map((p) => p.fecha).filter((x): x is string => !!x).sort()
    return {
      clave, partyId, cliente: ficha.get(clave)?.nombre || nombreNota.get(clave) || nombreGc.get(clave) || 'Cliente sin nombre', nif: ficha.get(clave)?.nif ?? null,
      cuotaCent, puntualCent, ahoraCent, antesCent, difCent: ahoraCent - antesCent,
      por: b.length ? (b.some((p) => p.por === 'GoCardless') ? 'GoCardless' : 'Sumied') : null, dia: dias[0] ?? null,
      motivo: ahoraCent === antesCent && a.length && b.length ? 'Sin cambios.' : porque(a, b, mesAntes, partyId ? e.cambios.filter((c) => c.partyId === partyId) : [], (partyId && fueraDe.get(partyId)) || null),
      avisos: avisos.get(clave) ?? [],
    }
  }).sort((x, y) => Number(y.avisos.length > 0) - Number(x.avisos.length > 0) || Number(y.difCent !== 0) - Number(x.difCent !== 0) || x.cliente.localeCompare(y.cliente, 'es'))

  const puntualAntes = (clave: string) => suma((antes.get(clave) ?? []).filter((p) => p.puntual), (p) => p.cent)
  const esAltaOBaja = (f: FilaCobro) => (f.antesCent === 0) !== (f.ahoraCent === 0)
  const dePuntuales = (f: FilaCobro) => (esAltaOBaja(f) ? 0 : f.puntualCent - puntualAntes(f.clave))
  const deCuotas = (f: FilaCobro) => (esAltaOBaja(f) ? 0 : f.difCent - dePuntuales(f))
  const conAhora = filas.filter((f) => f.ahoraCent !== 0); const conAntes = filas.filter((f) => f.antesCent !== 0)
  const totalCent = suma(filas, (f) => f.ahoraCent); const antesCent = suma(filas, (f) => f.antesCent)
  const piezas = [...ahora.values()].flat()
  const dias = piezas.map((p) => p.fecha).filter((x): x is string => !!x).sort()
  const cobrados = new Set(conAhora.map((f) => f.partyId))
  const paran = new Set([...avisos.entries()].filter(([, a]) => a.some((x) => x.tipo === 'parado')).map(([k]) => k))
  return {
    mes: e.mes, mesAntes, filas, totalCent, antesCent, recibos: conAhora.length, recibosAntes: conAntes.length,
    gocardlessCent: suma(piezas.filter((p) => p.por === 'GoCardless'), (p) => p.cent), sumiedCent: suma(piezas.filter((p) => p.por === 'Sumied'), (p) => p.cent),
    primerDia: dias[0] ?? null, ultimoDia: dias[dias.length - 1] ?? null,
    puente: [
      { clave: 'antes', cent: antesCent, n: conAntes.length },
      { clave: 'altas', cent: suma(filas.filter(esAltaOBaja), (f) => f.difCent), n: filas.filter(esAltaOBaja).length },
      { clave: 'cuotas', cent: suma(filas, deCuotas), n: filas.filter((f) => deCuotas(f) !== 0).length },
      { clave: 'puntuales', cent: suma(filas, dePuntuales), n: filas.filter((f) => dePuntuales(f) !== 0).length },
      { clave: 'ahora', cent: totalCent, n: conAhora.length },
    ],
    porResolver: filas.filter((f) => f.avisos.length > 0),
    noSeCobran: [...segunTarifa.entries()].filter(([id, c]) => c > 0 && !cobrados.has(id) && !paran.has(id))
      .map(([id, c]) => ({ partyId: id, cliente: ficha.get(id)?.nombre ?? 'Cliente sin nombre', cent: c, texto: fueraDe.has(id) ? `Se dejó fuera: ${fueraDe.get(id)}.` : `Tiene una cuota de ${euros(c)} y no hay ningún cobro previsto.` }))
      .sort((x, y) => y.cent - x.cent || x.cliente.localeCompare(y.cliente, 'es')),
  }
}

export type Ver = 'todos' | 'cambian' | 'resolver' | 'altas'
const sinTildes = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** Lo que se ve: el filtro y lo buscado por nombre o NIF. */
export function filasVistas(p: ProximoCobro, ver: Ver, q: string): FilaCobro[] {
  const t = sinTildes(q.trim())
  return p.filas.filter((f) => (ver === 'todos' || (ver === 'cambian' ? f.difCent !== 0 : ver === 'altas' ? (f.antesCent === 0) !== (f.ahoraCent === 0) : f.avisos.length > 0)) && (!t || sinTildes(`${f.cliente} ${f.nif ?? ''}`).includes(t)))
}

/** «el 4 de enero» o «del 4 al 29 de enero». */
export function diasDelCobro(p: Pick<ProximoCobro, 'primerDia' | 'ultimoDia'>): string {
  if (!p.primerDia || !p.ultimoDia) return 'Sin día de cobro todavía'
  return p.primerDia === p.ultimoDia ? `El ${diaEnPalabras(p.primerDia)}` : `Del ${diaEnPalabras(p.primerDia)} al ${diaEnPalabras(p.ultimoDia)}`
}

export const CABECERA_EXCEL = (p: ProximoCobro) => ['Cliente', 'NIF', `${nombreDelMes(p.mesAntes)} (€)`, 'Cuota (€)', 'Puntuales (€)', `${nombreDelMes(p.mes)} (€)`, 'Diferencia (€)', 'Lo cobra', 'Día', 'Por qué cambia', 'Por resolver']
export function filasExcel(p: ProximoCobro): (string | number | null)[][] {
  return [...p.filas.map((f) => [f.cliente, f.nif, f.antesCent / 100, f.cuotaCent / 100, f.puntualCent / 100, f.ahoraCent / 100, f.difCent / 100, f.por, f.dia, f.motivo, f.avisos.map((a) => a.texto).join(' ') || null]),
    ['TOTAL', null, p.antesCent / 100, suma(p.filas, (f) => f.cuotaCent) / 100, suma(p.filas, (f) => f.puntualCent) / 100, p.totalCent / 100, (p.totalCent - p.antesCent) / 100, null, null, null, null]]
}
