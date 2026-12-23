// supabase/functions/_shared/crm/firma.ts
//
// CRM P2 · La firma del despacho, pintada con el nombre y el cargo de quien escribe. Puro: la usan la bandeja (firmaModelo.ts) y
// el correo de cobro pendiente que prepara la IA (IAN2), para que las dos firmen igual.

export interface DatosFirma { texto: string; activa: boolean; nombre: string | null; cargo: string | null }

const NOMBRE = /\{\s*nombre\s*\}/gi
const CARGO = /\{\s*cargo\s*\}/gi

/**
 * La plantilla con los datos de quien escribe. Una línea que solo tenía un dato que esa persona no tiene (por ejemplo
 * {cargo} sin cargo) desaparece, en vez de dejar un hueco.
 */
export function pintarFirma(plantilla: string, nombre: string | null, cargo: string | null): string {
  const lineas: string[] = []
  for (const l of plantilla.replace(/\r\n?/g, '\n').split('\n')) {
    const tenia = /\S/.test(l)
    const pintada = l.replace(NOMBRE, nombre?.trim() ?? '').replace(CARGO, cargo?.trim() ?? '').replace(/\s+$/, '')
    if (tenia && !/\S/.test(pintada)) continue
    lineas.push(pintada)
  }
  return lineas.join('\n').replace(/^\n+|\n+$/g, '')
}

/** La firma de quien escribe, lista para poner debajo; null si el despacho no tiene firma puesta. */
export function firmaDe(f: DatosFirma | null | undefined): string | null {
  if (!f || !f.activa || !f.texto.trim()) return null
  return pintarFirma(f.texto, f.nombre, f.cargo) || null
}
