// src/modules/conta/gestoria/a19/datos.ts
//
// A19 · Lo que lee «El mes»: una sola llamada, conta_lista_del_mes (20261203T0500), que solo lee. Los recibos los pone al
// día la lectura de GoCardless (conta_recibos_control_igualar): la pantalla no escribe nada.

import { rpc } from '@/modules/conta/services/bd'
import { leerLista, type ListaLeida } from './modelo'

export async function leerListaDelMes(empresa: string, mes: string): Promise<ListaLeida> {
  return leerLista(await rpc<unknown>('conta_lista_del_mes', { p_company: empresa, p_mes: mes }))
}
