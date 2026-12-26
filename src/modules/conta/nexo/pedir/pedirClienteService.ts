// src/modules/conta/nexo/pedir/pedirClienteService.ts
//
// Sumied (26/12) · A quién se le pide y el envío de «Pedírselo al cliente». Nada nuevo en la base: la ficha de Nexo de la
// empresa (conta_despacho_empresa), a quién saldría el correo (conta_crm_documentos_cliente y conta_crm_respuesta_destino, la
// misma vara que el envío), el correo de siempre (conta_crm_mandar_mensaje) y la tarea colgada del cliente
// (conta_crm_cliente_tarea). Todo con la cuenta (regla 9).

import { crearTareaDelCliente } from '@/modules/conta/crm/clientes/ficha/api'
import { leerDocumentos } from '@/modules/conta/crm/clientes/ficha/apiDocumentos'
import { mandarCorreo } from '@/modules/conta/crm/embudos/clientes/api'
import { leerDestinoRespuesta } from '@/modules/conta/crm/tareas/api'
import { deCampoFecha } from '@/modules/conta/crm/tareas/modelo'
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

export interface Peticion { asunto: string; texto: string; /** «2026-12-30», o vacío: sin recordatorio. */ recordar: string; tarea: string; yo: string | null }

/**
 * Manda el correo y deja la tarea para reclamarlo. Si la tarea falla, el correo ya ha salido: no se da por fallido (se
 * mandaría dos veces), se dice.
 */
export async function pedirAlCliente(cuenta: string, d: Extract<Destino, { hay: true }>, p: Peticion): Promise<{ tareaFallida: string | null }> {
  await mandarCorreo(d.registro, p.texto, p.asunto.trim())
  if (!p.recordar) return { tareaFallida: null }
  try {
    await crearTareaDelCliente(cuenta, d.party, {
      titulo: p.tarea, detalle: `Se le pidió por correo a ${d.para}.`, vence_at: deCampoFecha(p.recordar) ?? undefined, responsable_id: p.yo ?? undefined,
    })
    return { tareaFallida: null }
  } catch (e) {
    return { tareaFallida: e instanceof Error ? e.message : String(e) }
  }
}
