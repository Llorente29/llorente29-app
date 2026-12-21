// src/modules/conta/services/fichaClienteService.ts
//
// Sumied (21/12) · Lo que lee la sección «Contabilidad» de la ficha del cliente (fichaCliente/SeccionContabilidad.tsx): el
// camino entre la ficha del CRM y la empresa de contabilidad (conta_despacho_empresa, unidos en UC2) y lo de UNA empresa,
// con las mismas lecturas que Hoy (conta_pendientes, lo hecho desde ayer) y la Bandeja (leerBandeja). Nada nuevo en la base.
// Una parte que falla queda en null y la pantalla lo dice; no tira el resto.

import { mensaje, tabla } from '@/modules/conta/services/bd'
import { leerPendientes } from '@/modules/conta/services/cifrasService'
import { ayerEnMadrid, hechoDesdeAyer } from '@/modules/conta/services/inicioService'
import { leerBandeja } from '@/modules/conta/services/bandejaService'
import type { FilaDespacho, LeidoCliente } from '@/modules/conta/fichaCliente/contabilidadCliente'

/** De la ficha del CRM a su fila del despacho; null si no la tiene. */
export async function filaDelCliente(accountId: string, partyId: string): Promise<FilaDespacho | null> {
  const { data, error } = await tabla('conta_despacho_empresa').select('company_id').eq('account_id', accountId).eq('party_id', partyId).maybeSingle()
  if (error) throw new Error(mensaje('No se ha podido buscar su contabilidad', error))
  return data as FilaDespacho | null
}

/** De la empresa de contabilidad a su ficha del CRM; null si la empresa no está en la lista del despacho. */
export async function clienteDeLaEmpresa(accountId: string, companyId: string): Promise<{ party_id: string | null } | null> {
  const { data, error } = await tabla('conta_despacho_empresa').select('party_id').eq('account_id', accountId).eq('company_id', companyId).maybeSingle()
  if (error) throw new Error(mensaje('No se ha podido buscar su ficha', error))
  return data as { party_id: string | null } | null
}

export async function leerContabilidadCliente(accountId: string, e: { id: string; nombre: string }, hoy: string): Promise<LeidoCliente> {
  const [pendientes, hecho, bandeja] = await Promise.all([
    leerPendientes(e.id), // ya devuelve null si no puede
    hechoDesdeAyer(e.id, ayerEnMadrid(hoy)).catch((x: unknown) => { console.error(`[ficha del cliente] no se ha podido leer lo hecho en ${e.id}`, x); return null }),
    leerBandeja(accountId, [e], hoy).then((r) => r[0]),
  ])
  return { pendientes, hecho, bandeja }
}
