// src/modules/conta/crm/clientes/ficha/resumen/apiResumen.ts
//
// FD17 · Lo que la caja «Resumen» pide a la base y a la función. Regla 40: conta_crm_ficha_resumen_leer y la función
// conta-crm-ficha-resumen se comprobaron contra 20261218T2315_fd17_ficha_resumen.sql y supabase/functions de esta rama.
//   · leerResumen(): mi último resumen de este cliente y la huella de ahora (sin IA: abrir la ficha no cuesta nada).
//   · resumirFicha(): lo pide a la IA (solo al pulsar «Resumir» o «Rehacer»).
import { supabase } from '@/lib/supabase'
import { hayBase, rpc } from '@/modules/conta/services/bd'
import type { LecturaResumen, ResumenGuardado } from '@/modules/conta/crm/clientes/ficha/resumen/modeloResumen'

export const leerResumen = (cuenta: string, partyId: string) =>
  rpc<LecturaResumen>('conta_crm_ficha_resumen_leer', { p_cuenta: cuenta, p_party: partyId })

export async function resumirFicha(cuenta: string, partyId: string): Promise<ResumenGuardado & { coste?: number }> {
  hayBase()
  const porDefecto = 'No se ha podido hacer el resumen.'
  const { data, error } = await supabase!.functions.invoke('conta-crm-ficha-resumen', { body: { cuenta, cliente: partyId } })
  if (error) {
    let texto = porDefecto
    try { const j = await (error as { context?: Response }).context?.json(); if (j?.texto) texto = j.texto } catch { /* el texto de siempre */ }
    throw new Error(texto)
  }
  const d = data as { ok?: boolean; texto?: string } & ResumenGuardado & { coste?: number }
  if (!d || d.ok === false) throw new Error(d?.texto ?? porDefecto)
  return d
}
