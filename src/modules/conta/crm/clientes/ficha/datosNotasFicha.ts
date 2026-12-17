// C7b · Lectura de las notas de cargo de un cliente. SOLO select, con RLS y SIEMPRE account_id (regla 9).
// conta_recibo(id, account_id, party_id, mes, numero, estado, total_cent, cobrar_cent, cargo_el, motivo_devolucion,
//   cobrado_visto_at, invoice_id, anulada_motivo): migraciones g05_cobro_base, g05_motivo_devuelto, c1_nota_de_cargo, c5_factura_al_cobrar.
import { useQuery } from '@tanstack/react-query'
import { mensaje, tabla } from '@/modules/conta/services/bd'
import { ordenarNotas, type NotaFila } from '@/modules/conta/crm/clientes/ficha/modeloNotas'

export async function leerNotasFicha(cuenta: string, partyId: string): Promise<NotaFila[]> {
  const r = await tabla('conta_recibo')
    .select('id, numero, mes, estado, total_cent, cobrar_cent, cargo_el, motivo_devolucion, cobrado_visto_at, invoice_id, anulada_motivo')
    .eq('account_id', cuenta).eq('party_id', partyId).not('numero', 'is', null).limit(500)
  if (r.error) throw new Error(mensaje('No se han podido leer las notas de cargo', r.error as never))
  return ordenarNotas(((r.data ?? []) as Record<string, unknown>[]).map((x) => ({
    id: String(x.id), numero: String(x.numero), mes: String(x.mes), estado: String(x.estado),
    totalCent: Number(x.total_cent), cobrarCent: x.cobrar_cent == null ? null : Number(x.cobrar_cent),
    cargoEl: (x.cargo_el as string | null) ?? null, motivo: (x.motivo_devolucion as string | null) ?? null,
    cobradoVistoAt: (x.cobrado_visto_at as string | null) ?? null, invoiceId: (x.invoice_id as string | null) ?? null,
    anuladaMotivo: (x.anulada_motivo as string | null) ?? null,
  })))
}

export const useNotasFicha = (cuenta: string, partyId: string) =>
  useQuery({ queryKey: ['ficha-notas-cargo', cuenta, partyId], queryFn: () => leerNotasFicha(cuenta, partyId), staleTime: 30_000 })
