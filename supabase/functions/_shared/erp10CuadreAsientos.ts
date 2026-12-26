// supabase/functions/_shared/erp10CuadreAsientos.ts
//
// CN5b (22/12) · EL CUADRE DE CADA NOCHE DE UNA SOCIEDAD (QBO) CON ERP10, ASIENTO A ASIENTO: los cobros y los pagos (los que tocan banco o caja,
// 57), los demás asientos y, sumándolos, el saldo de cada cuenta. Julio, 22/12: «CEGID y SUMIED tienen que tener los mismos datos
// constantemente». Las facturas, en erp10CuadreSociedad.ts.
//
// PURO: sin red ni base. Las cifras suman a la vista (regla 9), en los cobros y en los demás asientos:
//   de Sumied = iguales + iguales de una factura + distintos + solo en Sumied + en camino + esperan + ya dichos en su factura
//   de ERP10  = iguales + iguales de una factura + distintos + solo en ERP10 + ya dichos en su factura
// Un documento que no cuadra es UNA diferencia: si ya se ha dicho de la factura, no se dice otra vez de su asiento. El saldo de una cuenta no
// se cuenta como otra diferencia: es la consecuencia de las de arriba, y cada uno dice de qué asientos viene.
//
// LA PAREJA, en dos vueltas: (1) la clave de ERP10 (ejercicio, serie y documento: la que trajo el asiento o la que ERP10 le dio al entrar);
// (2) el mismo día y los mismos importes en las mismas cuentas (metido a mano, o renumerado al importar). Nunca por el concepto.
//
// LO QUE ESPERA no es una diferencia y se cuenta aparte, con su porqué: un asiento que una regla de la salida todavía no deja pasar, y un cobro
// que Sumied conoce y que todavía no tiene asiento.
//
// Lo prueba tests/conta/cuadre/erp10CuadreAsientos.test.ts (datos inventados).

import { trimestreDeFecha } from './erp10Cuadre.ts'
import { acabaDeSalir, claveErp10, dia, euros, fraseSociedad, type CuadreSociedad, type DiferenciaSociedad, type TrozoErp10 } from './erp10CuadreSociedad.ts'
import type { ApunteT } from './erp10Traer.ts'

/** Lo que un asiento deja en una cuenta: [cuenta, céntimos], el debe en positivo. */
export type LineaNeta = [string, number]
/** Un asiento de ERP10, corto (se guardan miles): su clave «ejercicio|serie|documento», su fecha, su concepto y sus cuentas. */
export interface AsientoErp10 { k: string; f: string; c: string; l: LineaNeta[] }
export interface AsientoSumied {
  id: string
  /** Su número en Sumied («1/345»). */
  numero: string
  /** Sus documentos en ERP10. Vacío si todavía no tiene; dos, si salió en dos (un día del TPV y su cobro). */
  claves: string[]
  fecha: string; concepto: string
  origen: 'sumied' | 'erp10'
  /** El asiento que deshace, si es un contraasiento. */
  deshace: string | null
  /** Su factura en Sumied (emitida o recibida). */
  facturaId: string | null
  /** CN6 · Las ventas de un día del TPV, o su cobro: aquí van a clientes de contado, y en ERP10 a la cuenta de cada cliente con NIF. */
  delTpv?: boolean
  emitidaEn: string | null; entroEn: string | null
  lineas: LineaNeta[]
}
export interface TrozoConAsientos extends TrozoErp10 { asientos: AsientoErp10[] }
/** Un cobro que Sumied conoce (banco, tarjeta o GoCardless) y no tiene asiento. `falta`: ya tendría que tenerlo. */
export interface CobroSinAsiento { clave: string; que: string; fecha: string; importe: number; motivo: string; falta: boolean }

export interface SaldoDistinto { ejercicio: number; cuenta: string; sumied: number; erp10: number; por: string }
export interface Espera { ejercicio: number; fecha: string; que: string; importe: number; motivo: string }

const netas = (ls: Iterable<LineaNeta>): LineaNeta[] => {
  const m = new Map<string, number>()
  for (const [c, v] of ls) m.set(c, (m.get(c) ?? 0) + v)
  return [...m].filter(([, v]) => v !== 0).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
}

/** Un asiento de ERP10 → su forma corta. */
export function deApunteT(a: ApunteT): AsientoErp10 {
  const t = String(a.fecha)
  return {
    k: `${t.slice(0, 4)}|${a.serie}|${a.documento}`, f: `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`,
    c: (a.concepto || a.lineas.find((l) => l.concepto)?.concepto || '').slice(0, 80), l: netas(a.lineas.map((l): LineaNeta => [l.cuenta, l.debe - l.haber])),
  }
}

