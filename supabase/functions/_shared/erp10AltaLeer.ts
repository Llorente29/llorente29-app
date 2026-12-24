// ALT3 · Lo que la edge function conta-erp10-alta cuenta de lo leído de ERP10 para la propuesta de alta. PURO: sin base ni red.
// Solo recuentos e importes sumados; nada de nombres ni NIF.

import type { ResumenEjercicio } from './erp10Alta.ts'

type Fila = Record<string, unknown>

const num = (x: unknown): number => {
  const n = typeof x === 'number' ? x : Number(String(x ?? '').replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}
const ent = (x: unknown): number | null => {
  const n = Math.trunc(num(x))
  return Number.isFinite(n) && x != null && String(x).trim() !== '' ? n : null
}

/** Las bases de una emitida (Base1..Base4). */
export const baseDeEmitida = (f: Fila): number => num(f.Base1) + num(f.Base2) + num(f.Base3) + num(f.Base4)
/** ¿Lleva alguna cuota de I.V.A.? */
export const llevaIva = (f: Fila): boolean => [f.Cuota1, f.Cuota2, f.Cuota3, f.Cuota4].some((c) => num(c) !== 0)

/**
 * emitidas y recibidas de ERP10 (las del ejercicio y las del anterior, sin filtrar por año: se reparte aquí) → el resumen de ALT1.
 * Si ERP10 no admitió el filtro por año, vienen todas y se cuentan solo las del año que toca.
 */
export function resumenDeLoLeido(o: { ejercicio: number; emitidas: readonly Fila[]; recibidas: readonly Fila[] }): ResumenEjercicio {
  const emitidasPorActividad: Record<number, number> = {}
  let anterior = 0
  let conIva = 0
  let anteriorConIva = 0
  for (const f of o.emitidas) {
    const ej = ent(f.Ejercicio)
    if (ej === o.ejercicio) {
      const a = ent(f.Actividad)
      if (a != null) emitidasPorActividad[a] = (emitidasPorActividad[a] ?? 0) + 1
      if (llevaIva(f)) conIva++
    } else if (ej === o.ejercicio - 1) {
      anterior += baseDeEmitida(f)
      if (llevaIva(f)) anteriorConIva++
    }
  }
  let recTotal = 0
  let recRet = 0
  for (const f of o.recibidas) {
    if (ent(f.Ejercicio) !== o.ejercicio) continue
    recTotal++
    if (num(f.CuotaRetencion) !== 0) recRet++
  }
  return {
    ejercicio: o.ejercicio,
    emitidasPorActividad,
    emitidasAnteriorImporte: Math.round(anterior * 100) / 100,
    emitidasConIva: conIva,
    emitidasAnteriorConIva: anteriorConIva,
    recibidasConRetencion: recRet,
    recibidasTotal: recTotal,
  }
}

/** El texto del resultado de «Dar de alta» (regla 8: con contenido). ALT4: con las emitidas y los otros ingresos. */
export function fraseAlta(o: { codigo: string; nombre: string; actividades: number; recibidas: number; otros: number; emitidas?: number; otrosIngresos?: number; ejercicios: number[]; avisos: number; noEntran?: number }): string {
  const ej = o.ejercicios.length ? ` (${o.ejercicios.join(' y ')})` : ''
  const trae = `${o.emitidas ?? 0} emitidas, ${o.otrosIngresos ?? 0} otros ingresos, ${o.recibidas} recibidas y ${o.otros} otros gastos${ej}`
  // COM1 · Lo leído no es lo que entra: con alguna fuera, se dice lo primero.
  const fuera = o.noEntran ? `OJO: ${o.noEntran} ${o.noEntran === 1 ? 'compra u otro gasto de ERP10 no ha entrado' : 'compras u otros gastos de ERP10 no han entrado'}; mira por qué en los avisos. ` : ''
  return `${fuera}Dada de alta: ${o.codigo} · ${o.nombre} · ${o.actividades} ${o.actividades === 1 ? 'actividad' : 'actividades'} · ${o.noEntran ? 'leídas en ERP10' : 'traídas'} ${trae}`
    + (o.avisos ? ` · ${o.avisos} ${o.avisos === 1 ? 'aviso' : 'avisos'}` : '')
    + '. Los bienes de inversión y los PDF llegan en los siguientes pasos.'
}
