// src/modules/conta/estimacion/pdfDeErp10.ts
//
// ALT4b · El PDF que un documento traído de ERP10 tiene allí (cola conta_estimacion_erp10_pdf, la baja conta-erp10-pdf): dónde está
// guardado, o en qué va. La pantalla lo enseña si el documento no tiene otro PDF (el de Facturación o el de Compras).
import { mensaje, tabla } from '@/modules/conta/services/bd'

export type EstadoPdfErp10 = 'pendiente' | 'guardado' | 'sin_pdf' | 'fallo'
export type PdfDeErp10 = { estado: EstadoPdfErp10; ruta: string | null; motivo: string | null }

export async function leerPdfDeErp10(accountId: string, companyId: string, documentoId: string): Promise<PdfDeErp10 | null> {
  const { data, error } = await tabla('conta_estimacion_erp10_pdf').select('estado, storage_path, ultimo_error')
    .eq('account_id', accountId).eq('company_id', companyId).eq('documento_id', documentoId).limit(1)
  if (error) throw new Error(mensaje('No se ha podido leer el PDF de ERP10', error))
  const f = data?.[0] as { estado: EstadoPdfErp10; storage_path: string | null; ultimo_error: string | null } | undefined
  return f ? { estado: f.estado, ruta: f.storage_path, motivo: f.ultimo_error } : null
}

/** Lo que dice la pantalla cuando el documento traído no tiene PDF a la vista (regla 8: con contenido). */
export function fraseSinPdfErp10(p: PdfDeErp10 | null | undefined): string {
  if (!p || p.estado === 'pendiente') return 'Bajando el PDF de ERP10… vuelve en unos minutos.'
  if (p.estado === 'sin_pdf') return 'ERP10 no tiene PDF de este documento.'
  if (p.estado === 'fallo') return `ERP10 no ha dado el PDF tras varios intentos${p.motivo ? ` (${p.motivo})` : ''}: puede que no lo tenga.`
  return 'No se ha podido abrir el PDF guardado: recarga la pantalla.'
}
