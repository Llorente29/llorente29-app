// src/modules/conta/lib/analisisAnios.ts
//
// E6ci · La pestaña «Comparar años» de «Análisis» (maqueta E6, estado 14, aprobada por Julio el 07/12): lo que va de
// año (de enero al mes elegido) de este año y de los dos de antes, con lo que sale de conta_informe_cliente (E6d).
// Núcleo puro: no lee ni pinta; se prueba sin React (tests/unit/modules/conta/e6ci/comparar.test.ts).
//
// De dónde sale cada año: el informe del mes elegido da este año («anio») y el anterior a la misma fecha
// («anioAnterior»); el del mismo mes del año pasado da ese año otra vez y el de dos años antes. Si los dos dicen
// cifras distintas del año pasado (se ha tocado la contabilidad entre una lectura y otra), manda el del mes elegido.
//
// Las cifras son las líneas del modelo oficial (las que coloca la base), y aquí solo se suman y se dividen:
//   · Ventas: la línea 1 (importe neto de la cifra de negocios).
//   · Margen bruto: ventas, más la variación de existencias (2), menos los aprovisionamientos (4).
//   · Personal: la línea 6.
//   · EBITDA: el resultado de explotación (A) sin las amortizaciones (8) ni el deterioro y las enajenaciones (11).
//   · Resultado: el del ejercicio (la última línea de totales; antes de impuestos si no hay impuesto apuntado).
//   · Materia prima % ventas: los aprovisionamientos (4) sobre las ventas, como «Materia prima (compras)» del Resumen.
//   · Personal % ventas: la línea 6 sobre las ventas.

import { lineaPyg, resultado, type InformeCliente, type MesSerie } from './informeCliente'
import { cifra, mesCorto, mesSolo, variacion } from './analisis'

export type ClaseFila = 'linea' | 'total' | 'resultado'
export interface FilaComparar {
  id: 'ventas' | 'margen' | 'personal' | 'ebitda' | 'resultado' | 'materiaPrima' | 'personalPct'
  texto: string; clase: ClaseFila
  /** «euros»: importe; «pct»: % sobre ventas (null sin ventas). */
  unidad: 'euros' | 'pct'
  /** Un valor por año, en el orden de `anios`. */
  valores: (number | null)[]
  /** El prefijo de cuentas para abrir su mayor del año (solo las que son un grupo entero de cuentas). */
  cuenta: string | null
}

export interface Comparar {
  /** «Enero – noviembre» (o «Enero» si el mes es enero). */
  tramo: string
  /** Los años, del más viejo al de ahora (solo los que tienen algún apunte, y siempre el de ahora). */
  anios: number[]
  /** Los años que no salen porque no tienen ningún apunte en el tramo. */
  sinApuntes: number[]
  filas: FilaComparar[]
}

/** Los cortes de un año: los importes de las líneas que hacen falta, de lo que va de año. */
interface Corte { ventas: number; existencias: number; aprovisionamientos: number; personal: number; explotacion: number; amortizacion: number; deterioro: number; resultado: number }

function corte(inf: InformeCliente, k: 'anio' | 'anioAnterior'): Corte {
  const l = (c: string) => lineaPyg(inf, c)?.[k] ?? 0
  return {
    ventas: l('1'), existencias: l('2'), aprovisionamientos: l('4'), personal: l('6'), explotacion: l('=A'),
    amortizacion: l('8'), deterioro: l('11'), resultado: resultado(inf, k),
  }
}

const vacio = (c: Corte) => Object.values(c).every((v) => Math.round(v * 100) === 0)
const r2 = (n: number) => Math.round(n * 100) / 100
const pctDe = (n: number, ventas: number) => (ventas > 0 ? (n / ventas) * 100 : null)

/** «2026-11» → «Enero – noviembre»; «2026-01» → «Enero». */
export function tramoDelAnio(mes: string): string {
  return mes.slice(5, 7) === '01' ? 'Enero' : `Enero – ${mesSolo(mes).toLowerCase()}`
}

/**
 * Los años que se comparan. `actual` es el informe del mes elegido; `anterior`, el del mismo mes un año antes (null si
 * no se ha podido leer: salen dos años).
 */
