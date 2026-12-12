// tests/unit/modules/conta/d3recibidas/lista.test.ts
//
// D3 · Las columnas de la maqueta en la lista de recibidas con la piel nueva, de lo que ya se guarda: el libro de
// recibidas (tipos, «autorep.», retención, operación, NIF), la serie 2 (Doc., asiento, fecha de introducción), el pago en
// parte; y los filtros «por fecha de» y «Operación» (con la misma cola en la ficha).

import { describe, expect, it } from 'vitest'
import type { FilaDocumento } from '@/modules/conta/documentos/documentos'
import type { AnotacionLibro } from '@/modules/conta/lib/libroRegistro'
import type { DocumentoSerie } from '@/modules/conta/nucleo/serie/serie'
import {
  detalleDelLibroRecibidas, documentoDeLaFila, fechaDeIntroduccion, filtrarPiel, filtrosPielDe, mesPorIntroduccion, operacionRecibida, pagadoPorFactura,
  pagoDeLaFila, pendienteDePago, ventanaPiel,
} from '@/modules/conta/piel/recibidas/lista'
import { campoDeLaCasilla, casillasDelCampo } from '@/modules/conta/piel/recibidas/ficha'

const anot = (entryId: string, x: Partial<AnotacionLibro> = {}): AnotacionLibro => ({
  id: `${entryId}-${x.taxRate ?? 21}`, entryId, book: 'received', invoiceType: 'F1' as AnotacionLibro['invoiceType'], series: null, number: null, numberTo: null,
  documentsCount: 1, issueDate: '2026-11-01', operationDate: null, receivedDate: null, receivedNumber: null, partyId: null, counterpartTaxId: 'B00000001',
  counterpartIdType: null, counterpartCountry: 'ES', counterpartName: null, operationKey: '01', qualification: null, exemptCause: null, taxBase: 100,
  taxRate: 21, taxAmount: 21, surchargeRate: null, surchargeAmount: null, total: null, deductibleAmount: 21, deductibleLater: false, reverseCharge: false,
  investmentGood: false, withholdingRate: null, withholdingAmount: null, activityCode: null, activityType: null, activityIae: null, correctsRef: null,
  sourceType: 'supplier_invoice', voidedAt: null, ...x,
})
const fila = (id: string, x: Partial<FilaDocumento> = {}): FilaDocumento => ({
  id, tipo: 'factura', estado: 'apuntada', proveedor: { id: 'p', nombre: 'Proveedor Ejemplo' }, numero: id, fecha: '2026-09-28', total: 643.12,
  canal: 'correo', confianza: null, porque: null, entendido: null, recepcion: null, asiento: { id: `as-${id}`, estado: 'validado', solo: false },
  llego: '2026-11-03T10:00:00Z', ...x,
})
const doc = (id: string, numero: number, fecha: string, erp10Documento: number | null = null): DocumentoSerie => ({
  id, numero, fecha, concepto: '', estado: 'validado', origen: 'supplier_invoice', origenId: null, documento: null, total: null, erp10Serie: null, erp10Documento,
})

describe('D3 · del libro de recibidas', () => {
  const d = detalleDelLibroRecibidas([
    anot('a1', { taxRate: 21 }), anot('a1', { taxRate: 10 }), anot('a1', { taxRate: 4 }), anot('a1', { taxRate: 0 }),
    anot('a2', { withholdingRate: 15, withholdingAmount: 127.5 }),
    anot('a3', { reverseCharge: true }),
    anot('a4', { operationKey: '09', reverseCharge: true, counterpartTaxId: 'LU26375245' }),
    anot('a5', { voidedAt: '2026-11-04' }),
    anot('a6', { book: 'issued' }),
  ])
  it('los tipos de mayor a menor, sin el 0 %', () => expect(d.get('a1')?.tipos).toEqual([21, 10, 4]))
  it('la retención y su %', () => expect(d.get('a2')).toMatchObject({ retencion: 127.5, retencionTipo: 15 }))
  it('ISP, intracomunitaria (clave 09) e interior; «autorep.» en las dos primeras', () => {
    expect(d.get('a3')).toMatchObject({ operacion: 'ISP', autorep: true })
    expect(d.get('a4')).toMatchObject({ operacion: 'Intracom.', autorep: true, nif: 'LU26375245' })
    expect(d.get('a1')).toMatchObject({ operacion: 'Interior', autorep: false })
    expect(operacionRecibida({ operationKey: '09', reverseCharge: false })).toBe('Intracom.')
  })
  it('ni las anuladas ni las del libro de expedidas', () => {
    expect(d.has('a5')).toBe(false)
    expect(d.has('a6')).toBe(false)
  })
})

