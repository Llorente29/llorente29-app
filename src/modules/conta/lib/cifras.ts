// src/modules/conta/lib/cifras.ts
//
// Las cuatro cifras de la ficha y el vencimiento. Encargo C01 §5.6 y §4.4.
//
// CUENTAN SÓLO LAS FACTURAS APROBADAS: estado 'aprobada' o 'pagada' (una
// pagada fue aprobada antes; marcarla como pagada no puede sacarla de lo que
// le has comprado). Borradores, en revisión, con discrepancias y anuladas, no.
//
// Sin facturas, una cifra es null y la pantalla dice «Aún no hay facturas
// suyas», nunca un 0 € que parezca que no se le debe nada.

import type { FacturaParaCifras } from '@/modules/conta/types'

export const ESTADOS_QUE_CUENTAN = ['aprobada', 'pagada'] as const

export function cuenta(f: FacturaParaCifras): boolean {
  return (ESTADOS_QUE_CUENTAN as readonly string[]).includes(f.status)
}

export function estaPagada(f: FacturaParaCifras): boolean {
  return f.paidAt !== null || f.status === 'pagada' || (f.pagado !== undefined && (f.aFavor ? pendienteDe(f) > -0.005 : pendienteDe(f) < 0.005))
}

/** PC01 · E2 · Lo que queda por pagar de una factura: su total menos lo pagado con asiento (conta_recibida_pago). ABO3 · Un abono a favor, en negativo. */
export function pendienteDe(f: FacturaParaCifras): number {
  const queda = Math.round(((f.grandTotal ?? 0) - (f.pagado ?? 0)) * 100) / 100
  return f.aFavor ? Math.min(0, queda) : Math.max(0, queda)
}

export interface CifrasFicha {
  /** Suma de grand_total del año natural. null = ninguna factura aprobada este año. */
  compradoEsteAnio: number | null
  facturasEsteAnio: number
  /** Lo que queda por pagar de las aprobadas (lo pagado en parte y los abonos a tu favor, descontados; en negativo, te debe él). null = no hay ninguna factura aprobada (nunca). */
  leDebes: number | null
  /** El vencimiento más cercano de las no pagadas. null = no hay nada pendiente. */
  proximoPago: { fecha: string; importe: number; facturas: number } | null
  /** ¿Hay alguna factura aprobada de este proveedor, de cualquier año? */
  hayFacturas: boolean
}

const redondea = (x: number): number => Math.round(x * 100) / 100

/** `hoy` en 'YYYY-MM-DD' (hora de Madrid, la decide quien llama). */
export function calcularCifras(facturas: FacturaParaCifras[], hoy: string): CifrasFicha {
  const validas = facturas.filter(cuenta)
  const anio = hoy.slice(0, 4)
  const delAnio = validas.filter((f) => (f.invoiceDate ?? '').startsWith(anio))
  const pendientes = validas.filter((f) => !estaPagada(f))

  // Un abono no se paga: resta de lo que le debes, pero nunca es el próximo pago.
  const conVencimiento = pendientes.filter((f) => f.dueDate !== null && !f.aFavor)
  let proximoPago: CifrasFicha['proximoPago'] = null
  if (conVencimiento.length > 0) {
    const fecha = conVencimiento.map((f) => f.dueDate as string).sort()[0]
    const mismas = conVencimiento.filter((f) => f.dueDate === fecha)
    proximoPago = {
      fecha,
      importe: redondea(mismas.reduce((s, f) => s + pendienteDe(f), 0)),
      facturas: mismas.length,
    }
  }

  return {
    compradoEsteAnio: delAnio.length === 0 ? null : redondea(delAnio.reduce((s, f) => s + (f.grandTotal ?? 0), 0)),
    facturasEsteAnio: delAnio.length,
    // PC01 · E2: lo que queda por pagar, con lo pagado en parte descontado (conta_recibida_pago).
    leDebes: validas.length === 0 ? null : redondea(pendientes.reduce((s, f) => s + pendienteDe(f), 0)),
    proximoPago,
    hayFacturas: validas.length > 0,
  }
}

// ── Vencimiento ──────────────────────────────────────────────────────────────

function aFecha(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}
function aIso(d: Date): string {
  return d.toISOString().slice(0, 10)
}
function diasDelMes(anio: number, mes0: number): number {
  return new Date(Date.UTC(anio, mes0 + 1, 0)).getUTCDate()
}

/**
 * Vencimiento de una factura: fecha de factura + plazo en días. Si el
 * proveedor cobra en días fijos del mes (p. ej. 5 y 20), el vencimiento pasa
 * al primer día fijo que sea igual o posterior. Un día fijo que no existe en
 * ese mes (el 31 en abril) se toma como el último día del mes.
 *
 * Sin plazo (null) no se inventa nada: devuelve null y la factura queda sin
 * vencimiento hasta que alguien lo ponga.
 */
export function calcularVencimiento(
  fechaFactura: string, plazoDias: number | null, diasFijos: number[] = [],
): string | null {
  if (plazoDias === null || plazoDias < 0) return null
  const base = aFecha(fechaFactura)
  base.setUTCDate(base.getUTCDate() + plazoDias)
  const fijos = Array.from(new Set(diasFijos.filter((d) => d >= 1 && d <= 31))).sort((a, b) => a - b)
  if (fijos.length === 0) return aIso(base)

  let anio = base.getUTCFullYear()
  let mes = base.getUTCMonth()
  for (let vuelta = 0; vuelta < 2; vuelta++) {
    const ultimo = diasDelMes(anio, mes)
    for (const d of fijos) {
      const dia = Math.min(d, ultimo)
      const candidato = new Date(Date.UTC(anio, mes, dia))
      if (candidato >= base) return aIso(candidato)
    }
    mes += 1
    if (mes > 11) { mes = 0; anio += 1 }
  }
  return aIso(base) // inalcanzable: el mes siguiente siempre tiene un día fijo
}
