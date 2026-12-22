// QF1 · La lectura de la bandeja «Listo para facturar» (conta-qbo-listo-facturar). Solo lee.
import { supabase } from '@/lib/supabase'
import type { ItemListo, ResumenListo } from '../../../../../supabase/functions/_shared/f3/listoFacturar'

export interface RespuestaListo { resumen: ResumenListo; items: ItemListo[] }

export async function leerListoFacturar(company: string, mes: string): Promise<RespuestaListo> {
  if (!supabase) throw new Error('Sin conexión con la base.')
  const { data, error } = await supabase.functions.invoke('conta-qbo-listo-facturar', { body: { company_id: company, mes } })
  if (error) {
    const ctx = (error as { context?: Response }).context
    const cuerpo = ctx && typeof ctx.json === 'function' ? await ctx.clone().json().catch(() => null) as { error?: string } | null : null
    throw new Error(cuerpo?.error ?? `No se ha podido comprobar: ${error.message}`)
  }
  return data as RespuestaListo
}
