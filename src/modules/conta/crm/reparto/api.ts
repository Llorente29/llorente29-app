// src/modules/conta/crm/reparto/api.ts
//
// CRMREP · Lo que «Responsables de Bitrix24» pide a la base (20261217T2230). Solo quien cambia los ajustes del CRM; la
// base lo comprueba. Bitrix24 no se toca: todo sale de su copia.
<<<<<<< HEAD
import { supabase } from '@/lib/supabase'
import { hayBase, rpc } from '@/modules/conta/services/bd'
import type { AccesoNuevo, Diagnostico, PersonasReparto } from '@/modules/conta/crm/reparto/modelo'
=======
import { rpc } from '@/modules/conta/services/bd'
import type { Diagnostico } from '@/modules/conta/crm/reparto/modelo'
>>>>>>> origin/main

export const leerDiagnostico = (cuenta: string) => rpc<Diagnostico>('conta_crm_reparto_diagnostico', { p_cuenta: cuenta })
export const recalcular = (cuenta: string) => rpc<{ frase: string }>('conta_crm_reparto_recalcular', { p_cuenta: cuenta })
export const aceptarTodas = (cuenta: string) => rpc<{ frase: string }>('conta_crm_reparto_aceptar_todas', { p_cuenta: cuenta })
export const unirHilos = (cuenta: string) => rpc<{ frase: string }>('conta_crm_reparto_unir_hilos', { p_cuenta: cuenta })
<<<<<<< HEAD

// ── CRMREP B (20261217T2330) ─────────────────────────────────────────────────────────────────────────────────────

export const leerPersonas = (cuenta: string) => rpc<PersonasReparto>('conta_crm_reparto_personas', { p_cuenta: cuenta })
export const casar = (cuenta: string, bitrix: string, user: string) =>
  rpc<{ frase: string }>('conta_crm_reparto_casar', { p_cuenta: cuenta, p_bitrix: bitrix, p_user: user })
export const unirUsuarios = (cuenta: string, malo: string, bueno: string) =>
  rpc<{ frase: string }>('conta_crm_reparto_unir_usuarios', { p_cuenta: cuenta, p_malo: malo, p_bueno: bueno })
export const trasInvitar = (cuenta: string, user: string, bitrix: string, rol: string) =>
  rpc<{ persona: string }>('conta_crm_reparto_tras_invitar', { p_cuenta: cuenta, p_user: user, p_bitrix: bitrix, p_rol: rol })

export interface Invitado { user_id: string; nuevo: boolean; enviada: boolean; motivo: string | null; frase: string }

/** invitar-persona con rol «worker» y sus accesos (los guarda la función con el token de quien invita, antes del correo). */
export async function invitar(cuenta: string, correo: string, acceso: AccesoNuevo): Promise<Invitado> {
  hayBase()
  const { data, error } = await supabase!.functions.invoke('invitar-persona', {
    body: { correo, marca: 'sumied', cuentas: [{ account_id: cuenta, rol: 'worker', acceso }] },
  })
  if (error) {
    let motivo = error.message
    try { const j = await (error as { context?: Response }).context?.json(); if (j?.error) motivo = j.error } catch { /* el de siempre */ }
    throw new Error(motivo)
  }
  return data as Invitado
}
=======
>>>>>>> origin/main
