// src/modules/conta/crm/clientes/ficha/v4/contratadoFicha.ts
//
// Ficha v4 con datos reales · La ÚNICA lectura de lo contratado para la cabecera («Al mes») y la derecha (Contratado):
// las dos llaman a esto con el mismo contexto, así que no pueden diferir (regla 30). El cálculo, en modeloContratadoV4.ts.
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import { cuotasDe } from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import { contratadoDeFicha, trabajadoresPorServicio, type ContratadoFicha } from '@/modules/conta/crm/clientes/ficha/v4/modeloContratadoV4'

/** null mientras se lee (las cuotas o la nota de cargo). Si la nota no se ha podido leer, se sigue con las cuotas. */
export function contratadoDeCtx(ctx: ContextoFicha): ContratadoFicha | null {
  if (!ctx.cobros) return null
  const n = ctx.nota
  if (n && !n.data && !n.isError) return null
  const cuotas = cuotasDe(ctx.cobros, ctx.paga.data ?? null, [])
  return contratadoDeFicha(n?.data?.notas ?? [], cuotas, trabajadoresPorServicio(ctx.cobros.lineas, ctx.cobros.servicios))
}
