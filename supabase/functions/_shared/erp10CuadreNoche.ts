// supabase/functions/_shared/erp10CuadreNoche.ts
//
// CN2a · Las dos piezas puras de la pasada nocturna (las usa conta-erp10-cuadre; aquí se prueban sin red ni base).

import type { DiferenciaCuadre } from './erp10Cuadre.ts'

/** Los ejercicios que se cuadran: el año en curso (de Madrid) y, hasta el 30 de junio, también el anterior (la Renta usa sus libros). */
export function ejerciciosACuadrar(hoyMadrid: string): number[] {
  const anio = Number(hoyMadrid.slice(0, 4))
  return hoyMadrid.slice(5) <= '06-30' ? [anio, anio - 1] : [anio]
}

/**
 * De las diferencias del cuadre a las filas que guarda la base. `presentados`: «ejercicio-trimestre» ya presentados (la diferencia en uno
 * de ellos es la más grave). La clave es única (la base rechaza una repetida): si por algún motivo se repite, se queda la primera.
 */
export function filasParaGuardar(difs: readonly DiferenciaCuadre[], presentados: ReadonlySet<string>, presentados303: ReadonlySet<string> = new Set()): (DiferenciaCuadre & { presentado: boolean })[] {
  const vistas = new Set<string>()
  const out: (DiferenciaCuadre & { presentado: boolean })[] = []
  for (const d of difs) {
    if (vistas.has(d.clave)) continue
    vistas.add(d.clave)
    out.push({ ...d, presentado: d.trimestre != null && (d.libro === 'modelo303' ? presentados303 : presentados).has(`${d.ejercicio}-${d.trimestre}`) })
  }
  return out
}
