// src/modules/conta/gestoria/r21/deNotas.ts
//
// C5b (a) · «Facturar el mes» y los cargos de una nota de cargo. Un cobro que viene de una nota (conta_recibo con número) lo
// factura Sumied solo, un día hábil después de cobrarse (C5): no entra en el plan ni en el cuadre de este mes, para que no
// pare el lote entero (el disparador de la base no deja facturarlo aquí). Sale aparte: «Los factura la nota».
// Puro: lo prueba tests/unit/modules/conta/r21/deNotas.test.ts.

export interface CobroDeNota { gcId: string; numero: string; fecha: string; importeCent: number }

/** Quita de los cobros los que vienen de una nota y los devuelve aparte, con el número de su nota. */
export function separarDeNotas<C extends { gcId: string; fecha: string; importe: number; estado?: string }>(
  cobros: readonly C[], notaDe: ReadonlyMap<string, string>, mes?: string,
): { propios: C[]; deNotas: CobroDeNota[] } {
  const propios: C[] = []
  const deNotas: CobroDeNota[] = []
  for (const c of cobros) {
    const numero = notaDe.get(c.gcId)
    if (numero) {
      // Solo se enseñan los del mes y no fallidos; los demás se quitan del lote igual, pero no se cuentan en la frase.
      if ((!mes || c.fecha.slice(0, 7) === mes) && !['failed', 'cancelled', 'customer_approval_denied'].includes(c.estado ?? '')) deNotas.push({ gcId: c.gcId, numero, fecha: c.fecha, importeCent: Math.round(c.importe * 100) })
    } else propios.push(c)
  }
  deNotas.sort((a, b) => a.numero.localeCompare(b.numero) || a.gcId.localeCompare(b.gcId))
  return { propios, deNotas }
}

/** La frase de «Los factura la nota»: cuántos cobros, por cuánto y de qué notas. */
export function fraseDeNotas(deNotas: readonly CobroDeNota[], euros: (cent: number) => string): string | null {
  if (!deNotas.length) return null
  const cent = deNotas.reduce((t, x) => t + x.importeCent, 0)
  const notas = new Set(deNotas.map((x) => x.numero)).size
  return `Los factura la nota: ${deNotas.length === 1 ? '1 cobro' : `${deNotas.length} cobros`} (${euros(cent)}) de ${notas === 1 ? 'una nota de cargo' : `${notas} notas de cargo`}. `
    + 'Sumied los factura solo, un día hábil después de cobrarse; no entran en este lote.'
}
