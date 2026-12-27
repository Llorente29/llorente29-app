// src/modules/conta/laboral/despachoPersonasService.ts
//
// LAB3a · Quién consta en las cuotas de gestión laboral (función lab_despacho_personas: solo lee). filas = null: esta cuenta o
// esta persona no tiene esa lista (no es un despacho, o no le toca): la pantalla no afirma nada sobre las cuotas.

import { supabase } from '@/lib/supabase'
import type { FilaPersona } from './despachoPersonas'

export async function leerPersonasDelDespacho(): Promise<{ filas: FilaPersona[] | null }> {
  if (!supabase) throw new Error('Sin conexión con la base.')
  const { data, error } = await supabase.rpc('lab_despacho_personas' as never)
  if (error) {
    if (error.code === '42501') return { filas: null }
    throw new Error(`No se han podido leer los trabajadores de las cuotas: ${error.message}`)
  }
  return { filas: (data ?? []) as unknown as FilaPersona[] }
}
