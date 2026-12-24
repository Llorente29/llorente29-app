// src/modules/conta/renta/anterior/api.ts
//
// REN5 · Leer los ficheros en el navegador (el PDF no sale de aquí), preguntar de quién es cada renta y guardarlas: funciones
// conta_renta_anterior_* de 20261224T0915_k3xvyw_ren5_renta_anterior.sql. No manda nada a nadie.
import { paginasTexto, type PdfJsTexto } from '@/modules/conta/estimacion/justificante130'
import { pdfjs } from '@/modules/conta/plan/leerFicheros'
import { rpc, tabla } from '@/modules/conta/services/bd'
import { leerLote, type Cargadas, type Mirada, type NoLeido } from './lote'
import { leerModelo100, sinRepetir, type CasaAnterior, type RentaAnterior } from './modelo100'

const TROZO = 100

export async function leerFicheros(fs: readonly File[], alAvanzar: (n: number) => void): Promise<{ rentas: RentaAnterior[]; malos: NoLeido[] }> {
  const rentas: RentaAnterior[] = [], malos: NoLeido[] = []
  for (const [k, f] of fs.entries()) {
    try {
      if (/\.json$/i.test(f.name)) rentas.push(...leerLote(await f.text()))
      else if (/\.pdf$/i.test(f.name)) {
        const pdf = await pdfjs() as unknown as PdfJsTexto
        const paginas = await paginasTexto(pdf, await f.arrayBuffer()).catch((x: unknown) => { throw new Error('El PDF está dañado o lleva contraseña.', { cause: x }) })
        rentas.push(leerModelo100(paginas.map((p) => p.trozos.map((t) => t.str))))
      } else throw new Error('No es un PDF.')
    } catch (x) { malos.push({ fichero: f.name, porque: x instanceof Error ? x.message : String(x) }) }
    alAvanzar(k + 1)
  }
  return { rentas: sinRepetir(rentas), malos }
}

export async function mirar(cuenta: string, ejercicio: number, nifs: readonly string[]): Promise<Mirada[]> {
  const l: Mirada[] = []
  for (let k = 0; k < nifs.length; k += 1000) l.push(...(await rpc<Mirada[] | null>('conta_renta_anterior_mirar', { p_cuenta: cuenta, p_ejercicio: ejercicio, p_nifs: nifs.slice(k, k + 1000) }) ?? []))
  return l
}

/** De cien en cien. Si un trozo falla, lo anterior queda guardado y el error lo dice: repetir no duplica. */
export async function cargar(cuenta: string, rentas: readonly RentaAnterior[]): Promise<Cargadas> {
  const t: Cargadas = { nuevas: 0, sustituidas: 0, rellenadas: 0 }
  for (let k = 0; k < rentas.length; k += TROZO) {
    try {
      const r = await rpc<Cargadas>('conta_renta_anterior_cargar', { p_cuenta: cuenta, p_rentas: rentas.slice(k, k + TROZO) })
      t.nuevas += r.nuevas; t.sustituidas += r.sustituidas; t.rellenadas += r.rellenadas
    } catch (x) {
      const m = x instanceof Error ? x.message : String(x)
      throw new Error(k ? `${m} Las ${k.toLocaleString('es-ES')} primeras sí están guardadas; puedes repetir sin que se dupliquen.` : m, { cause: x })
    }
  }
  return t
}

/** Las casas de su renta de ese ejercicio. Null: no está en Sumied (o el cliente no tiene NIF). */
export async function leerCasas(cuenta: string, cliente: string, ejercicio: number): Promise<CasaAnterior[] | null> {
  const p = await tabla('party').select('tax_id').eq('account_id', cuenta).eq('id', cliente).maybeSingle()
  if (p.error) throw new Error(`El cliente: ${p.error.message}`)
  const nif = String((p.data as { tax_id?: string | null } | null)?.tax_id ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (!nif) return null
  const r = await tabla('conta_renta_anterior').select('datos').eq('account_id', cuenta).eq('nif', nif).eq('ejercicio', ejercicio).maybeSingle()
  if (r.error) throw new Error(`Su renta de ${ejercicio}: ${r.error.message}`)
  return r.data ? ((r.data as { datos: { casas?: CasaAnterior[] } }).datos.casas ?? []) : null
}
