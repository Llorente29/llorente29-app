// src/modules/conta/gestoria/g05/seleccionCobro.ts
//
// SEL2 · La selección manda. MODELO PURO (sin red ni React; céntimos): de lo marcado en «Revisar el cobro» sale la lista exacta que se
// numera, se avisa y se carga. Desmarcado = el recibo queda pendiente: no entra en ninguna de las tres cosas esta vez.

import { aCentimos } from './filtroCobro'
import type { FilaNota, NotasDelMes } from './modeloCobro'

export interface RecibosAEmitir {
  /** Lo que se numera: marcado, aprobado, sin nada que lo pare y sin número. */
  lista: { id: string; clave: string; cliente: string; cent: number }[]
  ids: string[]
  totalCent: number
  /** Marcados que se quedan sin numerar porque su ficha frena (se dice cuáles). */
  frenan: { id: string; cliente: string }[]
}

/**
 * Lo marcado que se puede numerar. `frenan` son las claves de recibos cuya ficha frena (CB1): no se numeran aunque estén marcados,
 * y la pantalla lo dice en vez de que el servidor rechace toda la tanda.
 */
export function emisionDeLoMarcado(notas: Pick<NotasDelMes, 'porEmitirLista'>, marcadas: ReadonlySet<string>, frenan: ReadonlySet<string>): RecibosAEmitir {
  const marcados = notas.porEmitirLista.filter((x) => marcadas.has(x.clave))
  const lista = marcados.filter((x) => !frenan.has(x.clave))
  return {
    lista, ids: lista.map((x) => x.id), totalCent: lista.reduce((s, x) => s + x.cent, 0),
    frenan: marcados.filter((x) => frenan.has(x.clave)).map((x) => ({ id: x.id, cliente: x.cliente })),
  }
}

/** Las notas ya emitidas, por enviar (sin cargo, sin anular, aprobadas y sin nada que las pare) y marcadas: a ellas va el aviso y, solo si lo avisado cuadra, el cargo. */
export function notasMarcadas(emitidas: readonly FilaNota[], marcadas: ReadonlySet<string>): FilaNota[] {
  return emitidas.filter((n) => n.porEnviar && !n.anulada && marcadas.has(n.clave))
}

/** «6.065,40» o «6065,40» o «6065.40» = ese total en céntimos. La confirmación se escribe a mano: no vale un clic. */
export const totalTecleadoCuadra = (texto: string, totalCent: number): boolean => {
  const c = aCentimos(texto.replace(/\.(?=\d{3}(\D|$))/g, ''))
  return c !== null && c === totalCent
}
