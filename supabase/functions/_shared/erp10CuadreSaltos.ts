// supabase/functions/_shared/erp10CuadreSaltos.ts
//
// CN5c (22/12) · LAS FACTURAS EMITIDAS QUE FALTAN EN LOS DOS LADOS. Comparar Sumied con ERP10 no las ve: si una factura no está en ninguno, los
// dos son iguales (medido el 22/12 en QBO: siete de 2026 estaban en la facturación de Cegid, DiezREC, y no en la contabilidad de ERP10 ni en
// Sumied). Se ven de dos maneras:
//   · «solo_cegid»: la facturación de Cegid la tiene, y ni ERP10 ni Sumied;
//   · «salto»: en su serie falta ese número (hay anteriores y posteriores), y la facturación de Cegid tampoco la tiene.
// Una de Cegid a cero no se apunta en contabilidad: no es una diferencia (se cuenta aparte).
//
// PURO: sin red ni base. Cada número es UNA diferencia, salvo una fila larga de números seguidos, que es una sola (un número mal escrito en un
// lado abriría miles). Cada serie se mira desde su primer número conocido. Se mira la serie de cada año que se cuadra; un número con otra forma no dice su serie y no se mira (se cuenta).
//
// Lo prueba tests/conta/cuadre/erp10CuadreSaltos.test.ts (datos inventados).

import { trimestreDeFecha } from './erp10Cuadre.ts'
import { dia, euros, type DiferenciaSociedad, type EmitidaSociedad, type EmitidaSumied, type TrozoErp10 } from './erp10CuadreSociedad.ts'

/** Una factura de la facturación de Cegid: [ejercicio, serie, número, total en céntimos, fecha]. */
export type FacturaDeCegid = [number, string, number, number | null, string | null]
export interface NumeroDeSerie { ejercicio: number; serie: string; n: number }

/** Hasta cuántos números seguidos que faltan se dicen de uno en uno. */
export const SEGUIDOS_DE_UNO_EN_UNO = 20

/** «2026/1/3150» → año, serie y número. «4/12» no lleva el año: es el de su fecha. Con otra forma, null. */
export function numeroDeSerie(factura: string, fecha: string | null): NumeroDeSerie | null {
  const m = /^(?:(20\d{2})\/)?([0-9A-Z]{1,5})\/(\d{1,9})$/.exec(factura.replace(/\s+/g, '').toUpperCase())
  if (!m) return null
  const ejercicio = m[1] ? Number(m[1]) : Number((fecha ?? '').slice(0, 4))
  return ejercicio ? { ejercicio, serie: m[2], n: Number(m[3]) } : null
}

const claveDe = (ejercicio: number, serie: string) => `${ejercicio}/${serie}`

export function faltanEnLosDos(
  ejercicios: readonly number[], deSumied: readonly EmitidaSumied[], trozos: readonly TrozoErp10[], deCegid: readonly FacturaDeCegid[],
): { diferencias: DiferenciaSociedad[]; recuentos: Record<string, number> } {
  const series = new Map<string, { ejercicio: number; serie: string; estan: Set<number>; cegid: Map<number, FacturaDeCegid> }>()
  const serieDe = (ejercicio: number, serie: string) => {
    const k = claveDe(ejercicio, serie)
    let s = series.get(k)
    if (!s) { s = { ejercicio, serie, estan: new Set(), cegid: new Map() }; series.set(k, s) }
    return s
  }
  let sinSerie = 0
  const apuntar = (f: EmitidaSociedad) => {
    const x = numeroDeSerie(f.factura, f.fechaFactura ?? f.fecha)
    if (!x) { sinSerie++; return }
    if (ejercicios.includes(x.ejercicio)) serieDe(x.ejercicio, x.serie).estan.add(x.n)
  }
  for (const s of deSumied) if (!s.fueraDelLibro) apuntar(s)
  for (const t of trozos) t.emitidas.forEach(apuntar)
  for (const f of deCegid) if (ejercicios.includes(f[0])) serieDe(f[0], f[1].trim().toUpperCase()).cegid.set(f[2], f)
  // Las que no se sabe si son emitidas ya salen como «sin_saber»: su número no falta, pero no abren una serie (puede ser el de un proveedor).
  const dudosas = new Set<string>()
  for (const f of trozos.flatMap((t) => t.sinSaber)) {
    const x = numeroDeSerie(f.factura, f.fechaFactura ?? f.fecha)
    if (x) dudosas.add(`${claveDe(x.ejercicio, x.serie)}/${x.n}`)
  }

  const difs: DiferenciaSociedad[] = []
  let soloCegid = 0, saltos = 0, aCero = 0
  for (const s of [...series.values()].sort((a, b) => a.ejercicio - b.ejercicio || a.serie.localeCompare(b.serie))) {
    const nombre = (n: number) => `${s.ejercicio}/${s.serie}/${n}`
    const poner = (campo: 'solo_cegid' | 'salto', factura: string, fecha: string | null, detalle: string) => difs.push({
      clave: `emitida|sociedad|${s.ejercicio}|${factura}|${campo}`, nivel: 1, libro: 'emitida', ejercicio: s.ejercicio, actividad: null, numero: null, campo,
      valor_sumied: null, valor_erp10: null, diferencia: null, trimestre: trimestreDeFecha(fecha), origen: null, doc_id: null, factura, detalle,
    })
    const todos = [...new Set([...s.estan, ...s.cegid.keys()])].sort((a, b) => a - b)
    let anterior: number | null = null
    for (const n of todos) {
      const desde: number = anterior === null ? n : anterior + 1
      anterior = n
      if (n - desde > SEGUIDOS_DE_UNO_EN_UNO) {
        saltos++
        poner('salto', `${nombre(desde)} a ${n - 1}`, null, `Son ${n - desde} números seguidos: mira si el siguiente, el ${nombre(n)}, está bien escrito`)
      } else for (let x = desde; x < n; x++) {
        if (dudosas.has(nombre(x))) continue
        saltos++
        poner('salto', nombre(x), null, `La siguiente que hay es la ${nombre(n)}`)
      }
      if (s.estan.has(n) || dudosas.has(nombre(n))) continue
      const [, , , total, fecha] = s.cegid.get(n)!
      if (total === 0) { aCero++; continue }
      soloCegid++
      poner('solo_cegid', nombre(n), fecha, [total === null ? '' : euros(total), fecha ? `del ${dia(fecha)}` : ''].filter(Boolean).join(', '))
    }
  }
  return { diferencias: difs, recuentos: { 'emitida.solo_cegid': soloCegid, 'emitida.saltos': saltos, 'emitida.cegid_a_cero': aCero, 'emitida.sin_serie': sinSerie } }
}

/**
 * Desde qué número hay que volver a leer una serie de Cegid: el último de los que se tienen seguidos desde el 1. Lo de antes ya está copiado y una
 * factura emitida no cambia de número; si falta uno por medio, se vuelve a leer desde ahí.
 */
export function leidoHasta(copia: readonly FacturaDeCegid[], ejercicio: number, serie: string): number {
  const ns = new Set(copia.filter((f) => f[0] === ejercicio && f[1].trim() === serie).map((f) => f[2]))
  let n = 0
  while (ns.has(n + 1)) n++
  return n
}
