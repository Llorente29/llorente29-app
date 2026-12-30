// supabase/functions/_shared/erp10CuadreSociedad.ts
//
// CN5a (22/12) · EL CUADRE DE CADA NOCHE DE LAS FACTURAS EMITIDAS DE UNA SOCIEDAD (QBO) CON ERP10: factura a factura y al céntimo
// (REGLA 1 de Julio: espejos, sin tolerancia y sin «aceptar»). Lo de los autónomos es erp10Cuadre.ts (los libros de estimación); una
// sociedad lleva plan general: sus emitidas son las de /api/facturas con cuenta de cliente (43/44) y, en Sumied, su libro de IVA
// repercutido (conta_erp10_cuadre_sociedad_emitidas).
//
// PURO: sin red ni base. UNA factura que no cuadra es UNA diferencia (no una por campo): así las cifras suman a la vista (regla 9):
//   facturas de Sumied = iguales + distintas + solo en Sumied + en camino
//   facturas de ERP10  = iguales + distintas + solo en ERP10 + con asiento y fuera del libro + sin saber
//
// LA PAREJA, en tres vueltas: (1) la misma clave de ERP10 (ejercicio, serie y documento) y el mismo n.º de factura; (2) el mismo n.º de
// factura, aunque el documento sea otro (al importar, ERP10 renumera sus asientos: se cuenta en «renumeradas», no es una diferencia de la
// factura); (3) la misma clave con otro n.º: es la misma, con el número distinto. Nunca por importe ni por nombre.
//
// CN5b (22/12) · LAS RECIBIDAS, con la misma regla (cuenta de proveedor, 40/41, contra conta_erp10_cuadre_sociedad_recibidas). El n.º de una
// recibida lo pone cada proveedor y se repite entre ellos: aquí el «mismo número» es el n.º con su NIF. Los asientos, los cobros y los saldos,
// en erp10CuadreAsientos.ts. Lo que falta en los dos lados (CN5c), en erp10CuadreSaltos.ts.
//
// Lo prueba tests/conta/cuadre/erp10CuadreSociedad.test.ts (datos inventados).

import { nifLimpio, trimestreDeFecha, type DiferenciaCuadre } from './erp10Cuadre.ts'
import type { FacturaT, ResumenT } from './erp10Traer.ts'

/** Un tipo de IVA: base y cuota en céntimos; el tipo, en %. */
export interface TramoSociedad { base: number; tipo: number; cuota: number }

/** Una factura emitida, igual a los dos lados. Importes en céntimos enteros; fechas AAAA-MM-DD. */
export interface EmitidaSociedad {
  /** El n.º de la factura («2026/1/3150»). */
  factura: string
  /** Su clave en ERP10. En Sumied, null si todavía no la conoce. */
  ejercicio: number | null; serie: string | null; documento: number | null
  /** La fecha del asiento y la de la factura. */
  fecha: string | null; fechaFactura: string | null
  nif: string
  tramos: TramoSociedad[]
  retencion: number
  total: number
  /** VEX1 · De ERP10, en una sin I.V.A.: cómo la marca (erp10Traer.ts). No se compara: se enseña si falta en el libro. */
  marcas?: string
  /** VEX3 · De una emitida con una parte sin I.V.A., qué operación es: decide su casilla del 303. Sin ella (la de ERP10 no se conoce, o un trozo leído antes), no se compara. */
  operacion?: OperacionSinIva | null
}
/** E1, corriente (sin casilla); S2, inversión del sujeto pasivo ([122]); E5, a otro país de la U.E. ([59]). Sumied puede llevar otra (E2, N2…) puesta a mano. */
export type OperacionSinIva = 'E1' | 'S2' | 'E5' | (string & {})
/** El TipoFactura de ERP10 en una sociedad (paraLaBase.ts, operacionDeErp10). */
const OPERACION_DE: Readonly<Record<number, OperacionSinIva>> = { 1: 'E1', 6: 'S2', 7: 'E5' }
const CASILLA: Readonly<Record<string, string>> = { E1: 'exenta, sin casilla', S2: 'inversión del sujeto pasivo, a la 122', E5: 'a otro país de la U.E., a la 59' }
/** VEX3 · La casilla se compara desde aquí: lo de antes está presentado y no se toca (Julio, 23/12). */
const CASILLA_DESDE = '2026-10-01'
export interface EmitidaSumied extends EmitidaSociedad {
  facturaId: string | null
  origen: 'sumied' | 'erp10'
  /** Una emitida de Sumied sin su asiento validado: no está en el libro y no puede estar en ERP10. */
  sinAsiento?: boolean
  /**
   * No es una factura del libro de emitidas: es un asiento traído de ERP10 con IVA repercutido que no está en el libro. Solo sirve para decir
   * de una factura de ERP10 que falta en el libro que su asiento sí está (medido el 22/12: 92 de QBO en 2026).
   */
  fueraDelLibro?: boolean
  /** CN5f · Traída de ERP10 sin NIF: el que va aquí es el de la ficha del proveedor. Si ERP10 tampoco lo tiene, las dos dicen lo mismo. */
  nifHeredado?: boolean
  /** Cuándo se emitió (o se contabilizó, una recibida) y cuándo entró en ERP10 (nacidas en Sumied). */
  emitidaEn: string | null; entroEn: string | null
  /** CN5b · Su asiento en Sumied, si se sabe (una recibida que todavía no sale por una regla se pregunta por él). */
  asientoId?: string | null
}
export type LibroSociedad = 'emitida' | 'recibida'
/** Un trozo de ERP10 ya leído: sus facturas y cuándo se empezó a leer. */
export interface TrozoErp10 { desde: string; hasta: string; leidoEn: string; emitidas: EmitidaSociedad[]; sinSaber: EmitidaSociedad[]; recibidas?: EmitidaSociedad[] }