export function comparar(actual: InformeCliente, anterior: InformeCliente | null): Comparar {
  const y = Number(actual.mes.slice(0, 4))
  const cortes: { anio: number; c: Corte }[] = []
  if (anterior) cortes.push({ anio: y - 2, c: corte(anterior, 'anioAnterior') })
  cortes.push({ anio: y - 1, c: corte(actual, 'anioAnterior') })
  cortes.push({ anio: y, c: corte(actual, 'anio') })
  const sinApuntes = cortes.filter((x) => x.anio !== y && vacio(x.c)).map((x) => x.anio)
  const vale = cortes.filter((x) => x.anio === y || !vacio(x.c))
  const por = (f: (c: Corte) => number | null) => vale.map((x) => f(x.c))
  const filas: FilaComparar[] = [
    { id: 'ventas', texto: 'Ventas', clase: 'linea', unidad: 'euros', cuenta: '70', valores: por((c) => c.ventas) },
    { id: 'margen', texto: 'Margen bruto', clase: 'linea', unidad: 'euros', cuenta: null, valores: por((c) => r2(c.ventas + c.existencias + c.aprovisionamientos)) },
    { id: 'personal', texto: 'Personal', clase: 'linea', unidad: 'euros', cuenta: '64', valores: por((c) => c.personal) },
    { id: 'ebitda', texto: 'EBITDA', clase: 'total', unidad: 'euros', cuenta: null, valores: por((c) => r2(c.explotacion - c.amortizacion - c.deterioro)) },
    { id: 'resultado', texto: 'Resultado', clase: 'resultado', unidad: 'euros', cuenta: null, valores: por((c) => c.resultado) },
    { id: 'materiaPrima', texto: 'Materia prima % ventas', clase: 'linea', unidad: 'pct', cuenta: null, valores: por((c) => pctDe(-c.aprovisionamientos, c.ventas)) },
    { id: 'personalPct', texto: 'Personal % ventas', clase: 'linea', unidad: 'pct', cuenta: null, valores: por((c) => pctDe(-c.personal, c.ventas)) },
  ]
  return { tramo: tramoDelAnio(actual.mes), anios: vale.map((x) => x.anio), sinApuntes, filas }
}

/** Un valor de la tabla: los euros sin decimales (como la maqueta), los % con uno; «—» sin dato. */
export function valorComparar(f: Pick<FilaComparar, 'unidad'>, v: number | null): string {
  if (v === null) return '—'
  return f.unidad === 'pct' ? `${cifra(v, 1)} %` : cifra(v, 0)
}

/** La última columna: en euros, la variación de siempre (+9,3 % o ×2,8); en %, la diferencia en puntos («+1,0 p.»). */
export function cambio(f: Pick<FilaComparar, 'unidad'>, actual: number | null, antes: number | null): string {
  if (actual === null || antes === null) return ''
  if (f.unidad === 'euros') return variacion(actual, antes)
  const d = Math.round((actual - antes) * 10) / 10
  return `${d > 0 ? '+' : d < 0 ? '−' : ''}${cifra(Math.abs(d), 1)} p.`
}

// ── Ingresos mes a mes ────────────────────────────────────────────────────────────────────────────────────────────────

export interface ParMes { mes: string; etiqueta: string; antes: number | null; ahora: number | null; altoAntes: number; altoAhora: number }

/**
 * De enero al mes elegido, los ingresos de cada mes del año pasado (claro) y de este (oscuro), de la serie de 12 meses
 * de cada informe (sin regularización ni cierre). `alto`, de 0 a 1 sobre el mayor de los dos años.
 */
export function ingresosMesAMes(actual: InformeCliente, anterior: InformeCliente | null): ParMes[] {
  const y = Number(actual.mes.slice(0, 4))
  const m = Number(actual.mes.slice(5, 7))
  const deSerie = (s: readonly MesSerie[] | undefined, mes: string) => s?.find((x) => x.mes === mes)?.ingresos ?? null
  const filas = Array.from({ length: m }, (_, i) => {
    const mm = String(i + 1).padStart(2, '0')
    const mes = `${y}-${mm}`
    return { mes, etiqueta: mesCorto(mes), antes: deSerie(anterior?.serie, `${y - 1}-${mm}`), ahora: deSerie(actual.serie, mes) }
  })
  const max = Math.max(0, ...filas.flatMap((f) => [f.antes ?? 0, f.ahora ?? 0]))
  const alto = (v: number | null) => (max > 0 && v !== null && v > 0 ? v / max : 0)
  return filas.map((f) => ({ ...f, altoAntes: alto(f.antes), altoAhora: alto(f.ahora) }))
}
