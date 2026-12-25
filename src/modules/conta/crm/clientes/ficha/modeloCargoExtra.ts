// C7b3 · «Añadir cargo»: lo que decide el formulario, sin React. El cálculo es el mismo que el de conta_cargo_extra_anadir
// (base + IVA − retención, cada tramo redondeado al céntimo), para que la vista previa diga lo que luego se cobra.
export interface CargoExtraFila {
  id: string
  mes: string
  concepto: string
  baseCent: number
  ivaPct: number
  retencionPct: number
  totalCent: number
  anuladoAt: string | null
  /** Aún espera el visto bueno de un autorizado: no está en ninguna nota. */
  esperaVisto: boolean
  pausado: boolean
}

/** «53», «53,5», «1.234,56» o «53.50» → céntimos; null si no es un importe mayor que cero con a lo sumo dos decimales. */
export function centimosDe(texto: string): number | null {
  let t = texto.trim().replace(/[€\s]/g, '')
  if (!t) return null
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null
  const c = Math.round(Number(t) * 100)
  return c > 0 && c <= 100_000_000 ? c : null
}

export interface DesgloseCargo { baseCent: number; ivaCent: number; retencionCent: number; totalCent: number }
export function desgloseCargo(baseCent: number, ivaPct: number, retencionPct: number): DesgloseCargo {
  const ivaCent = Math.round((baseCent * ivaPct) / 100)
  const retencionCent = Math.round((baseCent * retencionPct) / 100)
  return { baseCent, ivaCent, retencionCent, totalCent: baseCent + ivaCent - retencionCent }
}

/** Cómo está un cargo vivo. Primero lo que lo deja fuera de la nota: uno sin visto bueno no va en ella aunque la de su mes ya esté emitida. */
export function estadoCargo(x: Pick<CargoExtraFila, 'mes' | 'esperaVisto' | 'pausado'>, mesesEmitidos: ReadonlySet<string>): { texto: string; tono: 'ambar' | 'cielo' } {
  if (x.esperaVisto) return { texto: 'Espera visto bueno: no está en la nota', tono: 'ambar' }
  if (x.pausado) return { texto: 'En pausa: no está en la nota', tono: 'ambar' }
  return mesesEmitidos.has(x.mes) ? { texto: 'En una nota emitida', tono: 'cielo' } : { texto: 'Por aprobar en la nota', tono: 'ambar' }
}

/** Los cargos extra vivos de un cliente, del más próximo al más lejano. */
export const cargosVivos = (xs: readonly CargoExtraFila[]): CargoExtraFila[] =>
  xs.filter((x) => !x.anuladoAt).sort((a, b) => a.mes.localeCompare(b.mes) || a.concepto.localeCompare(b.concepto))
