// FD12a/FD12b · Obligaciones del cliente. Lecturas de FD12a y la escritura del ciclo (FD12b). Tabla y funciones
// comprobadas contra supabase/migrations/20261217T1340_fd12a_obligaciones.sql (regla 40): conta_crm_cliente_modelo
// (id, account_id, party_id, form_code, cadence, valid_from, valid_to, origen), conta_crm_obligaciones_cliente(p_cuenta,
// p_party, p_dias, p_desde) y conta_crm_obligacion_marcar(p_cuenta, p_party, p_modelo, p_ejercicio, p_periodo, p_estado,
// p_motivo, p_presentada_el, p_registro). Todo filtrado por account_id (regla 9). La escritura es solo de FD12a; lo de la
// cuenta A (dinero) no se toca.
import { rpc, tabla } from '@/modules/conta/services/bd'
import type { EstadoObligacion, FilaModeloCliente, FilaVence } from '@/modules/conta/crm/clientes/ficha/modeloObligaciones'
import { ventanaDelEjercicio } from '@/modules/conta/crm/clientes/ficha/modeloRejilla'

export async function leerModelosCliente(cuenta: string, partyId: string): Promise<FilaModeloCliente[]> {
  const r = await tabla('conta_crm_cliente_modelo').select('id, form_code, cadence, valid_from, valid_to, origen')
    .eq('account_id', cuenta).eq('party_id', partyId).order('form_code').limit(200)
  if (r.error) throw new Error(`No se han podido leer sus modelos: ${r.error.message}`)
  return (r.data as FilaModeloCliente[] | null) ?? []
}

export const leerVencimientos = (cuenta: string, partyId: string, dias: number) =>
  rpc<FilaVence[] | null>('conta_crm_obligaciones_cliente', { p_cuenta: cuenta, p_party: partyId, p_dias: dias }).then((x) => x ?? [])

/** FD12b · Todos los periodos de un ejercicio (y los pendientes anteriores), con su plazo y su estado. */
export function leerEjercicio(cuenta: string, partyId: string, ejercicio: number) {
  const { desde, dias } = ventanaDelEjercicio(ejercicio)
  return rpc<FilaVence[] | null>('conta_crm_obligaciones_cliente', { p_cuenta: cuenta, p_party: partyId, p_dias: dias, p_desde: desde }).then((x) => x ?? [])
}

/** FD12b · Apunta el estado de un periodo. La base valida el permiso, el periodo y el motivo de «no procede». */
export async function marcarObligacion(a: {
  cuenta: string; partyId: string; modelo: string; ejercicio: number; periodo: string
  estado: EstadoObligacion; motivo: string | null; presentadaEl: string | null
}): Promise<void> {
  await rpc<string>('conta_crm_obligacion_marcar', {
    p_cuenta: a.cuenta, p_party: a.partyId, p_modelo: a.modelo, p_ejercicio: a.ejercicio, p_periodo: a.periodo,
    p_estado: a.estado, p_motivo: a.motivo, p_presentada_el: a.estado === 'presentada' ? a.presentadaEl : null, p_registro: null,
  })
}
