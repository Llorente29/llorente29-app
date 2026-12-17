// src/modules/conta/crm/reparto/api.ts
//
// CRMREP · Lo que «Responsables de Bitrix24» pide a la base (20261217T2230). Solo quien cambia los ajustes del CRM; la
// base lo comprueba. Bitrix24 no se toca: todo sale de su copia.
import { rpc } from '@/modules/conta/services/bd'
import type { Diagnostico } from '@/modules/conta/crm/reparto/modelo'

export const leerDiagnostico = (cuenta: string) => rpc<Diagnostico>('conta_crm_reparto_diagnostico', { p_cuenta: cuenta })
export const recalcular = (cuenta: string) => rpc<{ frase: string }>('conta_crm_reparto_recalcular', { p_cuenta: cuenta })
export const aceptarTodas = (cuenta: string) => rpc<{ frase: string }>('conta_crm_reparto_aceptar_todas', { p_cuenta: cuenta })
export const unirHilos = (cuenta: string) => rpc<{ frase: string }>('conta_crm_reparto_unir_hilos', { p_cuenta: cuenta })
