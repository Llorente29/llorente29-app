// src/modules/conta/crm/clientes/ficha/modeloArreglos.ts
//
// CB3 · Los arreglos de un clic del cobro: el modelo PURO (sin red ni React). De una comprobación fallida de CB1 (conta_cobro_comprobar)
// sale qué botones se ofrecen, con qué texto, y qué función de la base ejecuta cada uno. La misma lista sirve a «Así se le cobra» y a
// «Revisar el cobro» (regla 31: una sola vara). Un arreglo que no tiene lo que necesita (una propuesta única, un correo) no se ofrece.
import type { Comprobacion, FichaCobro } from '@/modules/conta/crm/clientes/ficha/modeloAsiSeCobra'

export type IdArreglo = 'pasar' | 'facturar_aqui' | 'aceptar_pagador' | 'correo_gc' | 'tipo_sociedad' | 'tipo_autonomo' | 'tipo_particular'

export interface Arreglo {
  id: IdArreglo
  /** El texto del botón. */
  texto: string
  /** Pide un motivo antes de hacerlo (se escribe en la propia fila, sin ventanas del navegador). */
  pideMotivo?: boolean
  /** Lo que se hace en la base: función y argumentos (sin empresa, ficha ni mes, que pone quien llama). */
  rpc: string
  extra?: Record<string, unknown>
}

const MOTIVO_MIN = 3
export const motivoValido = (m: string): boolean => m.trim().length >= MOTIVO_MIN

/** Los arreglos de un clic de una comprobación. Vacío si no tiene (se arregla en la ficha, a mano). */
export function arreglosDe(f: Pick<FichaCobro, 'pagador' | 'tipo'>, c: Pick<Comprobacion, 'ok' | 'accion'>): Arreglo[] {
  if (c.ok || !c.accion) return []
  const pag = f.pagador
  switch (c.accion) {
    case 'pasar_al_pagador': {
      const a = pag?.ficha_nombre
      return [
        { id: 'pasar', texto: a ? `Pasar las cuotas a ${a}` : 'Pasar las cuotas a la ficha del pagador', rpc: 'conta_cobro_pasar_al_pagador' },
        { id: 'facturar_aqui', texto: 'Facturar a esta ficha igualmente', pideMotivo: true, rpc: 'conta_cobro_facturar_aqui' },
      ]
    }
    case 'aceptar_pagador':
      return pag?.propuesta_party
        ? [{ id: 'aceptar_pagador', texto: pag.propuesta_nombre ? `Aceptar a ${pag.propuesta_nombre} como pagador` : 'Aceptar el pagador propuesto', rpc: 'conta_cobro_aceptar_pagador' }]
        : []
    case 'usar_correo_gc':
      return [{ id: 'correo_gc', texto: 'Usar el correo de GoCardless', rpc: 'conta_cobro_usar_correo_gc' }]
    case 'tipo_cliente':
      // El NIF de sociedad lo dice solo; si no, la persona elige entre autónomo y particular.
      return f.tipo === 'company'
        ? [{ id: 'tipo_sociedad', texto: 'Poner sociedad (por su NIF)', rpc: 'conta_cobro_tipo_cliente' }]
        : [
            { id: 'tipo_autonomo', texto: 'Es autónomo', rpc: 'conta_cobro_tipo_cliente', extra: { p_tipo: 'self_employed' } },
            { id: 'tipo_particular', texto: 'Es particular', rpc: 'conta_cobro_tipo_cliente', extra: { p_tipo: 'person' } },
          ]
    default:
      return []
  }
}

/** Los argumentos de la función de la base para un arreglo. «Facturar aquí» lleva su motivo; el tipo por NIF no lleva tipo. */
export function argumentosDe(a: Arreglo, empresa: string, partyId: string, mes: string, motivo?: string): Record<string, unknown> {
  if (a.rpc === 'conta_cobro_tipo_cliente') return { p_company: empresa, p_party: partyId, ...(a.extra ?? {}) }
  if (a.rpc === 'conta_cobro_facturar_aqui') return { p_company: empresa, p_party: partyId, p_mes: mes, p_motivo: (motivo ?? '').trim() }
  return { p_company: empresa, p_party: partyId, p_mes: mes }
}
