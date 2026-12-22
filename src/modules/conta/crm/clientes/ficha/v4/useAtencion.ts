// src/modules/conta/crm/clientes/ficha/v4/useAtencion.ts
//
// Ficha v4 · PR 2 · «Necesita atención» de una ficha, ya repartido por la regla (a) (v4/modeloAtencion.ts): los avisos de
// FD9 (la misma lectura que siembra conta_crm_ficha_primera: no hay otra llamada), los plazos legales de sus vencimientos, la
// deuda vencida y lo pospuesto. El bloque cuenta todos; la insignia de la cabecera, solo los urgentes. null mientras se lee.
import { useMemo } from 'react'
import { useAvisosFicha } from '@/modules/conta/crm/clientes/ficha/avisos/datosAvisos'
import { pintarAviso, type AvisoPintado } from '@/modules/conta/crm/clientes/ficha/avisos/modeloAvisos'
import type { FilaVence } from '@/modules/conta/crm/clientes/ficha/modeloObligaciones'
import { avisoDeDeuda, conDiasDeLaFicha, repartirAtencion, type Atencion, type FilaPospuesto, type TramiteAtencion } from '@/modules/conta/crm/clientes/ficha/v4/modeloAtencion'

export function useAtencion(a: {
  cuenta: string; partyId: string; listo: boolean; vencimientos: FilaVence[] | null; pospuestos: FilaPospuesto[]
  debeCent: number | null; diasDeuda: number | null; devueltos: number | null; suspendido: boolean; telefono?: string | null
  tramites?: readonly TramiteAtencion[]
}): { atencion: Atencion | null; error: string | null; reintentar: () => void } {
  const q = useAvisosFicha(a.cuenta, a.partyId, a.listo)
  const { debeCent, diasDeuda, devueltos, suspendido, vencimientos, pospuestos, telefono = null, tramites } = a
  const atencion = useMemo(() => {
    if (!q.data && !q.isError) return null
    const fd9 = conDiasDeLaFicha(q.data?.avisos ?? [], tramites ?? []).map((f) => pintarAviso(f)).filter((x): x is AvisoPintado => !!x)
    return repartirAtencion({ fd9, vencimientos, deuda: avisoDeDeuda({ debeCent, diasDeuda, suspendido, devueltos, telefono }), pospuestos, suspendido, tramites })
  }, [q.data, q.isError, vencimientos, pospuestos, debeCent, diasDeuda, devueltos, suspendido, telefono, tramites])
  return { atencion, error: q.isError ? (q.error instanceof Error ? q.error.message : 'No se han podido leer.') : null, reintentar: () => void q.refetch() }
}
