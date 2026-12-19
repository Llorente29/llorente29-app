// src/modules/conta/gestoria/g05/bandaCobro.ts
//
// CB2 · La banda de «Revisar el cobro»: las fichas que frenan el cobro del mes, con lo que les falla. MODELO PURO (sin red ni React).
// La vara es la de CB1 (conta_cobro_comprobar, la misma de «Así se le cobra»): aquí solo se agrupa y se dice. Frenan las que tienen
// alguna comprobación fallida de nivel «frena» o «frena_envio»; los avisos no frenan (regla 7: ordenan, no esconden).
import type { Comprobacion, FichaCobro } from '@/modules/conta/crm/clientes/ficha/modeloAsiSeCobra'

export interface FichaQueFrena {
  partyId: string
  nombre: string
  /** El recibo del mes de esa ficha (para «Dejar fuera este mes»), si ya está preparado y aún se puede decidir. */
  reciboId: string | null
  /** Ya tiene número de nota: no se deja fuera aquí, se anula. */
  numero: string | null
  yaFuera: boolean
  /** CB3 · La ficha entera de la comprobación (para los botones de arreglo de un clic). */
  ficha: FichaCobro
  motivos: { titulo: string; detalle: string | null; arreglo: string | null; soloEnvio: boolean; comprobacion: Comprobacion }[]
}

export interface BandaCobro {
  fichas: number
  frenan: FichaQueFrena[]
  avisos: number
}

export interface ReciboParaBanda { partyId: string; id: string | null; numero: string | null; decision: string }

export function bandaCobro(filas: FichaCobro[], recibos: ReciboParaBanda[]): BandaCobro {
  const porFicha = new Map(recibos.map((r) => [r.partyId, r]))
  const frenan = filas.filter((f) => f.estado === 'frena').map((f): FichaQueFrena => {
    const r = porFicha.get(f.party_id)
    return {
      partyId: f.party_id, nombre: f.nombre, reciboId: r?.id ?? null, numero: r?.numero ?? null, yaFuera: r?.decision === 'este_mes_no',
      ficha: f,
      motivos: f.comprobaciones.filter((c) => !c.ok && c.nivel !== 'aviso').map((c) => ({ titulo: c.titulo, detalle: c.detalle, arreglo: c.arreglo, soloEnvio: c.nivel === 'frena_envio', comprobacion: c })),
    }
  })
  return { fichas: filas.length, frenan, avisos: filas.filter((f) => f.estado === 'aviso').length }
}

/** La frase de la cabecera de la banda. */
export function fraseBanda(b: BandaCobro, mesTexto: string): string {
  const n = b.frenan.filter((f) => !f.yaFuera).length
  if (n === 0 && b.frenan.length > 0) return `Las ${b.frenan.length === 1 ? 'ficha que frenaba' : b.frenan.length + ' fichas que frenaban'} el cobro de ${mesTexto} ya están fuera de este mes.`
  if (n === 0) return `Ninguna ficha frena el cobro de ${mesTexto}.`
  return n === 1 ? `1 ficha frena el cobro de ${mesTexto}: no se le dará número de nota hasta arreglarla.`
    : `${n} fichas frenan el cobro de ${mesTexto}: no se les dará número de nota hasta arreglarlas.`
}
