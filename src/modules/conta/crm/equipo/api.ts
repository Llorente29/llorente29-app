// src/modules/conta/crm/equipo/api.ts
//
// CRM08 · El equipo, con la foto de cada persona firmada para una hora (el bucket conta-crm es privado; la política
// conta_crm_equipo_leer deja leer <cuenta>/equipo/ a quien es de la cuenta).
import { supabase } from '@/lib/supabase'
import { hayBase, rpc } from '@/modules/conta/services/bd'
import type { FilaEquipo, PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'

const BUCKET = 'conta-crm'
const UNA_HORA = 3600

export async function leerEquipo(cuenta: string): Promise<PersonaEquipo[]> {
  const filas = (await rpc<FilaEquipo[]>('conta_crm_equipo', { p_cuenta: cuenta })) ?? []
  const rutas = filas.map((f) => f.foto_ruta).filter((r): r is string => !!r)
  const firmadas = new Map<string, string>()
  if (rutas.length) {
    hayBase()
    // Una foto que no se puede firmar no para la pantalla: sale con sus iniciales.
    const { data } = await supabase!.storage.from(BUCKET).createSignedUrls(rutas, UNA_HORA)
    for (const d of data ?? []) if (d.path && d.signedUrl) firmadas.set(d.path, d.signedUrl)
  }
  return filas.map((f) => ({ ...f, foto: f.foto_ruta ? firmadas.get(f.foto_ruta) ?? null : null }))
}
