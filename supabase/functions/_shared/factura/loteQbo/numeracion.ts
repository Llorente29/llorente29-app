// src/modules/conta/gestoria/r23/numeracion.ts
//
// R23 · PR 1 · La numeración de QBO cuando factura Sumied, sin base ni pantalla (para probarla). Lo que devuelve
// conta_numeracion_sumied, pasado a lo que dice la pantalla:
//   · cada serie, con el último número de Cegid, el siguiente de Sumied («2026/1/2750») y si Cegid va por delante;
//   · si se puede emitir: encendido y ninguna serie con Cegid por delante (Julio, 28/11: si al leer Cegid aparece un
//     número mayor que el que espera Sumied, no se emite nada y se avisa);
//   · «De la 2026/1/2750 a la 2026/1/2936»: la primera y la última numeración que va a usar un lote de N facturas.

export interface SerieSumied {
  serie: string
  ultimoCegid: number | null
  ultimoSumied: number | null
  siguiente: number
  siguienteTexto: string
  conFormato: boolean
  cegidPorDelante: boolean
}
export interface NumeracionSumied {
  encendido: boolean
  desde: string | null
  quien: string | null
  cuando: string | null
  ejercicio: number
  series: SerieSumied[]
  cegidLeidoAt: string | null
}

type Fila = Record<string, unknown>
const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v))
const txt = (v: unknown) => (v === null || v === undefined || v === '' ? null : String(v))

export function deLaBase(r: Fila): NumeracionSumied {
  const series = Array.isArray(r.series) ? (r.series as Fila[]) : []
  return {
    encendido: r.encendido === true, desde: txt(r.desde), quien: txt(r.quien), cuando: txt(r.cuando),
    ejercicio: Number(r.ejercicio), cegidLeidoAt: txt(r.cegid_leido_at),
    series: series.map((s) => ({
      serie: String(s.serie), ultimoCegid: num(s.ultimo_cegid), ultimoSumied: num(s.ultimo_sumied), siguiente: Number(s.siguiente),
      siguienteTexto: String(s.siguiente_texto), conFormato: s.con_formato === true, cegidPorDelante: s.cegid_por_delante === true,
    })),
  }
}

/** El número con el formato de QBO: «año/serie/número». */
export const numeroQbo = (ejercicio: number, serie: string, n: number) => `${ejercicio}/${serie}/${n}`

/** ¿Se puede emitir en esta serie? Si no, por qué, en una frase. */
export function puedeEmitir(n: NumeracionSumied, serie: string): { puede: boolean; porque: string | null } {
  if (!n.encendido) return { puede: false, porque: 'Factura Cegid: «Facturar con Sumied» está apagado.' }
  const s = n.series.find((x) => x.serie === serie)
  if (!s) return { puede: false, porque: `La serie ${serie} no está en la numeración de Sumied: vuelve a leer Cegid y enciéndelo otra vez.` }
  if (s.cegidPorDelante) {
    return { puede: false, porque: `En Cegid la serie ${serie} va por la ${numeroQbo(n.ejercicio, serie, s.ultimoCegid ?? 0)} y Sumied esperaba seguir en la ${s.siguienteTexto}: alguien ha facturado en Cegid. No se emite nada hasta aclararlo.` }
  }
  return { puede: true, porque: null }
}

/** «De la 2026/1/2750 a la 2026/1/2936»: la primera y la última numeración de un lote de `cuantas` facturas. */
export function deLaALa(n: NumeracionSumied, serie: string, cuantas: number): string | null {
  const s = n.series.find((x) => x.serie === serie)
  if (!s || cuantas <= 0) return null
  const ultima = s.siguiente + cuantas - 1
  return cuantas === 1 ? `La ${s.siguienteTexto}` : `De la ${s.siguienteTexto} a la ${numeroQbo(n.ejercicio, serie, ultima)}`
}
