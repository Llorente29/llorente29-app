// src/modules/conta/crm/indicadores/api.ts
//
// IND0 · Lo que la pantalla de indicadores pide a la base (20261219T1215): una sola lectura, solo para el administrador
// del despacho. El coste de R0 llega como parámetro (la fase 0 no guarda nada en la base).
import { rpc } from '@/modules/conta/services/bd'
import type { Coste, Indicadores } from '@/modules/conta/crm/indicadores/modelo'

export const leerIndicadores = (cuenta: string, mes: string | null, coste: Coste) =>
  rpc<Indicadores>('conta_desp_indicadores', {
    p_account: cuenta, p_mes: mes, p_coste_personal: coste.personal, p_coste_estructura: coste.estructura, p_objetivo_margen: coste.objetivo,
  })
