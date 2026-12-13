// src/modules/conta/services/importarEmpresaService.ts
//
// A01 · Administración › «Importación empresa»: manda los .zip de ERP10 a conta-importar-empresa y
// devuelve el resultado de cada uno; y lee lo ya importado (conta_erp10_empresa_importada).
//
// A01b · Con progreso: cada lote (de un fichero) va en su llamada y la función cuenta cada paso según pasa (leyendo,
// dando de alta, asientos hechos de cuántos, el resultado), para que la pantalla mueva sus barras.
// IMP2 · Y por fases: cada fichero en varias llamadas (alta, asientos por trozos, libros, comprobación).

import { supabase } from '@/lib/supabase'
import { tabla } from '@/modules/conta/services/bd'
import { enLotes, leerEventos, type Paso, type ResultadoFichero } from '@/modules/conta/administracion/progreso'

export type ResultadoImportacion = ResultadoFichero

const fin = (fichero: string, texto: string): Paso => ({ fichero, fase: 'fin', resultado: { fichero, ok: false, texto } })

/** Una llamada a la función: sus pasos, según llegan. Devuelve el último «siguiente» (lo que pide la llamada que viene). */
async function invocar(form: FormData, nombres: string[], pasar: (p: Paso) => void): Promise<Extract<Paso, { fase: 'siguiente' }> | null> {
  const visto: { siguiente: Extract<Paso, { fase: 'siguiente' }> | null } = { siguiente: null }
  const ver = (p: Paso) => { if (p.fase === 'siguiente') visto.siguiente = p; else pasar(p) }
  const { data, error } = await supabase!.functions.invoke('conta-importar-empresa', { body: form })
  if (error) { nombres.forEach((n) => pasar(fin(n, `No se ha podido importar: ${error.message}`))); return null }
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
        r.pasos.forEach(ver)
      }
      leerEventos(resto + '\n\n').pasos.forEach(ver)
    } catch (e) {
      nombres.forEach((n) => pasar(fin(n, `Se ha cortado la conexión: mira en «ya importadas» si ha entrado (${e instanceof Error ? e.message : String(e)}).`)))
      return null
    }
  } else {
    for (const r of ((data as { resultados?: ResultadoImportacion[] } | null)?.resultados ?? [])) ver({ fichero: r.fichero, fase: 'fin', resultado: r })
  }
  return visto.siguiente
}

/**
 * IMP2 · Un fichero, por fases (alta · asientos · libros · fin): cada una en su llamada, con su propio tope de la función
 * (un 546 en una empresa grande ya no se lleva la importación entera). La función dice en «siguiente» qué toca y con qué
 * estado; aquí solo se encadena. Si una llamada no dice nada (corte, error), el fichero acaba con su motivo.
 */
async function importarFichero(accountId: string, f: File, alPaso: (p: Paso) => void): Promise<void> {
  let acabado = false
  const pasar = (p: Paso) => { if (p.fase === 'fin') acabado = true; alPaso(p) }
  let pide: { fase: string; desde?: number; estado?: unknown } | null = { fase: 'alta' }
  for (let vueltas = 0; pide && !acabado && vueltas < 500; vueltas++) {
    const form = new FormData()
    form.append('account_id', accountId)
    form.append('progreso', '1')
    form.append('fase', pide.fase)
    if (pide.desde != null) form.append('desde', String(pide.desde))
    if (pide.estado != null) form.append('estado', JSON.stringify(pide.estado))
    form.append('ficheros', f, f.name)
    const s = await invocar(form, [f.name], pasar)
    pide = s ? { fase: s.siguiente, desde: s.desde, estado: s.estado } : null
  }
  if (!acabado) alPaso(fin(f.name, 'No ha contestado nada: mira en «ya importadas» si ha entrado.'))
}

/** Todos, de uno en uno (con 300 empresas, ninguna llamada pasa del tiempo y un fallo no para las demás). */
export async function importarEmpresas(accountId: string, ficheros: File[], alPaso: (p: Paso) => void): Promise<void> {
  for (const lote of enLotes(ficheros, 1)) for (const f of lote) await importarFichero(accountId, f, alPaso)
}

export type Importada = { codigo: number; company_id: string | null; nombre: string; nif: string | null; aplicacion: string; estado: string; texto: string | null; creado_en: string }

export async function leerImportadas(accountId: string): Promise<Importada[]> {
  const { data, error } = await tabla('conta_erp10_empresa_importada').select('codigo, company_id, nombre, nif, aplicacion, estado, texto, creado_en')
    .eq('account_id', accountId).order('creado_en', { ascending: false }).limit(500)
  if (error) throw new Error(`No se ha podido leer lo importado: ${error.message}`)
  return (data ?? []) as Importada[]
}
