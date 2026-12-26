// src/modules/conta/nexo/pedir/pedirClienteService.ts
//
// Sumied (26/12) · A quién se le pide «Pedírselo al cliente»: la ficha de Nexo de la empresa (conta_despacho_empresa) y a quién saldría el correo
// (conta_crm_documentos_cliente y conta_crm_respuesta_destino, la misma vara que el envío). Lo manda crm/documentosPedidos (RECL1): desde ahí se reclama solo y,
// si no llega, se crea la tarea. Todo con la cuenta (regla 9).

import { leerDocumentos } from '@/modules/conta/crm/clientes/ficha/apiDocumentos'
import { leerDestinoRespuesta } from '@/modules/conta/crm/tareas/api'
import { clienteDeLaEmpresa } from '@/modules/conta/services/fichaClienteService'

export type Destino =
  | { hay: true; party: string; registro: string; para: string }
  /** Por qué no se le puede escribir. `party`: su ficha, si la tiene, para arreglarlo allí. */
  | { hay: false; porque: 'sin_ficha' | 'sin_correo' | 'la_lleva_otro'; party: string | null }

export async function aQuienSeLePide(cuenta: string, companyId: string): Promise<Destino> {
  const party = (await clienteDeLaEmpresa(cuenta, companyId))?.party_id ?? null
  if (!party) return { hay: false, porque: 'sin_ficha', party: null }
  const { registro_id: registro } = await leerDocumentos(cuenta, party)
  if (!registro) return { hay: false, porque: 'sin_correo', party }
  const d = await leerDestinoRespuesta(registro)
  if (!d?.contacto) return { hay: false, porque: 'sin_correo', party }
  if (!d.puedes) return { hay: false, porque: 'la_lleva_otro', party }
  return { hay: true, party, registro, para: d.contacto }
}
