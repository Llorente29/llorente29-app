// C7b · Sección «Notas de cargo» de la ficha: lo que decide, sin React. Una nota es un recibo de Sumied con número
// (conta_recibo.numero no nulo). Estado y «Factura pendiente» salen de las mismas columnas que lee el embudo Cobros (C7a).
import { habilesEntre, sumarHabiles } from '@/modules/conta/gestoria/g05/cuadreCobro'
import type { TonoChip } from '@/modules/conta/crm/piel/Piel'

export interface NotaFila {
  id: string
  numero: string
  mes: string
  estado: string
  totalCent: number
  cobrarCent: number | null
  cargoEl: string | null
  motivo: string | null
  cobradoVistoAt: string | null
  invoiceId: string | null
  anuladaMotivo: string | null
  /** Días hábiles completos que espera su empresa después del cargo antes de hacer la factura; null: sin espera propia. */
  esperaDias?: number | null
  /** La fecha del cargo en GoCardless, si se ha podido leer. */
  cargoGc?: string | null
}

const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
export const mesLargo = (m: string): string => `${MES[Number(m.slice(5, 7)) - 1] ?? m.slice(5, 7)} ${m.slice(0, 4)}`
const dia = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

/** Lo que se cobra de la nota: el cobro propio si lo hay (recargo, suelto) y, si no, el total. */
export const importeNota = (n: NotaFila): number => n.cobrarCent ?? n.totalCent

export function estadoNota(n: NotaFila): { texto: string; tono: TonoChip } {
  switch (n.estado) {
    case 'preparado': return { texto: n.cargoEl ? `Por cargar ${dia(n.cargoEl)}` : 'Por cargar', tono: 'cielo' }
    case 'enviado': case 'en_el_banco': return { texto: n.cargoEl ? `Cargado · banco ${dia(n.cargoEl)}` : 'Cargado', tono: 'azul' }
    case 'cobrado': return { texto: 'Cobrado', tono: 'verde' }
    case 'facturado': return { texto: 'Cobrado', tono: 'verde' }
    case 'devuelto': case 'retrocedido': return { texto: n.motivo ? `Devuelto · ${n.motivo}` : 'Devuelto', tono: 'rojo' }
    case 'cancelado': return { texto: 'Anulada', tono: 'gris' }
    default: return { texto: n.estado, tono: 'gris' }
  }
}

/** Madrid, no UTC (regla 4). */
export const diaMadrid = (iso: string): string => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' })

/** Cobrada y sin factura: la factura sale sola el día que dice facturaDebiaSalir (C5). */
export const facturaPendiente = (n: NotaFila): boolean => n.estado === 'cobrado' && !n.invoiceId

/**
 * Día en que debía salir la factura, o null si aún no se vio cobrada: un día hábil de SEPA después de verla cobrada y, si la empresa espera
 * unos días por las devoluciones, no antes del día hábil siguiente a esos días completos (como _conta_cobro_factura_dia).
 */
export function facturaDebiaSalir(n: NotaFila): string | null {
  if (!n.cobradoVistoAt) return null
  const visto = sumarHabiles(diaMadrid(n.cobradoVistoAt), 1)
  const cargo = n.cargoGc ?? n.cargoEl
  const espera = n.esperaDias != null && cargo ? sumarHabiles(cargo, n.esperaDias + 1) : visto
  return espera > visto ? espera : visto
}

/** Tarde: ya pasó el día en que debía salir. */
export function facturaTarde(n: NotaFila, hoy: string): boolean {
  if (!facturaPendiente(n)) return false
  const d = facturaDebiaSalir(n)
  return d != null && habilesEntre(d, hoy) >= 1
}

/** Lo que debe ahora: las notas devueltas. */
export const deudaCent = (ns: readonly NotaFila[]): number => ns.filter((n) => n.estado === 'devuelto' || n.estado === 'retrocedido').reduce((t, n) => t + importeNota(n), 0)

export const ordenarNotas = (ns: readonly NotaFila[]): NotaFila[] => [...ns].sort((a, b) => b.mes.localeCompare(a.mes) || b.numero.localeCompare(a.numero))
