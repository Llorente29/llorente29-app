// src/modules/conta/services/importarEmpresaService.ts
//
// A01 · Administración › «Importación empresa»: manda los .zip de ERP10 a conta-importar-empresa y
// devuelve el resultado de cada uno; y lee lo ya importado (conta_erp10_empresa_importada).
//
// A01b · Con progreso: cada lote (de un fichero) va en su llamada y la función cuenta cada paso según pasa (leyendo,
// dando de alta, asientos hechos de cuántos, el resultado), para que la pantalla mueva sus barras.

import { supabase } from '@/lib/supabase'
import { tabla } from '@/modules/conta/services/bd'
import { enLotes, leerEventos, type Paso, type ResultadoFichero } from '@/modules/conta/administracion/progreso'

export type ResultadoImportacion = ResultadoFichero

const fin = (fichero: string, texto: string): Paso => ({ fichero, fase: 'fin', resultado: { fichero, ok: false, texto } })

/** Un lote: sus pasos, según llegan. Si la función contesta sin eventos (la de antes), sale el resultado al final. */
async function importarLote(accountId: string, lote: File[], alPaso: (p: Paso) => void): Promise<void> {
  const form = new FormData()
  form.append('account_id', accountId)
  form.append('progreso', '1')
  for (const f of lote) form.append('ficheros', f, f.name)
  const acabados = new Set<string>()
  const pasar = (p: Paso) => { if (p.fase === 'fin') acabados.add(p.fichero); alPaso(p) }
  const { data, error } = await supabase!.functions.invoke('conta-importar-empresa', { body: form })
  if (error) { lote.forEach((f) => pasar(fin(f.name, `No se ha podido importar: ${error.message}`))); return }
  if (data instanceof Response && data.body) {
    const lector = data.body.getReader()
    const dec = new TextDecoder()
    let resto = ''
    try {
      for (;;) {
        const { value, done } = await lector.read()
        if (done) break
        const r = leerEventos(resto + dec.decode(value, { stream: true }))
        resto = r.resto
        r.pasos.forEach(pasar)
      }
      leerEventos(resto + '\n\n').pasos.forEach(pasar)
    } catch (e) {
      lote.filter((f) => !acabados.has(f.name)).forEach((f) => pasar(fin(f.name, `Se ha cortado la conexión: mira en «ya importadas» si ha entrado (${e instanceof Error ? e.message : String(e)}).`)))
    }
  } else {
    for (const r of ((data as { resultados?: ResultadoImportacion[] } | null)?.resultados ?? [])) pasar({ fichero: r.fichero, fase: 'fin', resultado: r })
  }
  lote.filter((f) => !acabados.has(f.name)).forEach((f) => pasar(fin(f.name, 'No ha contestado nada: mira en «ya importadas» si ha entrado.')))
}

/** Todos, lote a lote (de uno en uno: con 200 empresas, ninguna llamada pasa del tiempo y un fallo no para las demás). */
export async function importarEmpresas(accountId: string, ficheros: File[], alPaso: (p: Paso) => void): Promise<void> {
  for (const lote of enLotes(ficheros, 1)) await importarLote(accountId, lote, alPaso)
}

export type Importada = { codigo: number; company_id: string | null; nombre: string; nif: string | null; aplicacion: string; estado: string; texto: string | null; creado_en: string }

export async function leerImportadas(accountId: string): Promise<Importada[]> {
  const { data, error } = await tabla('conta_erp10_empresa_importada').select('codigo, company_id, nombre, nif, aplicacion, estado, texto, creado_en')
    .eq('account_id', accountId).order('creado_en', { ascending: false }).limit(500)
  if (error) throw new Error(`No se ha podido leer lo importado: ${error.message}`)
  return (data ?? []) as Importada[]
}
