// supabase/functions/conta-presentados-correo/correo.ts
//
// T130 · Lo puro de la traída de los 130 presentados desde el correo del despacho: qué se busca, qué adjuntos se leen y cómo se entrega lo leído.

import { documentos130, JustificanteNoLeido, leerJustificante130, type Justificante130, type PaginaTexto } from '../_shared/estimacion/justificante130.ts'
import { direcciones } from '../conta-crm-correo-gmail/correo.ts'
import { CASILLAS_130 } from '../_shared/estimacion/modelo130.ts'

/** Dominios que usa cualquiera: ahí «el despacho» es solo esa dirección, no todo el dominio. */
const DE_CUALQUIERA = /^(gmail|googlemail|hotmail|outlook|live|yahoo|icloud)\./i

/** De quién valen los correos: del despacho, por el dominio de su propio buzón. Un PDF que mande un tercero no prueba nada. */
export function remitenteDelDespacho(buzon: string): string {
  const d = buzon.toLowerCase().split('@')[1] ?? ''
  return !d || DE_CUALQUIERA.test(d) ? buzon.toLowerCase() : d
}
/** ¿Lo manda el despacho? Gmail busca por trozos («from:»), así que se vuelve a mirar en el correo: una sola dirección, y suya. */
export function loMandaElDespacho(de: string | null, buzon: string): boolean {
  const d = direcciones(de?.replace(/^.*</s, '') ?? null), suyo = remitenteDelDespacho(buzon)
  return d.length === 1 && (suyo.includes('@') ? d[0] === suyo : d[0].endsWith(`@${suyo}`))
}

/** Las búsquedas en Gmail: el resumen que el despacho manda cada trimestre, y los sueltos que llevan el 130 en el nombre del fichero o en el correo. */
export function busquedas(desde: string, buzon: string): string[] {
  const fin = `from:${remitenteDelDespacho(buzon)} after:${desde.replace(/-/g, '/')}`
  return [`subject:"Resumen de declaraciones" has:attachment ${fin}`, `filename:130 ${fin}`, `filename:M130 ${fin}`, `"modelo 130" has:attachment ${fin}`]
}

export interface AdjuntoMin { id: string; nombre: string; tipo: string; tamano: number }
/** Gmail cuenta el adjunto en base64url; un PDF mayor no es un justificante. */
export const TOPE_ADJUNTO = 8_000_000
/** Si ninguno tiene nombre de justificante, como mucho estos. */
export const TOPE_SUELTOS = 6

const esPdf = (a: AdjuntoMin) => /\.pdf$/i.test(a.nombre) && a.tamano <= TOPE_ADJUNTO

/** Primero, el resumen de declaraciones y los que dicen 130. Los demás solo se miran si esos no traen ninguno. */
export function elegirAdjuntos<T extends AdjuntoMin>(adjuntos: readonly T[]): { primero: T[]; despues: T[] } {
  const pdf = adjuntos.filter(esPdf)
  const primero = pdf.filter((a) => /declaraciones|(^|\D)130(\D|$)/i.test(a.nombre))
  return { primero, despues: pdf.filter((a) => !primero.includes(a)).slice(0, TOPE_SUELTOS) }
}

/** Un 130 leído, con las páginas del PDF en las que está (desde 0). */
export interface Leido { j: Justificante130; paginas: number[] }

/** Los 130 presentados que hay en un PDF. Lo que no se puede leer entero no entra: se dice por qué. */
export function leerPdf(paginas: readonly PaginaTexto[]): { leidos: Leido[]; malos: string[] } {
  const leidos: Leido[] = [], malos: string[] = []
  for (const d of documentos130(paginas)) {
    try { leidos.push({ j: leerJustificante130(d), paginas: d.map((p) => paginas.indexOf(p)) }) } catch (e) {
      if (!(e instanceof JustificanteNoLeido)) throw e
      malos.push(e.message)
    }
  }
  return { leidos, malos }
}

/** Como lo espera conta_presentados_correo_guardar: casillas en euros con dos decimales. */
export function paraGuardar(j: Justificante130): Record<string, unknown> {
  return {
    csv: j.csv, justificante: j.justificante, nif: j.nifDeclarante, ejercicio: j.ejercicio, trimestre: j.trimestre, presentado_el: j.presentadoEl, hora: j.hora,
    casillas: Object.fromEntries(CASILLAS_130.map((k) => [k, j.casillas[k] / 100])),
  }
}
