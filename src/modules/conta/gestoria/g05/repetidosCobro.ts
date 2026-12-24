// src/modules/conta/gestoria/g05/repetidosCobro.ts
//
// EP1 (24/12/2026) · Los clientes cuya cuota ya está repetida en un cargo suelto de GoCardless, para decirlo ANTES de numerar y avisar. La misma
// vara que los frenos del servidor (_shared/cobro/repetido.ts), con los cargos que ya lee el cuadre del cobro y los nombres de sus
// suscripciones. MODELO PURO.

import { CARGO_VIVO } from '../../../../../supabase/functions/_shared/cobro/frenos'
import { sueltoRepetido } from '../../../../../supabase/functions/_shared/cobro/repetido'
import type { DatosCuadre } from './cuadreCobro'
import type { FilaRecibo } from './modeloCobro'

export interface Repetido { clave: string; clienteId: string; cliente: string; porque: string }

export function repetidosDelCobro(mes: string, recibos: readonly FilaRecibo[], cuadre: Pick<DatosCuadre, 'cargos' | 'notas'>, suscripciones: readonly { partyId: string | null; nombre: string }[] = []): Repetido[] {
  // El cargo de una nota de Sumied no es un suelto, aunque no tenga suscripción.
  const deSumied = new Set(cuadre.notas.map((n) => n.gcCobroId).filter(Boolean))
  const sueltos = cuadre.cargos.filter((c) => !c.suscripcion && !deSumied.has(c.id) && c.fecha.slice(0, 7) === mes && (CARGO_VIVO as readonly string[]).includes(c.estado))
  return recibos.filter((r) => r.estado === 'preparado' && r.decision !== 'este_mes_no').flatMap((r) => {
    const x = sueltoRepetido({ mes, importeCent: r.cobrar_cent ?? r.total_cent, lineas: r.lineas ?? [], cliente: r.cliente, conceptos: suscripciones.filter((s) => s.partyId === r.cliente_id).map((s) => s.nombre) },
      sueltos.filter((c) => c.clienteId === r.cliente_id))
    return x ? [{ clave: r.clave, clienteId: r.cliente_id, cliente: r.cliente, porque: x.porque }] : []
  }).sort((a, b) => a.cliente.localeCompare(b.cliente, 'es'))
}