describe('D3 · de la serie 2 y de los pagos', () => {
  const enSerie = new Map([['as-x', doc('as-x', 1418, '2026-11-05', 416)], ['as-y', doc('as-y', 77, '2026-11-02')]])
  it('Doc.: el de ERP10 si salió, si no el de la serie; Asiento: el número de la serie; sin asiento, nada', () => {
    expect(documentoDeLaFila(fila('x'), enSerie)).toEqual({ doc: '416', asiento: '1418', fecha: '2026-11-05' })
    expect(documentoDeLaFila(fila('y'), enSerie)).toEqual({ doc: '77', asiento: '77', fecha: '2026-11-02' })
    expect(documentoDeLaFila(fila('z', { asiento: null }), enSerie)).toEqual({ doc: '', asiento: '', fecha: null })
  })
  it('F. introd.: la del asiento; sin asiento, el día que llegó', () => {
    expect(fechaDeIntroduccion(fila('x'), enSerie)).toBe('2026-11-05')
    expect(fechaDeIntroduccion(fila('z', { asiento: null }), enSerie)).toBe('2026-11-03')
  })
  it('el pago en parte: «Parcial» y lo que falta; el pie lo suma', () => {
    const pagados = pagadoPorFactura([{ factura: 'x', importe: 200 }, { factura: 'x', importe: 100 }])
    expect(pagados.get('x')).toBe(300)
    expect(pagoDeLaFila(fila('x'), undefined, 300)).toEqual({ pagada: false, pendiente: 343.12, pagado: 300 })
    expect(pagoDeLaFila(fila('x'), undefined, 0)).toEqual({ pagada: false, pendiente: 643.12 })
    expect(pagoDeLaFila(fila('x'), { base: null, iva: null, pagada: '2026-11-04', comoPagada: null, localId: null, local: null }, 300)).toEqual({ pagada: true, cuando: '2026-11-04' })
    expect(pendienteDePago([fila('x'), fila('w')], new Map(), pagados)).toBe(343.12 + 643.12)
  })
})

describe('D3 · «por fecha de» y «Operación»', () => {
  const enSerie = new Map([['as-sep', doc('as-sep', 1, '2026-11-03')]])
  const detalle = detalleDelLibroRecibidas([anot('as-sep', { reverseCharge: true })])
  const filas = [fila('sep'), fila('oct', { fecha: '2026-10-30', asiento: null, estado: 'para_mirar', llego: '2026-10-31T09:00:00Z' })]
  it('de la dirección: por defecto, introducción y todas', () => {
    expect(filtrosPielDe(new URLSearchParams(''))).toEqual({ por: 'introduccion', op: '' })
    expect(filtrosPielDe(new URLSearchParams('por=factura&op=isp'))).toEqual({ por: 'factura', op: 'isp' })
    expect(filtrosPielDe(new URLSearchParams('op=otra'))).toEqual({ por: 'introduccion', op: '' })
  })
  it('por introducción, una factura de septiembre contabilizada en noviembre es de noviembre (y se lee lo de antes)', () => {
    const p = filtrosPielDe(new URLSearchParams(''))
    expect(filtrarPiel(filas, '2026-11', p, { enSerie, detalle }).map((x) => x.id)).toEqual(['sep'])
    expect(mesPorIntroduccion('2026-11', p)).toBe(true)
    expect(ventanaPiel('2026-11', '2026-12-06', p)).toEqual({ desde: '2025-12-01', hasta: '2026-11-30' })
  })
  it('por factura, el filtro de mes de siempre (no lo toca la piel)', () => {
    const p = filtrosPielDe(new URLSearchParams('por=factura'))
    expect(mesPorIntroduccion('2026-11', p)).toBe(false)
    expect(filtrarPiel(filas, '2026-11', p, { enSerie, detalle })).toHaveLength(2)
    expect(ventanaPiel('2026-11', '2026-12-06', p)).toEqual({ desde: '2026-11-01', hasta: '2026-11-30' })
    expect(ventanaPiel('', '2026-12-06', p)).toEqual({ desde: '2026-01-01', hasta: '2026-12-31' })
  })
  it('Operación: la del libro; sin asiento todavía, no sale', () => {
    const p = filtrosPielDe(new URLSearchParams('op=isp'))
    expect(filtrarPiel(filas, '', p, { enSerie, detalle }).map((x) => x.id)).toEqual(['sep'])
    expect(filtrarPiel(filas, '', filtrosPielDe(new URLSearchParams('op=interior')), { enSerie, detalle })).toEqual([])
  })
})

describe('D3 · la casilla y su clave en el PDF', () => {
  it('ida y vuelta', () => {
    expect(campoDeLaCasilla('kf-numero')).toBe('numero')
    expect(campoDeLaCasilla('kf-nombre')).toBe('proveedor')
    expect(campoDeLaCasilla('kr-base-1')).toBe('base-1')
    expect(campoDeLaCasilla('kr-cuota-0')).toBe('cuota-0')
    expect(campoDeLaCasilla('kr-total')).toBe('total')
    expect(campoDeLaCasilla('kf-concepto')).toBeNull()
    expect(casillasDelCampo('proveedor')).toEqual(['kf-proveedor', 'kf-nombre'])
    expect(casillasDelCampo('base-1')).toEqual(['kr-base-1'])
    expect(casillasDelCampo('otra')).toEqual([])
  })
})
