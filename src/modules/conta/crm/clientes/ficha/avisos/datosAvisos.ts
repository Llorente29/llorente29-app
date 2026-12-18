// src/modules/conta/crm/clientes/ficha/avisos/datosAvisos.ts
//
// FD9 · Lectura y escritura de los avisos de la ficha. Una sola llamada por ficha (conta_crm_ficha_avisos), sin cascada.
// Nombres comprobados contra pg_proc en la base local de staging el 18/12 (regla 40): conta_crm_ficha_avisos(uuid, uuid),
// conta_crm_ficha_aviso_descartar(uuid, uuid, text, text, text, text, jsonb), conta_crm_ficha_aviso_deshacer(uuid, uuid).
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { rpc } from '@/modules/conta/services/bd'
import type { AvisoPintado, RespuestaAvisos } from '@/modules/conta/crm/clientes/ficha/avisos/modeloAvisos'
import { resumenDe } from '@/modules/conta/crm/clientes/ficha/avisos/modeloAvisos'

export const claveAvisos = (cuenta: string, partyId: string) => ['crm', cuenta, 'ficha', partyId, 'avisos'] as const

export function useAvisosFicha(cuenta: string, partyId: string) {
  return useQuery({
    queryKey: claveAvisos(cuenta, partyId),
    staleTime: 60_000,
    queryFn: () => rpc<RespuestaAvisos>('conta_crm_ficha_avisos', { p_cuenta: cuenta, p_party: partyId }),
  })
}

export function useEscribirAvisos(cuenta: string, partyId: string) {
  const qc = useQueryClient()
  const releer = () => qc.invalidateQueries({ queryKey: claveAvisos(cuenta, partyId) })
  return {
    /** Devuelve la frase con contenido y el id del descarte (para deshacer). */
    async descartar(a: AvisoPintado, motivo: string): Promise<{ id: string; frase: string }> {
      const r = await rpc<{ id: string; frase: string }>('conta_crm_ficha_aviso_descartar', {
        p_cuenta: cuenta, p_party: partyId, p_aviso: a.avisoId, p_clave: a.clave, p_huella: a.huella, p_motivo: motivo.trim(), p_resumen: resumenDe(a),
      })
      await releer()
      return r
    },
    async deshacer(id: string): Promise<string> {
      const r = await rpc<{ frase: string }>('conta_crm_ficha_aviso_deshacer', { p_cuenta: cuenta, p_id: id })
      await releer()
      return r.frase
    },
  }
}
