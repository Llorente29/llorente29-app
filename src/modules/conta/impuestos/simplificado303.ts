// src/modules/conta/impuestos/simplificado303.ts
//
// M303S · El 303 del régimen simplificado (módulos), en palabras. Núcleo puro: lo usan «El IVA de un periodo» (declaracion.ts) y el trimestre
// (trimestre.ts). Una cifra y su desglose: las líneas suman exactamente la casilla [58] (regla 9 del proyecto).
import type { Comprobacion } from './declaracion'

type Valor = (casilla: string) => number
export interface LineaSimplificado { titulo: string; detalle: string; importe: number; casilla: string }

const SOLO_SUYAS = new Set(['47', '48', '58'])
/** ¿Este 303 es del régimen simplificado? Lo dice su comprobación o, sin ella, sus casillas con algo (un justificante puede traerlas a 0). */
export const esSimplificado = (casillas: readonly { casilla: string; valor: number | null }[], comprobaciones: readonly { clave: string }[] = []): boolean =>
  comprobaciones.some((c) => c.clave === 'simplified') || casillas.some((c) => SOLO_SUYAS.has(c.casilla) && !!c.valor)

const ultimo = (periodo: string) => periodo === '4T'

/** De dónde sale la [58]. La cuota va siempre, salvo que no se sepa; las demás, si tienen algo. */
export function lineasSimplificado(v: Valor, periodo: string): LineaSimplificado[] {
  const cuota: LineaSimplificado[] = ultimo(periodo)
    ? [
        { titulo: 'Cuota del año de tus módulos', detalle: 'ya descontado el IVA de tus compras del año, y nunca menos que la cuota mínima', importe: v('48'), casilla: '48' },
        { titulo: 'Lo que ya ingresaste a cuenta', detalle: 'en los tres primeros trimestres', importe: -v('49'), casilla: '49' },
      ]
    : [{ titulo: 'A cuenta de la cuota de tus módulos', detalle: 'el IVA de tus ventas y de tus compras se ajusta en el 4.º trimestre', importe: v('47'), casilla: '47' }]
  const otras: LineaSimplificado[] = [
    { titulo: 'IVA de las compras de bienes en la Unión Europea', detalle: '', importe: v('51'), casilla: '51' },
    { titulo: 'IVA de los bienes de inversión que has vendido', detalle: '', importe: v('52'), casilla: '52' },
    { titulo: 'IVA de las compras con inversión del sujeto pasivo', detalle: 'lo pones tú en vez del proveedor', importe: v('53'), casilla: '53' },
    { titulo: 'IVA de los bienes de inversión que has comprado', detalle: '', importe: -v('55'), casilla: '55' },
    { titulo: 'Regularización de bienes de inversión', detalle: '', importe: -v('56'), casilla: '56' },
  ]
  const todas = [...cuota, ...otras], conAlgo = todas.filter((l) => l.importe !== 0)
  // Con la [58] de un justificante puede no haber detalle de todo: lo que falta se enseña, y una cuota que no se sabe no se pinta a 0.
  const resto = Math.round((v('58') - conAlgo.reduce((t, l) => t + l.importe, 0)) * 100) / 100
  if (resto !== 0) return [...conAlgo, { titulo: conAlgo.length ? 'Otras cuotas y deducciones del justificante' : 'Resultado del justificante', detalle: 'sin detalle en Sumied', importe: resto, casilla: '58' }]
  return todas.filter((l) => l.importe !== 0 || cuota.includes(l))
}

/** Las casillas que Sumied no puede saber y se escriben: las que pide la comprobación. */
const A_MANO = ['49', '52'] as const
export type CasillaAMano = (typeof A_MANO)[number]
export const ETIQUETA_A_MANO: Record<CasillaAMano, string> = {
  '49': 'La suma de las [47] de tus 303 de este año, casilla [49] (€)',
  '52': 'El IVA de los bienes de inversión vendidos, casilla [52] (€)',
}
const faltas = (c: Pick<Comprobacion, 'clave' | 'detalle'>): string[] => (c.clave === 'simplified' && Array.isArray(c.detalle?.faltas) ? c.detalle.faltas.map(String) : [])

/** Las que pide y las que ya escribió una persona (para poder corregirlas). */
export function casillasAMano(c: Pick<Comprobacion, 'clave' | 'detalle'>, casillas: readonly { casilla: string; origen: string }[]): CasillaAMano[] {
  if (c.clave !== 'simplified') return []
  const f = faltas(c)
  return A_MANO.filter((k) => f.some((x) => x.includes(`[${k}]`)) || casillas.some((x) => x.casilla === k && x.origen === 'manual'))
}

/** Faltan los datos-base (o están a medias): se ponen en el modelo 131. */
export const faltanDatosBase = (c: Pick<Comprobacion, 'clave' | 'detalle'>): boolean => faltas(c).some((x) => /datos-base/.test(x))