/** Lo que se le da a una factura recién emitida para entrar en ERP10 antes de decir que falta. */
export const EN_CAMINO_MS = 2 * 3600 * 1000

/** Lo que se comparó de una diferencia: el n.º de la factura va aparte (la base lo guarda en su columna). */
export type DiferenciaSociedad = Omit<DiferenciaCuadre, 'libro'> & {
  libro: LibroSociedad | 'cobro' | 'asiento'
  factura: string | null
  /** CN5b · De un asiento, su concepto. CN5c · De una factura que falta en los dos lados, lo que se sabe de ella. */
  detalle?: string
}

const deNumero = (x: number | null | undefined): string | null => {
  const t = String(x ?? '')
  return /^\d{8}$/.test(t) ? `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}` : null
}
export const facturaComparable = (x: string) => x.replace(/\s+/g, '').toUpperCase()
/** CN5f · Sin adornos y sin el «ES» de delante: ERP10 lo guarda de las dos formas (ESB00000000 y B00000000) y es el mismo NIF. */
const nifComparable = (x: string) => nifLimpio(x).replace(/[^0-9A-Z]/g, '').replace(/^ES(?=[0-9A-Z]{9}$)/, '')
export const claveErp10 = (f: Pick<EmitidaSociedad, 'ejercicio' | 'serie' | 'documento'>): string | null =>
  f.ejercicio == null || f.serie == null || f.documento == null ? null : `${f.ejercicio}|${f.serie}|${f.documento}`

/** Una factura de ERP10 (ya en su forma corta) → la forma común. */
export function deFacturaT(f: FacturaT): EmitidaSociedad {
  const fecha = deNumero(f.fecha)
  const operacion = f.tramos.some((t) => !t.tipo && t.cuota === 0 && t.base !== 0) ? OPERACION_DE[f.tipoErp ?? 0] : undefined
  return {
    factura: f.numero, ejercicio: fecha ? Number(fecha.slice(0, 4)) : null, serie: f.serie, documento: f.documento,
    fecha, fechaFactura: deNumero(f.fechaFactura) ?? fecha, nif: f.nif,
    tramos: f.tramos.map((t) => ({ base: t.base, tipo: t.tipo ?? 0, cuota: t.cuota })), retencion: f.retencion?.importe ?? 0, total: f.total,
    ...(f.marcas ? { marcas: f.marcas } : {}),
    ...(operacion ? { operacion } : {}),
  }
}

