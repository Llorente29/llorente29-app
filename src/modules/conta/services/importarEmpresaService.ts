// src/modules/conta/services/importarEmpresaService.ts
//
// A01 · Administración › «Importación empresa»: manda los .zip de ERP10 a conta-importar-empresa y
// devuelve el resultado de cada uno; y lee lo ya importado (conta_erp10_empresa_importada).

import { supabase } from '@/lib/supabase'
import { tabla } from '@/modules/conta/services/bd'

export type ResultadoImportacion = { fichero: string; ok: boolean; texto: string; codigo?: number; empresa?: string; nif?: string; tipo?: string; company_id?: string }

/** De uno en uno por llamada: con 200 empresas, cada una tiene su respuesta y un fallo no para las demás. */
export async function importarEmpresas(accountId: string, ficheros: File[], alCadaUna: (r: ResultadoImportacion) => void): Promise<void> {
  for (const f of ficheros) {
    const form = new FormData()
    form.append('account_id', accountId)
    form.append('ficheros', f, f.name)
    const { data, error } = await supabase!.functions.invoke('conta-importar-empresa', { body: form })
    if (error) { alCadaUna({ fichero: f.name, ok: false, texto: `No se ha podido importar: ${error.message}` }); continue }
    const rs = ((data as { resultados?: ResultadoImportacion[] } | null)?.resultados ?? [])
    if (!rs.length) alCadaUna({ fichero: f.name, ok: false, texto: 'No ha contestado nada.' })
    rs.forEach(alCadaUna)
  }
}

export type Importada = { codigo: number; company_id: string | null; nombre: string; nif: string | null; aplicacion: string; estado: string; texto: string | null; creado_en: string }

export async function leerImportadas(accountId: string): Promise<Importada[]> {
  const { data, error } = await tabla('conta_erp10_empresa_importada').select('codigo, company_id, nombre, nif, aplicacion, estado, texto, creado_en')
    .eq('account_id', accountId).order('creado_en', { ascending: false }).limit(500)
  if (error) throw new Error(`No se ha podido leer lo importado: ${error.message}`)
  return (data ?? []) as Importada[]
}