type Lado = Pick<AsientoErp10, 'k' | 'f' | 'c' | 'l'>
const firma = (f: string, l: readonly LineaNeta[]) => `${f}#${l.map(([c, v]) => `${c}:${v}`).join(',')}`
const deDinero = (l: readonly LineaNeta[]) => l.some(([c]) => c.startsWith('57'))
/** Lo que mueve: en un cobro o un pago, lo que entra o sale del banco (en un traspaso, lo traspasado); si no, lo que suma su debe. */
function importeDe(l: readonly LineaNeta[]): number {
  const banco = l.filter(([c]) => c.startsWith('57')).reduce((a, [, v]) => a + v, 0)
  return banco || l.reduce((a, [, v]) => a + Math.max(v, 0), 0)
}
const corta = (k: string) => k.split('|').slice(1).join('/')

export interface Emparejado {
  parejas: { s: AsientoSumied; r: Lado; docs: string[] }[]
  soloSumied: AsientoSumied[]; soloErp10: AsientoErp10[]
  trozos: readonly TrozoConAsientos[]
  renumerados: number; deshechos: number
}

export function emparejarAsientos(deSumied: readonly AsientoSumied[], trozos: readonly TrozoConAsientos[]): Emparejado {
  const erp10 = trozos.flatMap((t) => t.asientos)
  const porClave = new Map<string, AsientoErp10[]>()
  for (const r of erp10) { const xs = porClave.get(r.k); if (xs) xs.push(r); else porClave.set(r.k, [r]) }
  const usados = new Set<AsientoErp10>()
  const parejas: Emparejado['parejas'] = []
  let sueltos: AsientoSumied[] = []
  // 1 · Por su clave. El que salió en dos documentos se compara con los dos juntos.
  for (const s0 of deSumied) {
    const s = { ...s0, lineas: netas(s0.lineas) }
    const rs: AsientoErp10[] = []
    for (const k of s.claves) {
      const libres = (porClave.get(k) ?? []).filter((x) => !usados.has(x))
      const r = libres.find((x) => x.f === s.fecha) ?? libres[0]
      if (r) { rs.push(r); usados.add(r) }
    }
    if (!rs.length) { sueltos.push(s); continue }
    parejas.push({ s, docs: rs.map((r) => r.k), r: rs.length === 1 ? rs[0] : { ...rs[0], l: netas(rs.flatMap((r) => r.l)) } })
  }
  // 2 · Por el día y las cuentas.
  const porFirma = new Map<string, AsientoErp10[]>()
  for (const r of erp10) {
    if (usados.has(r) || !r.l.length) continue
    const k = firma(r.f, r.l), xs = porFirma.get(k)
    if (xs) xs.push(r); else porFirma.set(k, [r])
  }
  let renumerados = 0
  sueltos = sueltos.filter((s) => {
    const r = s.lineas.length ? porFirma.get(firma(s.fecha, s.lineas))?.find((x) => !usados.has(x)) : undefined
    if (!r) return true
    usados.add(r); parejas.push({ s, r, docs: [r.k] })
    if (s.claves.length) renumerados++
    return false
  })
  // Uno que se anuló en Sumied sin haber salido, y su contraasiento: entre los dos no dejan nada, y ERP10 no tiene ninguno.
  const ids = new Map(sueltos.map((s) => [s.id, s]))
  const fuera = new Set<string>()
  for (const s of sueltos) if (s.deshace && ids.has(s.deshace)) { fuera.add(s.id); fuera.add(s.deshace) }
  return {
    parejas, soloSumied: sueltos.filter((s) => !fuera.has(s.id)), soloErp10: erp10.filter((r) => !usados.has(r)), trozos, renumerados, deshechos: fuera.size,
  }
}

/** En qué no son iguales: la fecha, y cada cuenta con lo que deja a cada lado. Vacío: iguales al céntimo. */
export function enQueDifierenAsientos(s: Pick<AsientoSumied, 'fecha' | 'lineas'>, r: Pick<Lado, 'f' | 'l'>): { que: string; sumied: string; erp10: string; cuenta?: string; dif?: number }[] {
  const out: { que: string; sumied: string; erp10: string; cuenta?: string; dif?: number }[] = []
  if (s.fecha !== r.f) out.push({ que: 'fecha', sumied: dia(s.fecha), erp10: dia(r.f) })
  const a = new Map(s.lineas), b = new Map(r.l)
  for (const c of [...new Set([...a.keys(), ...b.keys()])].sort()) {
    const x = a.get(c) ?? 0, y = b.get(c) ?? 0
    if (x !== y) out.push({ que: c || 'sin cuenta', sumied: euros(x), erp10: euros(y), cuenta: c, dif: x - y })
  }
  return out
}

