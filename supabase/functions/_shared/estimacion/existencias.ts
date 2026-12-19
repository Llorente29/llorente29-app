// supabase/functions/_shared/estimacion/existencias.ts
//
// EXI1 (19/12) · Existencias del autónomo en estimación directa. Cada ejercicio y actividad lleva sus existencias iniciales y finales; la
// variación (inicial − final) va al libro el 31/12: si bajan es gasto (grupo 02, casilla 0182 de la Renta), si suben es ingreso
// (grupo 09, casilla 0177), como los grupos de ERP10. Importes en céntimos. Entra en el 130 del 4T (el acumulado llega al 31/12) y en la Renta.
import type { Anotacion, TipoLibro } from './libro.ts'

export interface Existencias { id: string; actividadId: string; ejercicio: number; inicial: number; final: number }

export const GRUPO_GASTO_EXISTENCIAS = '02'
export const GRUPO_INGRESO_EXISTENCIAS = '09'

/** Lo que cuenta la variación: gasto si bajan, ingreso si suben, nada si igual. */
export function variacionExistencias(e: Pick<Existencias, 'inicial' | 'final'>): { tipo: TipoLibro; importe: number } | null {
  const v = e.inicial - e.final
  if (v === 0) return null
  return v > 0 ? { tipo: 'gastos', importe: v } : { tipo: 'ingresos', importe: -v }
}

/** Las anotaciones del libro `tipo` entre `desde` y `hasta`: una por actividad y año, el 31/12. */
export function anotacionesExistencias(es: readonly Existencias[], tipo: TipoLibro, desde: string, hasta: string): Anotacion[] {
  const fuera: Anotacion[] = []
  for (const e of es) {
    const fecha = `${e.ejercicio}-12-31`
    if (fecha < desde || fecha > hasta) continue
    const v = variacionExistencias(e)
    if (!v || v.tipo !== tipo) continue
    fuera.push({
      origen: 'existencias', id: `existencias:${e.id}`, fecha, numero: '—', tercero: `Existencias · ${e.ejercicio}`, nif: '', actividadId: e.actividadId,
      grupo: tipo === 'gastos' ? GRUPO_GASTO_EXISTENCIAS : GRUPO_INGRESO_EXISTENCIAS, grupoDe: 'existencias del año',
      concepto: `Variación de existencias ${e.ejercicio} (inicial ${(e.inicial / 100).toFixed(2)} · final ${(e.final / 100).toFixed(2)})`,
      base: v.importe, iva: 0, retencion: 0, total: v.importe,
    })
  }
  return fuera
}
