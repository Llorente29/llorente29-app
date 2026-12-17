// FD11 · Lectura de los trámites (SOLO LECTURA; Bitrix24 no se toca y no se escribe nada). Tablas y columnas comprobadas contra
// supabase/migrations/20261210T1830_crm01_nucleo.sql (regla 40): conta_crm_registro (id, account_id, embudo_id, paso_id,
// responsable_id), conta_crm_paso (id, account_id, embudo_id, nombre, orden, dias_max, cierre, archivado_at). Todo filtrado por account_id (regla 9).
import { tabla } from '@/modules/conta/services/bd'
import type { ExtraRegistro, PasoEmbudo } from '@/modules/conta/crm/clientes/ficha/modeloTramites'

const TROZO = 100
const trozos = <T,>(l: readonly T[], n: number): T[][] => { const r: T[][] = []; for (let i = 0; i < l.length; i += n) r.push(l.slice(i, i + n)); return r }
function filas<T>(r: { data: unknown; error: { message: string } | null }, que: string): T[] {
  if (r.error) throw new Error(`No se ha podido leer ${que}: ${r.error.message}`)
  return (r.data as T[] | null) ?? []
}

export async function leerPasosTramites(cuenta: string, registroIds: readonly string[]): Promise<{ extra: ExtraRegistro[]; pasos: PasoEmbudo[] }> {
  if (!registroIds.length) return { extra: [], pasos: [] }
  const e = await Promise.all(trozos(registroIds, TROZO).map((t) => tabla('conta_crm_registro').select('id, embudo_id, paso_id, responsable_id').eq('account_id', cuenta).in('id', t)))
  const extra = e.flatMap((r) => filas<ExtraRegistro>(r, 'sus trámites'))
  const embudos = [...new Set(extra.map((x) => x.embudo_id).filter((x): x is string => !!x))]
  if (!embudos.length) return { extra, pasos: [] }
  const p = await tabla('conta_crm_paso').select('id, embudo_id, nombre, orden, dias_max, cierre, archivado_at').eq('account_id', cuenta).in('embudo_id', embudos).limit(1000)
  return { extra, pasos: filas<PasoEmbudo>(p, 'los pasos de sus embudos') }
}
