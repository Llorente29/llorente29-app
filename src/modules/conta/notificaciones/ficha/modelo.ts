// FIC1 · Qué notificaciones del buzón son de un cliente. Puro.
import { ordenar, pendiente, type Notificacion } from '../modelo'

/** Las de este cliente, en el orden del buzón, separadas en las que esperan algo y las cerradas. */
export function delCliente(filas: readonly Notificacion[], partyId: string): { pendientes: Notificacion[]; cerradas: Notificacion[] } {
  const suyas = ordenar(filas.filter((f) => f.party_id === partyId))
  return { pendientes: suyas.filter((f) => pendiente(f.estado)), cerradas: suyas.filter((f) => !pendiente(f.estado)) }
}
