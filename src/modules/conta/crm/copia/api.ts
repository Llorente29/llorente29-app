// src/modules/conta/crm/copia/api.ts
//
// CRM05 · Lo que «Estado de la copia» pide a la base (20261211T1915). Solo un administrador del CRM.
import { rpc } from '@/modules/conta/services/bd'
import type { EstadoCopia } from '@/modules/conta/crm/copia/modelo'

export const leerEstado = (cuenta: string) => rpc<EstadoCopia>('conta_crm_bitrix_estado', { p_cuenta: cuenta })
export const encender = (cuenta: string, encendida: boolean) =>
  rpc<{ frase: string }>('conta_crm_bitrix_encender', { p_cuenta: cuenta, p_encendida: encendida })
export const ponerseAlDia = (cuenta: string) => rpc<{ frase: string }>('conta_crm_bitrix_ahora', { p_cuenta: cuenta })
