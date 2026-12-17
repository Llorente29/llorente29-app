// FD12a · Lectura de las obligaciones del cliente (SOLO LECTURA desde la ficha). Tabla, columnas y función comprobadas contra
// supabase/migrations/20261217T1340_fd12a_obligaciones.sql (regla 40): conta_crm_cliente_modelo (id, account_id, party_id,
// form_code, cadence, valid_from, valid_to, origen) y conta_crm_obligaciones_cliente(p_cuenta, p_party, p_dias, p_desde).
// Todo filtrado por account_id (regla 9).
import { rpc, tabla } from '@/modules/conta/services/bd'
import type { FilaModeloCliente, FilaVence } from '@/modules/conta/crm/clientes/ficha/modeloObligaciones'

export async function leerModelosCliente(cuenta: string, partyId: string): Promise<FilaModeloCliente[]> {
  const r = await tabla('conta_crm_cliente_modelo').select('id, form_code, cadence, valid_from, valid_to, origen')
    .eq('account_id', cuenta).eq('party_id', partyId).order('form_code').limit(200)
  if (r.error) throw new Error(`No se han podido leer sus modelos: ${r.error.message}`)
  return (r.data as FilaModeloCliente[] | null) ?? []
}

export const leerVencimientos = (cuenta: string, partyId: string, dias: number) =>
  rpc<FilaVence[] | null>('conta_crm_obligaciones_cliente', { p_cuenta: cuenta, p_party: partyId, p_dias: dias }).then((x) => x ?? [])
