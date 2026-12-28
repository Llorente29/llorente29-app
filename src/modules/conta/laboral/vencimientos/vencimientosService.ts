// src/modules/conta/laboral/vencimientos/vencimientosService.ts
//
// LAB9a · Lee y marca los vencimientos (funciones lab_vencimientos y lab_vencimiento_marcar).
// null: esta cuenta o esta persona no tiene esa lista (o la base aún no la tiene).

import { supabase } from '@/lib/supabase'
import type { Lista } from './vencimientos'

/** `hasta`: para mirar más allá de 60 días (la base llega como mucho a un año). */
export async function leerVencimientos(hasta?: string): Promise<Lista | null> {
  if (!supabase) throw new Error('Sin conexión con la base.')
  const { data, error } = await supabase.rpc('lab_vencimientos' as never, (hasta ? { p_hasta: hasta } : {}) as never)
  if (error) {
    if (error.code === '42501' || error.code === 'PGRST202') return null
    throw new Error(`No se han podido leer los vencimientos: ${error.message}`)
  }
  return data as unknown as Lista
}

export async function marcarVisto(clave: string, fecha: string, nota: string, visto: boolean): Promise<void> {
  if (!supabase) throw new Error('Sin conexión con la base.')
  const { error } = await supabase.rpc('lab_vencimiento_marcar' as never, { p_clave: clave, p_fecha: fecha, p_nota: nota, p_visto: visto } as never)
  if (error) throw new Error(error.code === '42501' ? 'No tienes permiso para marcarlo.' : error.message.includes('VENCIMIENTO_CAMBIADO') ? 'La fecha ha cambiado mientras la mirabas. Vuelve a cargar la lista.' : `No se ha podido guardar: ${error.message}`)
}
