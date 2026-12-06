// src/modules/conta/piel/recibidas/lista.ts
//
// D2 · Lo que decide la lista de recibidas de la piel nueva, sin React (se prueba solo:
// tests/unit/modules/conta/d2recibidas/lista.test.ts).
//
//   · Los segmentos de la maqueta: Todas · Por revisar · Contabilizadas · Pendientes de pago. «Contabilizadas» junta las
//     tres pestañas de hoy con el asiento hecho (Apuntadas solas, Por pagar y Pagadas); «Pendientes de pago» es la de hoy
//     «Por pagar» (contabilizada y sin pagar). Las demás de hoy (Por aclarar, Apartadas…) siguen, en «Ver también».
//   · El pago de cada fila (lo que da la lista: pagada o no, y cuándo) y lo pendiente de pago del pie, que es la suma de
//     lo que dice la columna «Pago»: ni más ni menos.

import type { FilaDocumento } from '@/modules/conta/documentos/documentos'
import type { ExtraFactura } from '@/modules/conta/services/documentosService'
import type { PestanaEstado } from '@/modules/conta/diseno/plantillas'

export type SegmentoRecibidas = 'todas' | 'por-revisar' | 'contabilizadas' | 'por-pagar' | 'otra'

export const SEGMENTOS: readonly { clave: Exclude<SegmentoRecibidas, 'otra'>; texto: string }[] = [
  { clave: 'todas', texto: 'Todas' },
  { clave: 'por-revisar', texto: 'Por revisar' },
  { clave: 'contabilizadas', texto: 'Contabilizadas' },
  { clave: 'por-pagar', texto: 'Pendientes de pago' },
]

/** Las pestañas de hoy que son «Contabilizadas» (su asiento está hecho): las que caen en ellas suman su número. */
export const DE_CONTABILIZADAS = ['solas', 'por-pagar', 'pagadas'] as const

/** El número de «Contabilizadas»: la suma de sus pestañas de hoy (con los mismos filtros). */
export const contabilizadas = (pestanas: readonly PestanaEstado[]): number =>
  pestanas.filter((p) => (DE_CONTABILIZADAS as readonly string[]).includes(p.id)).reduce((s, p) => s + p.n, 0)

/** El pago de una fila: solo de una factura con importe que está por revisar o contabilizada; si no, nada. */
export function pagoDeLaFila(f: FilaDocumento, e: ExtraFactura | undefined): { pagada: true; cuando: string } | { pagada: false; pendiente: number } | null {
  if (f.tipo !== 'factura' || f.total === null) return null
  if (f.estado !== 'para_mirar' && f.estado !== 'apuntada') return null
  if (e?.pagada) return { pagada: true, cuando: e.pagada.slice(0, 10) }
  return { pagada: false, pendiente: f.total }
}

/** Lo pendiente de pago del pie: la suma de los «Pend.» de la columna «Pago». */
export function pendienteDePago(filas: readonly FilaDocumento[], extras: ReadonlyMap<string, ExtraFactura>): number {
  let t = 0
  for (const f of filas) { const p = pagoDeLaFila(f, extras.get(f.id)); if (p && !p.pagada) t += p.pendiente }
  return Math.round(t * 100) / 100
}

/** El color del estado (el de la v0): por revisar en azul, lo hecho en turquesa, lo que pide algo en rojo, lo demás en gris. */
export function tonoDelEstado(f: FilaDocumento, tono: 'duda' | 'seguro' | 'neutro' | 'falta'): 'revisar' | 'hecho' | 'aviso' | 'gris' {
  if (f.estado === 'para_mirar') return 'revisar'
  if (f.estado === 'apuntada') return 'hecho'
  if (tono === 'falta' || tono === 'duda') return 'aviso'
  return 'gris'
}

/** Lo que dice el estado con la piel: la contabilizada dice «Contabilizada» (el pago ya va en su columna). */
export function textoDelEstado(f: FilaDocumento, hoy: { texto: string }, sola: boolean): string {
  if (f.estado === 'apuntada') return sola ? 'Contabilizada sola' : 'Contabilizada'
  return hoy.texto
}
