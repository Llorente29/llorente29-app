// src/modules/conta/crm/clientes/ficha/datosEstado.ts
//
// Lo que dice una persona de un cliente por confirmar (conta_crm_cliente_decidir): sigue, ya no, o deshacerlo (null).
import { rpc } from '@/modules/conta/services/bd'

export type DecisionEstado = 'sigue' | 'ya_no'
export type DecidirEstado = (que: DecisionEstado | null) => Promise<{ frase: string }>

export const decidirEstado = (cuenta: string, partyId: string, que: DecisionEstado | null) =>
  rpc<{ estado: string; frase: string }>('conta_crm_cliente_decidir', { p_cuenta: cuenta, p_party: partyId, p_decision: que })
