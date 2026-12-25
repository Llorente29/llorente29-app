// C7b · Lectura de las notas de cargo de un cliente. SOLO select, con RLS y SIEMPRE account_id (regla 9).
// conta_recibo(id, account_id, company_id, party_id, mes, numero, estado, total_cent, cobrar_cent, cargo_el, motivo_devolucion,
//   cobrado_visto_at, invoice_id, anulada_motivo, gc_cobro_id): migraciones g05_cobro_base, g05_motivo_devuelto, c1_nota_de_cargo, c5_factura_al_cobrar.
import { useQuery } from '@tanstack/react-query'
import { mensaje, tabla } from '@/modules/conta/services/bd'
import { ordenarNotas, type NotaFila } from '@/modules/conta/crm/clientes/ficha/modeloNotas'

/** Los días de espera de cada empresa (conta_gestoria_ajustes.factura_espera_dias). Si no se pueden leer, sin espera: solo mueve el aviso de «tarde». */
async function leerEsperas(cuenta: string): Promise<Map<string, number>> {
  const r = await tabla('conta_gestoria_ajustes').select('company_id, factura_espera_dias').eq('account_id', cuenta).not('factura_espera_dias', 'is', null)
  return new Map(((r.error ? [] : r.data ?? []) as Record<string, unknown>[]).map((x) => [String(x.company_id), Number(x.factura_espera_dias)]))
}

/** La fecha del cargo en GoCardless de esos cobros (si lo reintenta, cambia): desde ella cuenta la base la espera. Si no se puede leer, vale la de la nota. */
async function leerCargos(cuenta: string, gcs: string[]): Promise<Map<string, string>> {
  if (!gcs.length) return new Map()
  const r = await tabla('conta_gc_cobro').select('company_id, gc_id, fecha').eq('account_id', cuenta).in('gc_id', gcs)
  return new Map(((r.error ? [] : r.data ?? []) as Record<string, unknown>[]).filter((x) => x.fecha).map((x) => [`${x.company_id} ${x.gc_id}`, String(x.fecha)]))
}

export async function leerNotasFicha(cuenta: string, partyId: string): Promise<NotaFila[]> {
  const [esperas, r] = await Promise.all([leerEsperas(cuenta), tabla('conta_recibo')
    .select('id, company_id, numero, mes, estado, total_cent, cobrar_cent, cargo_el, motivo_devolucion, cobrado_visto_at, invoice_id, anulada_motivo, gc_cobro_id')
    .eq('account_id', cuenta).eq('party_id', partyId).not('numero', 'is', null).limit(500)])
  if (r.error) throw new Error(mensaje('No se han podido leer las notas de cargo', r.error as never))
  const filas = (r.data ?? []) as Record<string, unknown>[]
  const cargos = await leerCargos(cuenta, filas.filter((x) => x.estado === 'cobrado' && !x.invoice_id && x.gc_cobro_id).map((x) => String(x.gc_cobro_id)))
  return ordenarNotas(filas.map((x) => ({
    id: String(x.id), numero: String(x.numero), mes: String(x.mes), estado: String(x.estado),
    totalCent: Number(x.total_cent), cobrarCent: x.cobrar_cent == null ? null : Number(x.cobrar_cent),
    cargoEl: (x.cargo_el as string | null) ?? null, motivo: (x.motivo_devolucion as string | null) ?? null,
    cobradoVistoAt: (x.cobrado_visto_at as string | null) ?? null, invoiceId: (x.invoice_id as string | null) ?? null,
    anuladaMotivo: (x.anulada_motivo as string | null) ?? null, esperaDias: esperas.get(String(x.company_id)) ?? null,
    cargoGc: cargos.get(`${x.company_id} ${x.gc_cobro_id}`) ?? null,
  })))
}

export const useNotasFicha = (cuenta: string, partyId: string) =>
  useQuery({ queryKey: ['ficha-notas-cargo', cuenta, partyId], queryFn: () => leerNotasFicha(cuenta, partyId), staleTime: 30_000 })
