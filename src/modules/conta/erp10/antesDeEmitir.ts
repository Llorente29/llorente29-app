// src/modules/conta/erp10/antesDeEmitir.ts
//
// F27 · Antes de emitir, Sumied vuelve a leer ERP10 (Julio, 10/12). El 10/12 QBO hizo en ERP10, a mano y fuera de Sumied, la
// rectificativa 2026/2/37: Sumied no lo sabía. Ahora, antes de «Emitir lo nuevo» y de emitir una rectificativa de QBO:
//   1. trae lo hecho fuera con «Traer lo nuevo de ERP10» (A21e: el asiento con su factura, sin duplicar);
//   2. lee de la facturación de ERP10 la última factura de cada serie (la numeración, R23g; con la serie 2, la de las
//      rectificativas);
//   3. compara: lo que la facturación de ERP10 ya numeró y Sumied aún no tiene (ni emitido ni traído) es una factura que QBO
//      aún no ha contabilizado en ERP10. No se inventa: se dice, y la numeración sigue bien porque la base numera desde el
//      mayor de los dos.
// Puro: sin base, sin red y sin React. Las frases, como las dice la pantalla.

/** La última factura de una serie, leída ahora de la facturación de ERP10 (null: ninguna en el ejercicio). */
export interface LeidaErp10 { serie: string; ultimo: number | null }

/** Las series que se leen: las que se emiten y la 2 (la de las rectificativas de QBO), sin repetir y en orden. */
export function seriesALeer(deLoQueSeEmite: readonly string[]): string[] {
  return [...new Set([...deLoQueSeEmite, '2'])].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }))
}

/** Las series de Sumied donde está lo de una serie de ERP10: la suya («2», lo emitido aquí) y la de lo traído («20262»). */
export const seriesDeSumied = (ejercicio: number, serie: string): string[] => [serie, `${ejercicio}${serie}`]

/** «2026/2/37». */
export const numeroErp10 = (ejercicio: number, serie: string, n: number) => `${ejercicio}/${serie}/${n}`

/**
 * Las facturas que la facturación de ERP10 ya numeró y Sumied no tiene: por serie, de la siguiente a la última que tiene
 * Sumied (emitida o traída) hasta la última de ERP10. Sumied sin nada de esa serie: solo la última de ERP10 (no se sabe
 * desde dónde faltan).
 */
export function sinContabilizar(leidas: readonly LeidaErp10[], enSumied: ReadonlyMap<string, number | null>): { serie: string; desde: number; hasta: number }[] {
  const out: { serie: string; desde: number; hasta: number }[] = []
  for (const l of leidas) {
    if (l.ultimo == null) continue
    const s = enSumied.get(l.serie) ?? null
    if (s != null && s >= l.ultimo) continue
    out.push({ serie: l.serie, desde: s == null ? l.ultimo : s + 1, hasta: l.ultimo })
  }
  return out
}

/** «2026/2/37», «2026/2/37 y 2026/2/38» o «de la 2026/2/37 a la 2026/2/40»; varias series, separadas por « · ». */
export function textoSinContabilizar(ejercicio: number, xs: readonly { serie: string; desde: number; hasta: number }[]): string {
  return xs.map((x) => x.desde === x.hasta ? numeroErp10(ejercicio, x.serie, x.hasta)
    : x.hasta === x.desde + 1 ? `${numeroErp10(ejercicio, x.serie, x.desde)} y ${numeroErp10(ejercicio, x.serie, x.hasta)}`
      : `de la ${numeroErp10(ejercicio, x.serie, x.desde)} a la ${numeroErp10(ejercicio, x.serie, x.hasta)}`).join(' · ')
}

export interface LeidoAntesDeEmitir {
  /** Cuándo se leyó (ISO). */
  leidoAt: string
  /** Las facturas emitidas hechas fuera que se han traído ahora, con su número de ERP10. */
  traidas: string[]
  /** Los asientos traídos ahora (con factura o sin ella). */
  asientos: number
  /** Lo que ERP10 tiene y no se ha podido traer, una frase cada uno (lo dice «Traer lo nuevo»). */
  noSe: string[]
  /** Lo numerado en la facturación de ERP10 que aún no está en la contabilidad, en texto («2026/2/37»); vacío si nada. */
  sinContabilizar: string
}

const horaMadrid = (iso: string) => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso))

/** La línea gris de arriba: «ERP10 leído hoy a las 14:05 · 1 factura hecha fuera traída (2026/2/37)». */
export function lineaErp10Leido(x: Pick<LeidoAntesDeEmitir, 'leidoAt' | 'traidas' | 'asientos'>): string {
  const n = x.traidas.length
  const otros = x.asientos - n
  const partes = [n ? `${n} ${n === 1 ? 'factura hecha fuera traída' : 'facturas hechas fuera traídas'} (${x.traidas.join(', ')})` : '',
    otros > 0 ? `${otros} ${otros === 1 ? 'asiento más traído' : 'asientos más traídos'}` : ''].filter(Boolean)
  return `ERP10 leído hoy a las ${horaMadrid(x.leidoAt)} · ${partes.length ? partes.join(' y ') : 'nada hecho fuera'}`
}

/** El aviso ámbar: lo que la facturación de ERP10 ya numeró y aún no está en su contabilidad. */
export const avisoSinContabilizar = (texto: string) => `En la facturación de ERP10 hay facturas que aún no están en la contabilidad: ${texto}`

/** El aviso rojo cuando no se puede leer ERP10 (regla 8): con su motivo y lo que no se ha hecho. */
export function fraseNoLeido(motivo: string, que: 'facturas' | 'rectificativa' = 'facturas'): string {
  const m = motivo.trim().replace(/[.\s]+$/, '')
  return `No he podido leer ERP10 (${m || 'no ha contestado'}). ${que === 'facturas' ? 'Las facturas no se han emitido.' : 'La rectificativa no se ha emitido.'}`
}
