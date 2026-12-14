// src/modules/conta/services/importarEmpresaService.ts
//
// A01 · Administración › «Importación empresa»: manda los .zip de ERP10 a conta-importar-empresa y
// devuelve el resultado de cada uno; y lee lo ya importado (conta_erp10_empresa_importada).
//
// A01b · Con progreso: cada lote (de un fichero) va en su llamada y la función cuenta cada paso según pasa (leyendo,
// dando de alta, asientos hechos de cuántos, el resultado), para que la pantalla mueva sus barras.
// IMP2 · Y por fases: cada fichero en varias llamadas (alta, asientos por trozos, libros, comprobación).
// IMP3 · Los libros, trozo a trozo; si una llamada no contesta, se repite una vez y, si no, el fichero queda parado en ese
// trozo, y «Importar» lo sigue desde ahí.
// IMP4 · Si la empresa ya está en el despacho, la función contesta «pregunta» sin escribir nada: el fichero se queda esperando
// la respuesta; con «Sí», se vuelve a llamar al alta con «existente» (el id de esa empresa) y sigue como siempre.

import { supabase } from '@/lib/supabase'
import { tabla } from '@/modules/conta/services/bd'
import { enLotes, leerEventos, type Paso, type Reanudar, type ResultadoFichero } from '@/modules/conta/administracion/progreso'
import { textoParado } from '../../../../supabase/functions/_shared/erp10Trozos.ts'

export type ResultadoImportacion = ResultadoFichero

const fin = (fichero: string, texto: string): Paso => ({ fichero, fase: 'fin', resultado: { fichero, ok: false, texto } })

/** Lo que ha dicho una llamada: el último «siguiente» o «parado», y si ha llegado al final. */
interface Respuesta { siguiente: Extract<Paso, { fase: 'siguiente' }> | null; parado: Extract<Paso, { fase: 'parado' }> | null; fin: boolean }

/**
 * Una llamada a la función: sus pasos, según llegan. IMP3: si la llamada se corta o no contesta (la función se ha caído), no
 * acaba el fichero: devuelve null y quien llama decide (repetir o pararse con su porqué).
 */
async function invocar(form: FormData, pasar: (p: Paso) => void): Promise<Respuesta | null> {
  const r: Respuesta = { siguiente: null, parado: null, fin: false }
  const ver = (p: Paso) => {
    if (p.fase === 'siguiente') { r.siguiente = p; return }
    if (p.fase === 'parado') r.parado = p
    if (p.fase === 'fin' || p.fase === 'pregunta') r.fin = true
    pasar(p)
  }
  const { data, error } = await supabase!.functions.invoke('conta-importar-empresa', { body: form })
  if (error) return null
  if (data instanceof Response && data.body) {
    const lector = data.body.getReader()
    const dec = new TextDecoder()
    let resto = ''
    try {
      for (;;) {
        const { value, done } = await lector.read()
        if (done) break
        const x = leerEventos(resto + dec.decode(value, { stream: true }))
        resto = x.resto
        x.pasos.forEach(ver)
      }
      leerEventos(resto + '\n\n').pasos.forEach(ver)
    } catch {
      return r.siguiente || r.parado || r.fin ? r : null
    }
  } else {
    for (const x of ((data as { resultados?: ResultadoImportacion[] } | null)?.resultados ?? [])) ver({ fichero: x.fichero, fase: 'fin', resultado: x })
  }
  return r.siguiente || r.parado || r.fin ? r : null
}

/**
 * IMP2 · Un fichero, por fases (alta · asientos · libros · fin): cada una en su llamada. IMP3 · Los libros, trozo a trozo
 * («libros» con «trozo»), cada uno en su llamada. Si una llamada no contesta (la función se ha caído), se repite UNA vez la misma
 * (lo ya traído no entra dos veces: la clave de ERP10); si vuelve a no contestar, el fichero queda PARADO en ese trozo con su
 * porqué. Devuelve lo que hay que mandar para seguir (o null si ha acabado). `desde`: seguir una que se paró.
 */