/** ¿Emitida o recibida? Por la cuenta del tercero; si no lo dice, no se adivina: se cuenta aparte (la misma regla que «Traer de ERP10»). */
export function repartirFacturas(fs: readonly FacturaT[]): { emitidas: EmitidaSociedad[]; recibidas: EmitidaSociedad[]; sinSaber: EmitidaSociedad[] } {
  const emitidas: EmitidaSociedad[] = [], recibidas: EmitidaSociedad[] = [], sinSaber: EmitidaSociedad[] = []
  for (const f of fs) {
    const dos = f.cuenta.slice(0, 2)
    if (dos === '43' || dos === '44') emitidas.push(deFacturaT(f))
    else if (dos === '40' || dos === '41') recibidas.push(deFacturaT(f))
    else sinSaber.push(deFacturaT(f))
  }
  return { emitidas, recibidas, sinSaber }
}

/**
 * Los trozos en que se lee ERP10: medio mes cada uno (del 1 al 15 y del 16 al final), del 1 de enero del primer ejercicio hasta hoy; el
 * último llega hasta el 31 de diciembre, para que una factura con una fecha de más adelante no se quede sin mirar. Medio mes y no uno
 * entero (22/12, primera pasada real): cabe casi siempre en una página de ERP10, y si ERP10 falla a ratos se pierde poco y se sigue.
 */
export function trozosDeLectura(ejercicios: readonly number[], hoy: string): { desde: string; hasta: string }[] {
  const out: { desde: string; hasta: string }[] = []
  const p2 = (n: number) => String(n).padStart(2, '0')
  for (const ej of [...ejercicios].sort((a, b) => a - b)) {
    const suyos: { desde: string; hasta: string }[] = []
    for (let m = 1; m <= 12; m++) {
      const mes = `${ej}-${p2(m)}`
      suyos.push({ desde: `${mes}-01`, hasta: `${mes}-15` }, { desde: `${mes}-16`, hasta: `${mes}-${p2(new Date(Date.UTC(ej, m, 0)).getUTCDate())}` })
    }
    const hasta = suyos.filter((t) => t.desde <= hoy)
    if (hasta.length) hasta[hasta.length - 1].hasta = `${ej}-12-31`
    out.push(...hasta)
  }
  return out
}

/** Las líneas de un trozo: con 500 cabe en una o dos páginas de ERP10. Un mes con más de 1.500 se lee en dos mitades. */
const LINEAS_POR_TROZO = 500, LINEAS_DE_UN_MES = 1500

/**
 * CN6 · Los trozos de una sociedad pequeña, según las líneas que ERP10 cuenta en cada mes (su resumen): los meses flojos van juntos, para no hacer
 * cuarenta y ocho viajes por catorce asientos. Cubren los años enteros, sin huecos: un mes sin líneas va con los de al lado, así que si algo
 * tuviera, se leería igual.
 */
export function trozosPorLineas(ejercicios: readonly number[], resumen: readonly Pick<ResumenT, 'ejercicio' | 'mes' | 'lineas'>[]): { desde: string; hasta: string }[] {
  const out: { desde: string; hasta: string }[] = []
  const p2 = (n: number) => String(n).padStart(2, '0')
  for (const ej of [...ejercicios].sort((a, b) => a - b)) {
    let desde = '', lineas = 0
    const fin = (m: number) => `${ej}-${p2(m)}-${p2(new Date(Date.UTC(ej, m, 0)).getUTCDate())}`
    const cerrar = (hasta: string) => { if (desde) out.push({ desde, hasta }); desde = ''; lineas = 0 }
    for (let m = 1; m <= 12; m++) {
      const suyas = resumen.reduce((a, r) => a + (r.ejercicio === ej && r.mes === m ? r.lineas : 0), 0)
      if (desde && lineas + suyas > LINEAS_POR_TROZO) cerrar(fin(m - 1))
      if (suyas > LINEAS_DE_UN_MES) {
        out.push({ desde: `${ej}-${p2(m)}-01`, hasta: `${ej}-${p2(m)}-15` }, { desde: `${ej}-${p2(m)}-16`, hasta: fin(m) })
        continue
      }
      if (!desde) desde = `${ej}-${p2(m)}-01`
      lineas += suyas
    }
    cerrar(`${ej}-12-31`)
  }
  return out
}

/**
 * CN6 · Las facturas que se comparan una a una, desde un día: las de antes, en los dos lados, se quitan y se cuentan (los libros de IVA de esos
 * meses no están en Sumied). Sus asientos se comparan siempre.
 */
