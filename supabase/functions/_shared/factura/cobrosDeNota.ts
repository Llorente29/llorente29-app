// supabase/functions/_shared/factura/cobrosDeNota.ts
//
// NC5a (17/12) · Los cargos de una nota de cargo en «Facturar el mes». Un cargo de GoCardless que sale de una nota
// (conta_recibo.numero, C1–C5) lo factura su nota, sola, un día hábil después de cobrarse (_conta_cobro_facturar): no entra
// en el lote del mes (conta-f3-apuntar ya no lo apunta) y en la pantalla sale aparte, como «Los factura la nota». En el
// cuadre cuenta como cobrado y sale en su fila, así que la diferencia no cambia. Lo que no viene de una nota, igual que antes.
import { cobradoAlCerrar, mesDelCobro, type CobroParaMandar } from '../cegidMandar.ts'

/** La nota de un cargo: su número y si ya tiene su factura. */
export interface NotaDelCobro { numero: string; facturada: boolean }

/** Un cargo de nota cobrado en el mes, como sale en «Los factura la nota». */
export interface CobroDeNota { gcId: string; fecha: string; cent: number; quien: string; nota: string; facturada: boolean }

/** Los cobros, separados: los que se facturan en el lote y los de una nota. */
export function partirPorNota<T extends { gcId: string }>(cobros: readonly T[], notas: ReadonlyMap<string, NotaDelCobro>): { sinNota: T[]; deNota: T[] } {
  const sinNota: T[] = [], deNota: T[] = []
  for (const c of cobros) (notas.has(c.gcId) ? deNota : sinNota).push(c)
  return { sinNota, deNota }
}

/** Los cargos de nota cobrados en el mes (con la misma vara que lo cobrado del cuadre: mesDelCobro y cobradoAlCerrar). */
export function cobrosDeNotaDelMes(mes: string, cobros: readonly CobroParaMandar[], notas: ReadonlyMap<string, NotaDelCobro>,
  nombresGc?: ReadonlyMap<string, string>): CobroDeNota[] {
  return cobros.filter((c) => notas.has(c.gcId) && mesDelCobro(c) === mes && cobradoAlCerrar(c, mes))
    .map((c) => ({ gcId: c.gcId, fecha: c.fecha, cent: Math.round(c.importe * 100), quien: c.nombre ?? nombresGc?.get(c.gcId) ?? 'Cobro de GoCardless',
      nota: notas.get(c.gcId)!.numero, facturada: notas.get(c.gcId)!.facturada }))
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.gcId.localeCompare(b.gcId))
}
