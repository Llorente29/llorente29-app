// src/modules/conta/laboral/cno/cnoService.ts
//
// CNO1 · Lee la plantilla y confirma un código (lab_cno_lista y lab_cno_confirmar).
// null: esta cuenta o esta persona no tiene esa lista (o la base aún no la tiene).

import { supabase } from '@/lib/supabase'
import type { ListaCno } from './cno'

export async function leerCno(): Promise<ListaCno | null> {
  if (!supabase) throw new Error('Sin conexión con la base.')
  const { data, error } = await supabase.rpc('lab_cno_lista' as never)
  if (error) {
    if (error.code === '42501' || error.code === 'PGRST202') return null
    throw new Error(`No se ha podido leer la plantilla: ${error.message}`)
  }
  return data as unknown as ListaCno
}

export async function confirmarCno(employeeId: string, cno: string, antes: string | null): Promise<void> {
  if (!supabase) throw new Error('Sin conexión con la base.')
  const { error } = await supabase.rpc('lab_cno_confirmar' as never, { p_employee_id: employeeId, p_cno: cno, p_antes: antes } as never)
  if (error) throw new Error(error.code === '42501' ? 'No tienes permiso para cambiarlo.' : error.message.includes('CNO_CAMBIADO') ? 'El código ha cambiado mientras lo mirabas. Vuelve a cargar la lista.' : `No se ha podido guardar: ${error.message}`)
}
