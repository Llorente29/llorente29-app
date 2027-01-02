// src/modules/conta/crm/clientes/ficha/loQueDebe.ts
//
// CLI29 · El «Debe» de la ficha, con la MISMA cuenta que la lista de Clientes y «Recibos y deudas» (el motor de impagados: desde noviembre de
// 2026, con la deuda anterior apuntada a mano), sumando todas las empresas que cobran. Antes salía de «GoCardless no cobró» de toda la historia
// y de una sola empresa: el 2/01 ningún otro sitio daba esas cifras. Puro: no lee nada.

import { debeDe, MES_DESDE } from '@/modules/conta/facturacion/recibos/teDeben'
import type { ModeloFicha } from '@/modules/conta/gestoria/g04/modelo'
import { esDeudaAnterior, euros, type CuotaClasificada } from '../../../../../../supabase/functions/_shared/cobros/impagados.ts'

export type Devuelto = ModeloFicha['fila']['devueltos'][number]

/** Lo que debe este cliente, cuota a cuota, en cada empresa. */
export function devueltosDelCliente(porEmpresa: readonly { empresaId: string; cuotas: readonly CuotaClasificada[] }[], clienteId: string): Devuelto[] {
  const vistas = new Set<string>()
  const r: Devuelto[] = []
  for (const { empresaId, cuotas } of porEmpresa) {
    for (const c of cuotas) {
      if (c.partyId !== clienteId || vistas.has(c.gcId)) continue
      vistas.add(c.gcId)
      const importeCent = debeDe(c)
      if (importeCent <= 0) continue
      r.push({ id: c.gcId, empresaId, fecha: c.fecha, importeCent, recargoCent: c.recargoCent, anterior: esDeudaAnterior(c), marcable: c.estadoGc === 'failed' || c.estadoGc === 'charged_back' })
    }
  }
  return r.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id.localeCompare(b.id))
}

/** Los recibos devueltos de verdad: la deuda anterior se debe, pero no es un recibo devuelto. */
export const recibosDevueltos = (m: ModeloFicha): Devuelto[] => m.fila.devueltos.filter((d) => !d.anterior)

/** La ficha de cobros con lo que debe según el motor: la cifra, la lista, el estado y el aviso, de la misma lista. */
export function conLoQueDebe(m: ModeloFicha, devueltos: Devuelto[]): ModeloFicha {
  const debeCent = devueltos.reduce((t, x) => t + x.importeCent, 0)
  const n = devueltos.length
  const cuotas = `${n} ${n === 1 ? 'cuota' : 'cuotas'}`
  const antes = m.fila
  const estado = debeCent > 0
    ? { texto: 'Devuelto', detalle: `${cuotas} sin pagar desde ${MES_DESDE.slice(5)}/${MES_DESDE.slice(0, 4)}`, tono: 'mal' as const }
    : antes.estado.texto === 'Devuelto' ? { texto: 'Al día', detalle: '', tono: 'bien' as const } : antes.estado
  const aviso = debeCent > 0 && !devueltos.some((x) => x.marcable !== false)
    ? { titulo: `Debe ${euros(debeCent)}`, texto: 'Deuda anterior apuntada a mano. Se gestiona en «Recibos y deudas».', accion: null, boton: null }
    : debeCent > 0
    ? { titulo: `Debe ${cuotas} (${euros(debeCent)})`, texto: 'Sin cobrar. Si te lo pagó por transferencia o en efectivo, márcalo: solo se guarda en Sumied.', accion: 'otra_via' as const, boton: 'Cobrado por otra vía' }
    : antes.aviso?.accion === 'otra_via' ? null : antes.aviso
  return { ...m, fila: { ...antes, debeCent, devuelto: debeCent > 0, devueltos, estado, aviso } }
}