export function facturasDesde<T extends TrozoErp10>(dia: string | null, deSumied: readonly (readonly EmitidaSumied[])[], trozos: readonly T[]): { deSumied: EmitidaSumied[][]; trozos: T[]; antes: number } {
  if (!dia) return { deSumied: deSumied.map((x) => [...x]), trozos: [...trozos], antes: 0 }
  const vale = (f: EmitidaSociedad) => (f.fecha ?? '9999') >= dia
  let antes = 0
  const quitar = (xs: readonly EmitidaSociedad[]) => { const ys = xs.filter(vale); antes += xs.length - ys.length; return ys }
  return {
    trozos: trozos.map((t) => ({ ...t, emitidas: quitar(t.emitidas), sinSaber: quitar(t.sinSaber), ...(t.recibidas ? { recibidas: quitar(t.recibidas) } : {}) })),
    deSumied: deSumied.map((xs) => xs.filter(vale)), antes,
  }
}

/**
 * CN5e · Los que faltan por leer, empezando cada vuelta por uno distinto. Con ERP10 lento, un trozo que no contesta se come la vuelta entera; si
 * siempre se empieza por el mismo, los demás no se leen nunca (23/12: cuatro vueltas seguidas en el 16/03/2025, con 44 por leer).
 */
export function empezandoPor<T>(faltan: readonly T[], vuelta: number): T[] {
  if (!faltan.length) return []
  const n = Math.abs(Math.trunc(vuelta)) % faltan.length
  return [...faltan.slice(n), ...faltan.slice(0, n)]
}

