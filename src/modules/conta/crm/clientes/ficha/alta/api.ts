// src/modules/conta/crm/clientes/ficha/alta/api.ts
//
// El alta del cliente ganado: lo que lee y escribe su ficha. Funciones y almacén, de 20261226T2100_3b4gtr_alta_del_cliente_ganado.sql (regla 40).
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { hayBase, rpc } from '@/modules/conta/services/bd'
import type { Alta, Comprobacion, Riesgo } from './modelo'

const ALMACEN = 'conta-identificacion'

export const useAltas = (cuenta: string, party: string) =>
  useQuery({ queryKey: ['crm', cuenta, 'alta', party], staleTime: 60_000, queryFn: () => rpc<Alta[]>('conta_alta_de_cliente', { p_cuenta: cuenta, p_party: party }) })

/** Un documento, con una dirección que dura cinco minutos. Queda apuntado quién lo ha abierto. */
export async function abrirPapel(id: string, ruta: string): Promise<string> {
  hayBase()
  await rpc<void>('conta_alta_papel_visto', { p_papel: id })
  const { data, error } = await supabase!.storage.from(ALMACEN).createSignedUrl(ruta, 300)
  if (error || !data) throw new Error('No se ha podido abrir el documento. Inténtalo de nuevo.')
  return data.signedUrl
}
export const comprobar = (alta: string, cual: Comprobacion, resultado: string) => rpc<void>('conta_alta_comprobar', { p_alta: alta, p_cual: cual, p_resultado: resultado })
type Decision = { que: 'identificar'; datos: { riesgo: Riesgo; porque: string; revisar_el: string } } | { que: 'pedir'; datos: { que: string } } | { que: 'no_seguir'; datos: { porque: string } }
export const decidir = (alta: string, d: Decision) => rpc<{ frase: string }>('conta_alta_decidir', { p_alta: alta, p_que: d.que, p_datos: d.datos })
/** `aMano`: no la pone Sumied, dice que ya la ha puesto una persona en «Su tarifa». */
export const ponerCuota = (alta: string, aMano = false) => rpc<{ frase: string }>('conta_alta_cuota', { p_alta: alta, p_a_mano: aMano })
export const enlaceNuevo = (alta: string) => rpc<string>('conta_alta_enlace_nuevo', { p_alta: alta })
