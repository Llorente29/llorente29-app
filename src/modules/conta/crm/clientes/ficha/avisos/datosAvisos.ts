// src/modules/conta/crm/clientes/ficha/avisos/datosAvisos.ts
//
// FD9 · Lectura y escritura de los avisos de la ficha. Una sola llamada por ficha (conta_crm_ficha_avisos), sin cascada.
// Nombres comprobados contra pg_proc en la base local de staging el 18/12 (regla 40): conta_crm_ficha_avisos(uuid, uuid),
// conta_crm_ficha_aviso_descartar(uuid, uuid, text, text, text, text, jsonb), conta_crm_ficha_aviso_deshacer(uuid, uuid).
// Ficha v4 · PR 2 (19/12, base local de staging, regla 40): conta_crm_ficha_aviso_posponer(uuid, uuid, text, text, date, text,
// boolean, jsonb) y conta_crm_ficha_aviso_pospuesto_deshacer(uuid, uuid).
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { rpc } from '@/modules/conta/services/bd'
import type { AvisoPintado, RespuestaAvisos } from '@/modules/conta/crm/clientes/ficha/avisos/modeloAvisos'
import { resumenDe } from '@/modules/conta/crm/clientes/ficha/avisos/modeloAvisos'
import type { ItemAtencion } from '@/modules/conta/crm/clientes/ficha/v4/modeloAtencion'

export const claveAvisos = (cuenta: string, partyId: string) => ['crm', cuenta, 'ficha', partyId, 'avisos'] as const

/** `enabled`: la ficha v4 la siembra con conta_crm_ficha_primera (un solo viaje) y solo la lee aparte al descartar o sin ella. */
export function useAvisosFicha(cuenta: string, partyId: string, enabled = true) {
  return useQuery({
    queryKey: claveAvisos(cuenta, partyId),
    staleTime: 60_000,
    enabled: enabled && !!cuenta && !!partyId,
    queryFn: () => rpc<RespuestaAvisos>('conta_crm_ficha_avisos', { p_cuenta: cuenta, p_party: partyId }),
  })
}

export function useEscribirAvisos(cuenta: string, partyId: string) {
  const qc = useQueryClient()
  const releer = () => qc.invalidateQueries({ queryKey: claveAvisos(cuenta, partyId) })
  // Lo pospuesto viaja con la primera pantalla (conta_crm_ficha_primera): se relee esa, que es un solo viaje.
  const releerBase = () => Promise.all([releer(), qc.invalidateQueries({ queryKey: ['crm', cuenta, 'ficha360', partyId], exact: true })])
  return {
    /** Devuelve la frase con contenido y el id del descarte (para deshacer). */
    async descartar(a: AvisoPintado, motivo: string): Promise<{ id: string; frase: string }> {
      const r = await rpc<{ id: string; frase: string }>('conta_crm_ficha_aviso_descartar', {
        p_cuenta: cuenta, p_party: partyId, p_aviso: a.avisoId, p_clave: a.clave, p_huella: a.huella, p_motivo: motivo.trim(), p_resumen: resumenDe(a),
      })
      await releer()
      return r
    },
    /** Ficha v4 · «Posponer este aviso» (migración 20261219T1700): con motivo y fecha; lo urgente, 7 días como mucho. */
    async posponer(it: ItemAtencion, hasta: string, motivo: string): Promise<{ id: string; frase: string }> {
      const r = await rpc<{ id: string; frase: string }>('conta_crm_ficha_aviso_posponer', {
        p_cuenta: cuenta, p_party: partyId, p_aviso: it.avisoId, p_clave: it.clave, p_hasta: hasta, p_motivo: motivo.trim(),
        p_urgente: it.gravedad === 'urgente', p_resumen: { titulo: it.titulo },
      })
      await releerBase()
      return r
    },
    async deshacerPospuesto(id: string): Promise<string> {
      const r = await rpc<{ frase: string }>('conta_crm_ficha_aviso_pospuesto_deshacer', { p_cuenta: cuenta, p_id: id })
      await releerBase()
      return r.frase
    },
    async deshacer(id: string): Promise<string> {
      const r = await rpc<{ frase: string }>('conta_crm_ficha_aviso_deshacer', { p_cuenta: cuenta, p_id: id })
      await releer()
      return r.frase
    },
  }
}
