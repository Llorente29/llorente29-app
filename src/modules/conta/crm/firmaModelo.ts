// src/modules/conta/crm/firmaModelo.ts
//
// CRM P2 · La firma del despacho en los correos de la bandeja, con el nombre de quien escribe
// (tests/unit/modules/conta/crm/firmaModelo.test.ts). Sin pintar nada: la plantilla con {nombre} y {cargo} cambiados
// por los de quien escribe, el texto que sale con la firma debajo (detrás de «-- », como Gmail en texto plano) y lo que
// impide guardarla (lo mismo que dice la base en conta_crm_canal_firma_guardar).

export { firmaDe, pintarFirma } from '../../../../supabase/functions/_shared/crm/firma.ts'

/** Lo que devuelve conta_crm_canal_firma_leer. */
export interface Firma {
  texto: string; activa: boolean; actualizado_at: string | null
  /** Quien mira puede «Cambiar ajustes» del CRM. */
  puedo: boolean
  /** El nombre y el cargo de quien mira en el equipo del CRM. */
  nombre: string | null; cargo: string | null
}

export const MAX_FIRMA = 1000
/** El separador de firma del correo en texto plano (guion, guion, espacio). */
export const SEPARADOR = '-- '
export const EJEMPLO_FIRMA = '{nombre}\n{cargo}\nDespacho · 900 000 000 · www.ejemplo.es'

/** El texto que sale: lo escrito, una línea en blanco, «-- » y la firma. Sin firma, lo escrito tal cual. */
export function conFirma(texto: string, firma: string | null): string {
  const cuerpo = texto.replace(/\s+$/, '')
  if (!firma) return cuerpo
  if (cuerpo.endsWith(firma)) return cuerpo
  return `${cuerpo}\n\n${SEPARADOR}\n${firma}`
}

/** Por qué no se puede guardar (null si se puede). */
export function errorFirma(texto: string, activa: boolean): string | null {
  const t = texto.trim()
  if (t.length > MAX_FIRMA) return `La firma es demasiado larga: como mucho 1.000 caracteres (lleva ${t.length}).`
  if (activa && !t) return 'Escribe la firma antes de ponerla.'
  return null
}