export const euros = (c: number) => `${c < 0 ? '-' : ''}${Math.floor(Math.abs(c) / 100)},${String(Math.abs(c) % 100).padStart(2, '0')} €`
export const dia = (f: string | null) => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}` : 'sin fecha')
const sumar = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0)

/** Los tipos de IVA de una factura, juntos por su % y ordenados (no importa en qué hueco los puso cada lado). */
function porTipo(ts: readonly TramoSociedad[]): TramoSociedad[] {
  const m = new Map<number, TramoSociedad>()
  for (const t of ts) {
    const x = m.get(t.tipo) ?? { tipo: t.tipo, base: 0, cuota: 0 }
    x.base += t.base; x.cuota += t.cuota; m.set(t.tipo, x)
  }
  return [...m.values()].filter((t) => t.base !== 0 || t.cuota !== 0).sort((a, b) => b.tipo - a.tipo)
}

/** En qué no es igual la misma factura a los dos lados: cada cosa, en palabras. Vacío: es igual al céntimo. */
export function enQueDifieren(s: EmitidaSociedad & Pick<EmitidaSumied, 'nifHeredado'> & Partial<Pick<EmitidaSumied, 'origen'>>, r: EmitidaSociedad): { que: string; sumied: string; erp10: string }[] {
  const out: { que: string; sumied: string; erp10: string }[] = []
  const mira = (que: string, a: string | number, b: string | number, va: string, vb: string) => { if (a !== b) out.push({ que, sumied: va, erp10: vb }) }
  mira('total', s.total, r.total, euros(s.total), euros(r.total))
  const ts = porTipo(s.tramos), tr = porTipo(r.tramos)
  for (const tipo of [...new Set([...ts, ...tr].map((t) => t.tipo))].sort((a, b) => b - a)) {
    const a = ts.find((t) => t.tipo === tipo), b = tr.find((t) => t.tipo === tipo)
    mira(`base al ${tipo} %`, a?.base ?? 0, b?.base ?? 0, euros(a?.base ?? 0), euros(b?.base ?? 0))
    mira(`IVA al ${tipo} %`, a?.cuota ?? 0, b?.cuota ?? 0, euros(a?.cuota ?? 0), euros(b?.cuota ?? 0))
  }
  // VEX3 · La casilla de lo que va sin I.V.A., de una traída: los importes pueden ser iguales y el 303 no. La que nace en Sumied sale a ERP10 siempre como corriente.
  if (s.origen === 'erp10' && s.operacion && r.operacion && (r.fecha ?? '') >= CASILLA_DESDE) mira('sin I.V.A.', s.operacion, r.operacion, CASILLA[s.operacion] ?? s.operacion, CASILLA[r.operacion] ?? r.operacion)
  mira('retención', s.retencion, r.retencion, euros(s.retencion), euros(r.retencion))
  // Sin número en ERP10, Sumied le pone el de su asiento: no es una diferencia.
  if (r.factura.trim() || s.factura.trim() !== String(r.documento)) mira('n.º de factura', facturaComparable(s.factura), facturaComparable(r.factura), s.factura || 'sin número', r.factura || 'sin número')
  mira('fecha de la factura', s.fechaFactura ?? '', r.fechaFactura ?? '', dia(s.fechaFactura), dia(r.fechaFactura))
  mira('fecha del asiento', s.fecha ?? '', r.fecha ?? '', dia(s.fecha), dia(r.fecha))
  if (!(s.nifHeredado && !nifComparable(r.nif))) mira('NIF', nifComparable(s.nif), nifComparable(r.nif), s.nif.trim() || 'sin NIF', r.nif.trim() || 'sin NIF')
  return out
}

export interface CuadreSociedad {
  diferencias: DiferenciaSociedad[]; recuentos: Record<string, number>
  /** CN5b · De qué documentos ya se ha dicho algo aquí: su asiento no se dice otra vez (claves de ERP10, ids de la factura en Sumied y, si no tiene ficha, de su asiento). */
  dichas: { claves: Set<string>; facturas: Set<string>; asientos: Set<string> }
}

export const cuadrarEmitidas = (deSumied: readonly EmitidaSumied[], trozos: readonly TrozoErp10[]): CuadreSociedad => cuadrarFacturas('emitida', deSumied, trozos)

/** `esperan`: los asientos de Sumied que una regla de la salida todavía no deja pasar a ERP10 (se cuentan aparte, no son una diferencia). */
export function cuadrarFacturas(libro: LibroSociedad, deSumied: readonly EmitidaSumied[], trozos: readonly TrozoErp10[], esperan: ReadonlySet<string> = new Set()): CuadreSociedad {
  // En una recibida, el número es del proveedor: sin su NIF no dice cuál es.
  const num = (f: EmitidaSociedad): string => {
    const n = facturaComparable(f.factura)
    return libro === 'emitida' || !n ? n : nifComparable(f.nif) ? `${n}|${nifComparable(f.nif)}` : ''
  }
  const sumied = deSumied.filter((s) => !s.fueraDelLibro)
  const conAsiento = new Set(deSumied.filter((s) => s.fueraDelLibro).map(claveErp10))
  const erp10 = trozos.flatMap((t) => (libro === 'emitida' ? t.emitidas : t.recibidas ?? []))
  // Con una cuenta que no dice si es emitida o recibida: si es la misma factura que una de Sumied, lo es (una factura, una diferencia).
  const sinSaber = libro === 'emitida' ? trozos.flatMap((t) => t.sinSaber) : []
  const parejaDe = new Map<EmitidaSumied, EmitidaSociedad>()
  const usadas = new Set<EmitidaSociedad>()
  let renumeradas = 0

  const porClave = new Map<string, EmitidaSociedad>()
  for (const r of [...erp10, ...sinSaber]) { const k = claveErp10(r); if (k && !porClave.has(k)) porClave.set(k, r) }
  const unir = (s: EmitidaSumied, r: EmitidaSociedad) => { parejaDe.set(s, r); usadas.add(r) }

  // 1 · La misma clave y el mismo número.
  for (const s of sumied) {
    const k = claveErp10(s), r = k ? porClave.get(k) : undefined
    if (r && !usadas.has(r) && facturaComparable(r.factura) === facturaComparable(s.factura)) unir(s, r)
  }
  // 2 · El mismo número. Si está repetido, primero las iguales en todo (que no salgan cruzadas).
  const porNumero = new Map<string, EmitidaSociedad[]>()
  for (const r of erp10) {
    const n = num(r)
    if (usadas.has(r) || !n) continue
    const xs = porNumero.get(n); if (xs) xs.push(r); else porNumero.set(n, [r])
  }
  // 2a · La que no tiene libre en ERP10 ninguna con su número, y con su misma clave sí una igual en todo lo demás: es esa, con el número mal en un
  // lado (22/12: Sumied tenía dos «5/4»). Antes que las demás por número: si no, se cruzan y parece que falta una en cada lado.
  for (let otra = true; otra;) {
    otra = false
    for (const s of sumied) {
      if (parejaDe.has(s) || porNumero.get(num(s))?.some((x) => !usadas.has(x))) continue
      const k = claveErp10(s), r = k ? porClave.get(k) : undefined
      if (!r || usadas.has(r) || enQueDifieren({ ...s, factura: r.factura }, r).length) continue
      unir(s, r); otra = true
    }
  }
  for (const soloIguales of [true, false]) {
    for (const s of sumied) {
      if (parejaDe.has(s)) continue
      const r = porNumero.get(num(s))?.find((x) => !usadas.has(x) && (!soloIguales || enQueDifieren(s, x).length === 0))
      if (!r) continue
      unir(s, r)
      if (claveErp10(s)) renumeradas++
    }
  }
  // 2b · El mismo número, en las que no se sabe si son emitidas: solo con el mismo total (una recibida puede llevar el mismo número).
  for (const s of sumied) {
    if (parejaDe.has(s) || !facturaComparable(s.factura)) continue
    const r = sinSaber.find((x) => !usadas.has(x) && x.total === s.total && facturaComparable(x.factura) === facturaComparable(s.factura))
    if (!r) continue
    unir(s, r)
    if (claveErp10(s)) renumeradas++
  }
  // 3 · La misma clave, con otro número.
  for (const s of sumied) {
    if (parejaDe.has(s)) continue
    const k = claveErp10(s), r = k ? porClave.get(k) : undefined
    if (r && !usadas.has(r)) unir(s, r)
  }

  const difs: DiferenciaSociedad[] = []
  const claves = new Map<string, number>()
  const poner = (que: string, f: EmitidaSociedad, x: Partial<DiferenciaSociedad>) => {
    const ej = Number((f.fecha ?? f.fechaFactura ?? '').slice(0, 4)) || f.ejercicio || 2000
    const base = `${libro}|sociedad|${ej}|${num(f) || claveErp10(f) || '-'}|${que}`
    const n = (claves.get(base) ?? 0) + 1
    claves.set(base, n)
    difs.push({
      clave: n === 1 ? base : `${base}|${n}`, nivel: 1, libro, ejercicio: ej, actividad: null, numero: f.documento && f.documento > 0 ? f.documento : null,
      campo: que, valor_sumied: null, valor_erp10: null, diferencia: null, trimestre: trimestreDeFecha(f.fecha ?? f.fechaFactura), origen: null, doc_id: null,
      factura: f.factura || null, ...x,
    })
  }

  const dichas = { claves: new Set<string>(), facturas: new Set<string>(), asientos: new Set<string>() }
  const decir = (s: EmitidaSumied | null, r: EmitidaSociedad | null) => {
    for (const x of [s, r]) { const k = x && claveErp10(x); if (k) dichas.claves.add(k) }
    if (s?.facturaId) dichas.facturas.add(s.facturaId)
    else if (s?.asientoId) dichas.asientos.add(s.asientoId)
  }
  let iguales = 0, distintas = 0, soloSumied = 0, enCamino = 0, siguenEsperando = 0
  for (const s of sumied) {
    const r = parejaDe.get(s)
    const suyo = { origen: s.origen, doc_id: s.facturaId }
    if (r) {
      const d = enQueDifieren(s, r)
      if (!d.length) { iguales++; continue }
      distintas++
      decir(s, r)
      const importe = s.total !== r.total ? s.total - r.total : sumar(s.tramos.map((t) => t.cuota)) - sumar(r.tramos.map((t) => t.cuota))
      poner('distinta', { ...s, documento: r.documento }, {
        ...suyo, valor_sumied: d.map((x) => `${x.que}: ${x.sumied}`).join(' · '), valor_erp10: d.map((x) => `${x.que}: ${x.erp10}`).join(' · '), diferencia: importe,
      })
      continue
    }
    if (acabaDeSalir(s, trozos)) { enCamino++; continue }
    if (s.asientoId && esperan.has(s.asientoId)) { siguenEsperando++; continue }
    soloSumied++
    decir(s, null)
    poner(s.sinAsiento ? 'sin_asiento' : 'solo_sumied', s, { ...suyo, valor_sumied: String(s.total), diferencia: s.total })
  }
  const sobran = erp10.filter((r) => !usadas.has(r))
  let sinLibro = 0
  for (const r of sobran) {
    const k = claveErp10(r), asentada = k !== null && conAsiento.has(k)
    // Fuera del libro, pero con su asiento: el asiento sí se compara (en erp10CuadreAsientos.ts).
    if (asentada) sinLibro++
    else decir(null, r)
    // ALT10 · Con lo que lleva allí por tipo de I.V.A.: es lo que hay que poner en el libro, y Sumied no lo guarda en ningún otro sitio.
    const dice = libro === 'emitida' ? [...(asentada ? r.tramos.map((t) => `${euros(t.base)} al ${t.tipo} % (${euros(t.cuota)})`) : []), ...(r.marcas ? [r.marcas] : [])] : []
    poner(asentada ? 'sin_libro' : 'solo_erp10', r, { valor_erp10: String(r.total), diferencia: -r.total, ...(dice.length ? { detalle: `En ERP10: ${dice.join(' · ')}` } : {}) })
  }
  const dudosas = sinSaber.filter((r) => !usadas.has(r))
  for (const r of dudosas) poner('sin_saber', r, { valor_erp10: String(r.total) })

  const n: Record<string, number> = {
    sumied: sumied.length, erp10: erp10.length + sinSaber.length, iguales, distintas, solo_sumied: soloSumied, solo_erp10: sobran.length - sinLibro,
    sin_libro: sinLibro, sin_saber: dudosas.length, en_camino: enCamino, renumeradas, diferencias: difs.length,
  }
  if (libro === 'recibida') n.esperan = siguenEsperando
  return {
    diferencias: difs.sort((a, b) => a.clave.localeCompare(b.clave)), dichas,
    recuentos: { ...Object.fromEntries(Object.entries(n).map(([k, v]) => [`${libro}.${k}`, v])), diferencias: difs.length },
  }
}

/**
 * Una factura de Sumied que no está en lo leído de ERP10 pero acaba de salir: emitida menos de dos horas antes de leer su mes, o entró en
 * ERP10 mientras se leía. No es una diferencia todavía; se cuenta («en camino») y la noche siguiente ya no tiene excusa.
 */
export function acabaDeSalir(s: Pick<EmitidaSumied, 'origen' | 'fecha' | 'emitidaEn' | 'entroEn'>, trozos: readonly Pick<TrozoErp10, 'desde' | 'hasta' | 'leidoEn'>[]): boolean {
  if (s.origen !== 'sumied' || !s.fecha) return false
  const t = trozos.find((x) => x.desde <= s.fecha! && s.fecha! <= x.hasta)
  if (!t) return false
  const leido = Date.parse(t.leidoEn)
  return (!!s.emitidaEn && Date.parse(s.emitidaEn) > leido - EN_CAMINO_MS) || (!!s.entroEn && Date.parse(s.entroEn) >= leido)
}

/** La frase de una pasada (regla 8 y 9: las cifras suman). Dice qué años miró: «Cuadrar ahora» solo mira el que está en curso. */
export function fraseSociedad(r: Record<string, number>, ejercicios: readonly number[] = []): string {
  const anios = ejercicios.length ? ` de ${[...ejercicios].sort((a, b) => a - b).join(' y ')}` : ''
  const n = (k: string) => r[`emitida.${k}`] ?? 0
  const m = (x: number) => String(x).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  const camino = n('en_camino') ? ` ${m(n('en_camino'))} recién ${n('en_camino') === 1 ? 'emitida' : 'emitidas'}, en camino.` : ''
  if (!n('diferencias')) return `Cuadra: ${m(n('iguales'))} facturas emitidas${anios} iguales al céntimo en Sumied y en ERP10.${camino}`
  const partes = [
    n('solo_sumied') ? `${m(n('solo_sumied'))} ${n('solo_sumied') === 1 ? 'no está' : 'no están'} en ERP10` : '',
    n('solo_erp10') ? `${m(n('solo_erp10'))} ${n('solo_erp10') === 1 ? 'está' : 'están'} en ERP10 y no en Sumied` : '',
    n('sin_libro') ? `${m(n('sin_libro'))} de ERP10 con su asiento en Sumied, pero fuera del libro de emitidas` : '',
    n('distintas') ? `${m(n('distintas'))} no ${n('distintas') === 1 ? 'coincide' : 'coinciden'}` : '',
    n('sin_saber') ? `${m(n('sin_saber'))} de ERP10 sin saber si ${n('sin_saber') === 1 ? 'es emitida o recibida' : 'son emitidas o recibidas'}` : '',
  ].filter(Boolean)
  return `No cuadra: ${m(n('diferencias'))} ${n('diferencias') === 1 ? 'factura' : 'facturas'}${anios} (${partes.join(', ')}). Iguales al céntimo: ${m(n('iguales'))}.${camino}`
}
