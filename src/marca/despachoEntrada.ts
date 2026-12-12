// src/marca/despachoEntrada.ts
// Usuarios y entrada (05/12): de qué despacho es esta entrada. La dirección (qbo.sumied.com) manda; en app.sumied.com, el
// último recordado en este ordenador, si vale.
import { direccionDeHost, normalizarDireccion, porQueNoValeLaDireccion } from '../../supabase/functions/_shared/despacho.ts'

export const CLAVE_DESPACHO_RECORDADO = 'sumied.despacho'

/** El despacho de esta entrada: el de la dirección; si no, el recordado en este ordenador. */
export function despachoDeEstaEntrada(host: string, recordado: string | null): { direccion: string | null; fija: boolean } {
  const porHost = direccionDeHost(host)
  if (porHost) return { direccion: porHost, fija: true }
  const r = recordado ? normalizarDireccion(recordado) : null
  return { direccion: r && !porQueNoValeLaDireccion(r) ? r : null, fija: false }
}

/** El recordado en este ordenador (sin almacenamiento, ninguno). */
export function despachoRecordado(): string | null {
  try { return window.localStorage.getItem(CLAVE_DESPACHO_RECORDADO) } catch { return null }
}
