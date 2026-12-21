// src/modules/conta/estimacion/formatoAeat.ts
//
// LIB2 (19/12) · Los libros registro del autónomo en estimación en el «Formato AEAT» que ya tienen las sociedades
// (libros/exportar.ts › excelAeat y lib/libroRegistro.ts › filaExpedidas / filaRecibidas). Aquí solo se traducen las
// anotaciones de los libros de ingresos y de gastos (armarLibro, las mismas que ve el 130) a AnotacionLibro. En euros.
// Una fila por tipo de I.V.A. de la factura (como el diseño de la AEAT); el total y la retención van en todas las filas
// de la factura (el total es el de la factura) salvo la retención, que va solo en la primera de cada anotación para no duplicarla.
// Sin hoja BIENES-INVERSIÓN: las fichas de Inmovilizado del autónomo son amortizaciones del IRPF, no bienes de inversión del
// I.V.A.; su libro tiene su propia salida (regla 7: se dice en pantalla).

import type { AnotacionLibro } from '@/modules/conta/lib/libroRegistro'
import type { Anotacion, FacturaParaLibro, Libro, ActividadLibro } from './libro'

type ActividadAeat = Pick<ActividadLibro, 'id' | 'numero' | 'kind'> & { iae?: string | null; epigrafe?: string | null }

const euros = (c: number) => Math.round(c) / 100

/** Código de la AEAT de la actividad: A = incluida en el IAE; tipo 05 profesional, 03 empresarial. */
export function actividadAeat(a: ActividadAeat | null | undefined): { code: string | null; tipo: string | null; iae: string | null } {
  if (!a) return { code: null, tipo: null, iae: null }
  const iae = (a.iae ?? a.epigrafe ?? '').replace(/[^0-9A-Za-z]/g, '').slice(0, 4) || null
  return { code: 'A', tipo: a.kind === 'professional' ? '05' : '03', iae }
}

/** NIF extranjero (empieza por dos letras que no son de España): tipo «02» y país; si no, el NIF español sin tipo. */
function identidad(nif: string): { tipo: string | null; pais: string | null } {
  const m = /^([A-Z]{2})[A-Z0-9]+$/i.exec(nif.trim())
  if (m && m[1].toUpperCase() !== 'ES') return { tipo: '02', pais: m[1].toUpperCase() }
  return { tipo: null, pais: null }
}

/** De un libro de ingresos o de gastos a las anotaciones del libro registro (solo facturas; sin otros, amortización ni personal). */
export function anotacionesAeat(libro: Libro, facturas: readonly FacturaParaLibro[], actividades: readonly ActividadAeat[]): AnotacionLibro[] {
  const emitidas = libro.tipo === 'ingresos'
  const fPorId = new Map(facturas.map((f) => [f.id, f]))
  const aPorId = new Map(actividades.map((a) => [a.id, a]))
  const salida: AnotacionLibro[] = []
  for (const a of libro.anotaciones as Anotacion[]) {
    if (a.origen !== (emitidas ? 'emitida' : 'recibida')) continue
    const idFactura = a.id.split('#')[0]
    const f = fPorId.get(idFactura)
    const act = actividadAeat(a.actividadId ? aPorId.get(a.actividadId) : null)
    const abono = a.base < 0
    const { tipo, pais } = identidad(a.nif)
    // Una factura repartida en grupos sale una vez por parte; el I.V.A. de cada parte sale de la parte (su tipo, de iva / base).
    // Sin reparto, una fila por tipo de I.V.A. de la factura si lo trae; si no, una sola.
    const lineas: { base: number; cuota: number; tipo: number | null }[] = !a.parte && f?.ivas?.length
      ? f.ivas.map((x) => ({ base: x.base, cuota: x.cuota, tipo: x.pct }))
      // REQ3 · La base imponible es la de la factura: la anotación de una compra en recargo lleva en «base» lo que va al gasto (ERP10).
      : [((b: number) => ({ base: b, cuota: a.iva, tipo: b !== 0 ? Math.round((Math.abs(a.iva) / Math.abs(b)) * 100) : null }))(!a.parte && f ? f.base : a.base)]
    const recibida = f?.recibida
    lineas.forEach((l, i) => {
      const retencion = i === 0 ? a.retencion : 0
      salida.push({
        id: `${a.id}:${i}`, entryId: a.id, book: emitidas ? 'issued' : 'received', invoiceType: abono ? 'R1' : 'F1',
        series: null, number: a.numero || null, numberTo: null, documentsCount: 1,
        issueDate: a.fecha, operationDate: null, receivedDate: emitidas ? null : (recibida?.aprobada ?? recibida?.introducida ?? a.fecha).slice(0, 10), receivedNumber: null,
        partyId: null, counterpartTaxId: a.nif || null, counterpartIdType: tipo, counterpartCountry: pais, counterpartName: a.tercero || null,
        operationKey: '01', qualification: emitidas && (l.tipo ?? 0) > 0 ? 'S1' : null, exemptCause: null,
        taxBase: euros(l.base), taxRate: l.tipo, taxAmount: euros(l.cuota), surchargeRate: null, surchargeAmount: null,
        total: euros(a.total), deductibleAmount: emitidas ? null : euros(l.cuota), deductibleLater: false, reverseCharge: false, investmentGood: false,
        withholdingRate: retencion !== 0 ? (f?.retencionPct ?? null) : null, withholdingAmount: retencion !== 0 ? euros(retencion) : null,
        activityCode: act.code, activityType: act.tipo, activityIae: act.iae,
        correctsRef: null, sourceType: emitidas ? 'issued_invoice' : 'supplier_invoice', sourceId: idFactura, voidedAt: null,
      })
    })
  }
  return salida
}