/** CN6 · Las cuentas de clientes (430), juntas: en las ventas del TPV y su cobro, cada lado las reparte a su manera. */
const clientesJuntos = (l: readonly LineaNeta[]) => netas(l.map(([c, v]): LineaNeta => [c.startsWith('430') ? '430' : c, v]))

const TOPE = 8
const enTexto = (xs: { que: string; v: string }[]) => xs.slice(0, TOPE).map((x) => `${x.que}: ${x.v}`).join(' · ') + (xs.length > TOPE ? ` · y ${xs.length - TOPE} más` : '')

export interface CuadreAsientos { diferencias: DiferenciaSociedad[]; recuentos: Record<string, number>; saldos: SaldoDistinto[]; esperan: Espera[] }

/**
 * El cuadre de los asientos ya emparejados. `dichas`: los documentos de los que ya se ha dicho algo en sus facturas. `frenados`: los asientos
 * que una regla de la salida todavía no deja pasar, con su porqué. `cobros`: los que Sumied conoce y no tienen asiento.
 */
export function cuadrarAsientos(e: Emparejado, dichas: readonly CuadreSociedad['dichas'][], frenados: ReadonlyMap<string, string> = new Map(), cobros: readonly CobroSinAsiento[] = []): CuadreAsientos {
  const difs: DiferenciaSociedad[] = []
  const esperan: Espera[] = []
  const repetidas = new Map<string, number>()
  const n: Record<string, number> = {}
  for (const l of ['cobro', 'asiento']) for (const k of ['sumied', 'erp10', 'iguales', 'iguales_factura', 'distintas', 'solo_sumied', 'solo_erp10', 'en_camino', 'esperan', 'dichos_sumied', 'dichos_erp10', 'diferencias']) n[`${l}.${k}`] = 0
  // El asiento de una factura que también es igual no se suma a «asientos más»: ya está en las facturas.
  const conFactura = new Set(e.trozos.flatMap((t) => [...t.emitidas, ...(t.recibidas ?? []), ...t.sinSaber]).map(claveErp10))
  const mas = (k: string) => { n[k] = (n[k] ?? 0) + 1 }
  const yaDicho = (claves: readonly string[], factura: string | null, asiento?: string) => dichas.some((d) => claves.some((k) => d.claves.has(k)) || (factura !== null && d.facturas.has(factura)) || (asiento !== undefined && d.asientos.has(asiento)))
  const saldos = new Map<string, { sumied: number; erp10: number; por: { de: string; v: number }[] }>()
  const saldo = (fecha: string, cuenta: string) => {
    const k = `${fecha.slice(0, 4)}|${cuenta}`
    let x = saldos.get(k)
    if (!x) { x = { sumied: 0, erp10: 0, por: [] }; saldos.set(k, x) }
    return x
  }
  const poner = (libro: 'cobro' | 'asiento', campo: string, id: string, fecha: string, p: Partial<DiferenciaSociedad>) => {
    const base = `${libro}|sociedad|${fecha.slice(0, 4)}|${id}|${campo}`
    const v = (repetidas.get(base) ?? 0) + 1
    repetidas.set(base, v)
    mas(`${libro}.${campo === 'distinta' ? 'distintas' : campo}`); mas(`${libro}.diferencias`)
    difs.push({
      clave: v === 1 ? base : `${base}|${v}`, nivel: 1, libro, ejercicio: Number(fecha.slice(0, 4)), actividad: null, numero: null, campo, valor_sumied: null, valor_erp10: null,
      diferencia: null, trimestre: trimestreDeFecha(fecha), origen: null, doc_id: null, factura: null, ...p,
    })
  }
  const documento = (k: string) => { const d = Number(k.split('|')[2]); return Number.isInteger(d) && d > 0 ? d : null }

  for (const { s, r, docs } of e.parejas) {
    const libro = deDinero(s.lineas) || deDinero(r.l) ? 'cobro' : 'asiento'
    mas(`${libro}.sumied`); mas(`${libro}.erp10`)
    for (const [c, v] of s.lineas) saldo(s.fecha, c).sumied += v
    for (const [c, v] of r.l) saldo(r.f, c).erp10 += v
    let d = enQueDifierenAsientos(s, r)
    if (d.length && s.delTpv && !enQueDifierenAsientos({ ...s, lineas: clientesJuntos(s.lineas) }, { ...r, l: clientesJuntos(r.l) }).length) {
      for (const x of d) if (x.dif) saldo(s.fecha, x.cuenta!).por.push({ de: docs.map(corta).join(' y '), v: x.dif })
      d = []
    }
    if (!d.length) { mas(`${libro}.${libro === 'asiento' && (s.facturaId !== null || docs.some((k) => conFactura.has(k))) ? 'iguales_factura' : 'iguales'}`); continue }
    const de = docs.map(corta).join(' y ')
    if (s.fecha.slice(0, 4) === r.f.slice(0, 4)) for (const x of d) { if (x.dif) saldo(s.fecha, x.cuenta!).por.push({ de, v: x.dif }) }
    else { for (const [c, v] of s.lineas) saldo(s.fecha, c).por.push({ de, v }); for (const [c, v] of r.l) saldo(r.f, c).por.push({ de, v: -v }) }
    if (yaDicho([...s.claves, ...docs], s.facturaId, s.id)) { mas(`${libro}.dichos_sumied`); mas(`${libro}.dichos_erp10`); continue }
    poner(libro, 'distinta', docs[0], s.fecha, {
      numero: documento(docs[0]), origen: s.origen, doc_id: s.facturaId, factura: de, detalle: s.concepto || r.c, diferencia: importeDe(s.lineas) - importeDe(r.l),
      valor_sumied: enTexto(d.map((x) => ({ que: x.que, v: x.sumied }))), valor_erp10: enTexto(d.map((x) => ({ que: x.que, v: x.erp10 }))),
    })
  }
  for (const s of e.soloSumied) {
    const libro = deDinero(s.lineas) ? 'cobro' : 'asiento'
    mas(`${libro}.sumied`)
    const importe = importeDe(s.lineas)
    const dicho = yaDicho(s.claves, s.facturaId, s.id)
    // El de una factura en camino ya está contado con ella.
    if (acabaDeSalir(s, e.trozos)) { mas(s.facturaId !== null ? `${libro}.dichos_sumied` : `${libro}.en_camino`); continue }
    const porque = dicho ? undefined : frenados.get(s.id)
    if (porque) {
      mas(`${libro}.esperan`)
      esperan.push({ ejercicio: Number(s.fecha.slice(0, 4)), fecha: s.fecha, que: `${s.concepto || 'Asiento'} (asiento ${s.numero})`, importe, motivo: porque })
      continue
    }
    const de = s.claves.length ? corta(s.claves[0]) : `asiento ${s.numero}`
    for (const [c, v] of s.lineas) { const x = saldo(s.fecha, c); x.sumied += v; x.por.push({ de, v }) }
    if (dicho) { mas(`${libro}.dichos_sumied`); continue }
    poner(libro, 'solo_sumied', s.claves[0] ?? s.id, s.fecha, {
      numero: s.claves.length ? documento(s.claves[0]) : null, origen: s.origen, doc_id: s.facturaId, factura: de, detalle: s.concepto, valor_sumied: String(importe), diferencia: importe,
    })
  }
  for (const r of e.soloErp10) {
    // SOC4 · Un asiento de ERP10 a cero (una liquidación de I.V.A. sin movimiento) no mueve ninguna cuenta: que Sumied no lo tenga no es una diferencia.
    if (!r.l.length) continue
    const libro = deDinero(r.l) ? 'cobro' : 'asiento'
    mas(`${libro}.erp10`)
    const importe = importeDe(r.l)
    for (const [c, v] of r.l) { const x = saldo(r.f, c); x.erp10 += v; x.por.push({ de: corta(r.k), v: -v }) }
    if (yaDicho([r.k], null)) { mas(`${libro}.dichos_erp10`); continue }
    poner(libro, 'solo_erp10', r.k, r.f, { numero: documento(r.k), factura: corta(r.k), detalle: r.c, valor_erp10: String(importe), diferencia: -importe })
  }
  n['cobro.sin_asiento'] = 0
  let cobrosEsperan = 0
  for (const c of cobros) {
    if (c.falta) poner('cobro', 'sin_asiento', c.clave, c.fecha, { origen: 'sumied', factura: `${c.que} del ${dia(c.fecha)}`, detalle: c.motivo, valor_sumied: String(c.importe), diferencia: c.importe })
    else { cobrosEsperan++; esperan.push({ ejercicio: Number(c.fecha.slice(0, 4)), fecha: c.fecha, que: c.que, importe: c.importe, motivo: c.motivo }) }
  }
  n['cobro.esperan_sin_asiento'] = cobrosEsperan

  const distintos: SaldoDistinto[] = []
  let igualesSaldo = 0
  for (const [k, x] of [...saldos].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (x.sumied === x.erp10) { igualesSaldo++; continue }
    const [ej, cuenta] = k.split('|')
    distintos.push({ ejercicio: Number(ej), cuenta, sumied: x.sumied, erp10: x.erp10, por: enTexto(x.por.map((p) => ({ que: p.de, v: euros(p.v) }))) })
  }
  return {
    diferencias: difs.sort((a, b) => a.clave.localeCompare(b.clave)), saldos: distintos,
    esperan: esperan.sort((a, b) => a.motivo.localeCompare(b.motivo) || a.fecha.localeCompare(b.fecha)),
    recuentos: { ...n, 'asiento.renumerados': e.renumerados, 'asiento.deshechos': e.deshechos, 'saldo.iguales': igualesSaldo, 'saldo.distintos': distintos.length, diferencias: difs.length },
  }
}