export async function importarFichero(accountId: string, f: File, alPaso: (p: Paso) => void, desde?: Reanudar | null): Promise<Reanudar | null> {
  let ultimoTrozo: { trozo: number; texto: string } | null = null
  const pasar = (p: Paso) => { if (p.fase === 'trozo') ultimoTrozo = { trozo: p.trozo, texto: p.texto }; alPaso(p) }
  /** Dónde se ha parado: el texto del trozo que se estaba trayendo (si llegó a decirlo) o su número. */
  const donde = (x: Reanudar): string | null => {
    const u = ultimoTrozo as { trozo: number; texto: string } | null
    if (x.fase === 'libros') return u && u.trozo === (x.trozo ?? 0) ? u.texto : `trozo ${(x.trozo ?? 0) + 1} de los libros`
    return x.fase === 'fin' ? 'Comprobando con el fichero' : x.fase === 'asientos' ? 'los asientos' : null
  }
  let pide: Reanudar | null = desde ?? { fase: 'alta' }
  for (let vueltas = 0; pide && vueltas < 2000; vueltas++) {
    const form = new FormData()
    form.append('account_id', accountId)
    form.append('progreso', '1')
    form.append('fase', pide.fase)
    if (pide.desde != null) form.append('desde', String(pide.desde))
    if (pide.trozo != null) form.append('trozo', String(pide.trozo))
    if (pide.estado != null) form.append('estado', JSON.stringify(pide.estado))
    if (pide.existente) form.append('existente', pide.existente)
    form.append('ficheros', f, f.name)
    const r = (await invocar(form, pasar)) ?? (await invocar(form, pasar))
    if (!r) {
      // Dos veces sin contestar: se para aquí. El alta todavía no ha dejado nada que seguir: se vuelve a empezar.
      if (pide.fase === 'alta') {
        alPaso(fin(f.name, 'Se ha parado al dar de alta la empresa (la función no ha contestado). Vuelve a importarla dentro de unos minutos: no se duplica nada.'))
        return null
      }
      alPaso({ fichero: f.name, fase: 'parado', texto: textoParado(donde(pide), 'la función no ha contestado'), reanudar: pide })
      return pide
    }
    if (r.fin) return null
    if (r.parado) return r.parado.reanudar
    // Lo siguiente ya no lleva «existente»: la empresa va en el estado (y el servidor la comprueba con su registro).
    pide = r.siguiente ? { fase: r.siguiente.siguiente, desde: r.siguiente.desde, trozo: r.siguiente.trozo, estado: r.siguiente.estado } : null
  }
  return null
}

/**
 * Todos, de uno en uno (con 300 empresas, ninguna llamada pasa del tiempo y un fallo no para las demás). IMP3 · `reanudar`: los
 * que se pararon, con lo que hay que mandar para seguir; devuelve los que siguen parados.
 */
export async function importarEmpresas(accountId: string, ficheros: File[], alPaso: (p: Paso) => void, reanudar: Readonly<Record<string, Reanudar>> = {}): Promise<Record<string, Reanudar>> {
  const parados: Record<string, Reanudar> = {}
  for (const lote of enLotes(ficheros, 1)) for (const f of lote) {
    const x = await importarFichero(accountId, f, alPaso, reanudar[f.name] ?? null)
    if (x) parados[f.name] = x
  }
  return parados
}

/** IMP4 · «Sí, traer sus libros»: el mismo fichero, desde el alta, a la empresa que ya está en el despacho. */
export function traerAEmpresaExistente(accountId: string, f: File, companyId: string, alPaso: (p: Paso) => void): Promise<Reanudar | null> {
  return importarFichero(accountId, f, alPaso, { fase: 'alta', existente: companyId })
}

export type Importada = { codigo: number; company_id: string | null; nombre: string; nif: string | null; aplicacion: string; estado: string; texto: string | null; creado_en: string }

export async function leerImportadas(accountId: string): Promise<Importada[]> {
  const { data, error } = await tabla('conta_erp10_empresa_importada').select('codigo, company_id, nombre, nif, aplicacion, estado, texto, creado_en')
    .eq('account_id', accountId).order('creado_en', { ascending: false }).limit(500)
  if (error) throw new Error(`No se ha podido leer lo importado: ${error.message}`)
  return (data ?? []) as Importada[]
}
