// src/modules/conta/estimacion/justificante130.ts
//
// T130 (1/01) · La lectura del justificante vive en _shared/estimacion/justificante130.ts: la usan esta pantalla y la traída desde el correo
// (conta-presentados-correo). Aquí se reexporta y, entre los 130 que traiga el PDF, se elige el de la empresa abierta.
import { documentos130, JustificanteNoLeido, leerJustificante130, type Justificante130, type PaginaTexto } from '../../../../supabase/functions/_shared/estimacion/justificante130.ts'

export * from '../../../../supabase/functions/_shared/estimacion/justificante130.ts'

const normNif = (s: string) => s.replace(/[^A-Za-z0-9]/g, '').toUpperCase()

/**
 * El 130 de ESTA empresa y ESTE trimestre entre todos los que traiga el PDF (el «Resumen de declaraciones» puede juntar varios). Cuenta el NIF de
 * quien declara, no el de quien lo presentó: con el de la gestoría o el de un familiar que presenta, el 130 acababa en otra empresa.
 * De dos del mismo trimestre manda el último presentado. Si no está o no se sabe cuál es, lanza JustificanteNoLeido con el porqué.
 * `sinLeer`: el motivo de cada 130 del PDF que no se ha podido leer (puede ser otro del mismo trimestre: la pantalla lo dice).
 */
export function justificante130DeLaEmpresa(pdf: readonly PaginaTexto[], de: { nif: string; ejercicio: number; trimestre: number }): { j: Justificante130; sinLeer: string[] } {
  const no = (que: string): never => { throw new JustificanteNoLeido(que) }
  const nif = normNif(de.nif)
  if (!nif) no('Esta empresa no tiene NIF en su ficha, así que no se puede comprobar que el justificante sea suyo. Ponlo en la ficha y repite.')
  const docs = documentos130(pdf)
  const leidos: Justificante130[] = [], sinLeer: string[] = []
  for (const d of docs.length ? docs : [pdf]) {
    try { leidos.push(leerJustificante130(d)) } catch (e) {
      if (!(e instanceof JustificanteNoLeido)) throw e
      // «No se guarda nada» va bien cuando es el único; dicho de uno de varios, contradice al que sí se lee.
      sinLeer.push(docs.length > 1 ? e.message.replace(/: no se guarda nada\..*$/, '.') : e.message)
    }
  }
  const otros = sinLeer.length ? ` Además, hay ${sinLeer.length === 1 ? 'un 130' : `${sinLeer.length} 130`} en el PDF sin leer: ${sinLeer[0]}` : ''
  if (!leidos.length) no(sinLeer[0])
  // Sin un único NIF en la página del modelo no se sabe de quién es: podría ser el último de este mismo trimestre, y no se calla.
  if (leidos.some((x) => !x.nifDeclarante && x.ejercicio === de.ejercicio && x.trimestre === de.trimestre)) {
    no(`El PDF trae un 130 del ${de.trimestre}T de ${de.ejercicio} en el que no se ve un único NIF de quien declara, así que no se puede comprobar que sea de esta empresa (${nif}): no se guarda.${otros}`)
  }
  const suyos = leidos.filter((x) => x.nifDeclarante === nif)
  if (!suyos.length) {
    const deQuien = [...new Set(leidos.flatMap((x) => x.nifDeclarante ?? []))]
    no(deQuien.length
      ? `Este 130 es de ${deQuien.join(' y de ')}, no de esta empresa (${nif}): no se guarda en ella.${otros}`
      : `No se ve un único NIF de quien declara en este 130, así que no se puede comprobar que sea de esta empresa (${nif}): no se guarda.${otros}`)
  }
  const delTrimestre = suyos.filter((x) => x.ejercicio === de.ejercicio && x.trimestre === de.trimestre)
  if (!delTrimestre.length) {
    const cuales = [...new Set(suyos.map((x) => `${x.trimestre}T de ${x.ejercicio}`))]
    no(`Este justificante es del ${cuales.join(' y del ')}, y estás en el ${de.trimestre}T de ${de.ejercicio}.${otros}`)
  }
  const cuando = (x: Justificante130) => `${x.presentadoEl} ${x.hora ?? ''}`
  // El mismo justificante puede venir repetido.
  const clave = (x: Justificante130) => x.csv ?? x.justificante ?? `${cuando(x)} ${JSON.stringify(x.casillas)}`
  const [j, ...resto] = [...new Map(delTrimestre.map((x) => [clave(x), x])).values()].sort((a, b) => cuando(b).localeCompare(cuando(a)))
  // Del mismo día y sin las dos horas no se sabe cuál fue el último.
  if (resto.some((x) => x.presentadoEl === j.presentadoEl && (!j.hora || !x.hora || j.hora === x.hora))) {
    no(`El PDF trae más de un 130 del ${de.trimestre}T de ${de.ejercicio} presentado el mismo día y no se sabe cuál es el último: sube solo el bueno.`)
  }
  return { j, sinLeer }
}