const m = (x: number) => String(x).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
const unir = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`)
const fechaDe = (n: number) => `${String(n).slice(6, 8)}/${String(n).slice(4, 6)}/${String(n).slice(0, 4)}`
const QUE = [['emitida', 'factura emitida', 'facturas emitidas'], ['recibida', 'recibida', 'recibidas'], ['cobro', 'cobro o pago', 'cobros y pagos'], ['asiento', 'asiento más', 'asientos más']] as const

/**
 * La frase de una pasada (reglas 8 y 9): UNA cifra, las diferencias, y su desglose, que la suma. Los saldos, aparte: vienen de esas diferencias.
 * Las pasadas de antes de CN5b solo miraban las emitidas: su frase es la de siempre.
 */
export function fraseDelCuadre(r: Record<string, number>, ejercicios: readonly number[] = []): string {
  if (r['cobro.iguales'] === undefined) return fraseSociedad(r, ejercicios)
  const x = (k: string) => r[k] ?? 0
  const anios = ejercicios.length ? ` de ${[...ejercicios].sort((a, b) => a - b).join(' y ')}` : ''
  const lista = (k: string) => unir(QUE.filter(([l]) => x(`${l}.${k}`) > 0).map(([l, uno, varios]) => `${m(x(`${l}.${k}`))} ${x(`${l}.${k}`) === 1 ? uno : varios}`))
  const camino = QUE.reduce((a, [l]) => a + x(`${l}.en_camino`), 0)
  const espera = x('cobro.esperan') + x('cobro.esperan_sin_asiento') + x('asiento.esperan')
  const cola = (espera ? ` ${m(espera)} ${espera === 1 ? 'espera' : 'esperan'} a pasar a ERP10, y se sabe por qué.` : '') + (camino ? ` ${m(camino)} en camino, recién ${camino === 1 ? 'hecho' : 'hechos'}.` : '')
    + (x('emitida.cegid_sin_leer') ? ' La facturación de Cegid no ha contestado: lo que falta en los dos lados se ha mirado en su última copia.' : '')
    + (x('factura.antes') ? ` ${m(x('factura.antes'))} ${x('factura.antes') === 1 ? 'factura' : 'facturas'} de antes del ${fechaDe(x('factura.desde'))} se ${x('factura.antes') === 1 ? 'ha' : 'han'} comparado por su asiento: sus libros de IVA no están en Sumied.` : '')
  const total = x('diferencias')
  if (!total) return `Cuadra: ${lista('iguales') || 'nada que comparar'}${anios}, iguales al céntimo en Sumied y en ERP10${x('saldo.iguales') ? `, y el saldo de ${m(x('saldo.iguales'))} cuentas` : ''}.${cola}`
  const s = x('saldo.distintos')
  return `No cuadra: ${m(total)} ${total === 1 ? 'diferencia' : 'diferencias'}${anios} (${lista('diferencias')}).${s ? ` Por eso no ${s === 1 ? 'es igual el saldo de 1 cuenta' : `son iguales los saldos de ${m(s)} cuentas`}.` : ''}${cola}`
}
