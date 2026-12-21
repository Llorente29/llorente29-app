// CAV · «Corregir» un asiento validado: la copia para la hoja y lo que se dice al hacerlo (src/modules/conta/lib/corregirAsiento.ts).
// Datos inventados.

import { describe, expect, it } from 'vitest'
import { copiaParaCorregir, textoCorregido } from '@/modules/conta/lib/corregirAsiento'
import type { ApunteDiario } from '@/modules/conta/lib/diario'

function apunte(p: Partial<ApunteDiario>): ApunteDiario {
  return {
    posicion: 1, cuentaId: 'c', cuenta: '57200000', nombreCuenta: 'Banco', tituloOficial: null, debe: 0, haber: 0, concepto: null, localId: 'loc-norte', local: 'Norte',
    comun: false, marcaId: null, marca: null, cedida: false, documento: null, iva: null, retencion: null, negativoEnDiez: null, ...p,
  }
}

describe('copiaParaCorregir', () => {
  it('copia los apuntes en su orden, con sus importes como se escriben, su local, su marca y su concepto', () => {
    const c = copiaParaCorregir({
      serie: 4, fecha: '2026-12-10', concepto: 'Cuota de la gestoría',
      apuntes: [
        apunte({ posicion: 2, cuenta: '57200000', haber: 1234.5 }),
        apunte({ posicion: 1, cuenta: '62900000', debe: 1234.5, concepto: 'Diciembre', marcaId: 'marca-1', localId: null, comun: true }),
      ],
    })
    expect(c).toEqual({
      serie: 4, fecha: '2026-12-10', concepto: 'Cuota de la gestoría',
      lineas: [
        { cuenta: '62900000', debe: '1234,50', haber: '', localId: null, comun: true, concepto: 'Diciembre', marcaId: 'marca-1' },
        { cuenta: '57200000', debe: '', haber: '1234,50', localId: 'loc-norte', comun: false, concepto: '', marcaId: null },
      ],
    })
  })
})

describe('textoCorregido', () => {
  it('dice los tres números: el anulado, su contraasiento y el bueno', () => {
    expect(textoCorregido({ serieAnulado: 4, numeroAnulado: 1203, numeroContraasiento: 1250, serie: 4, numero: 1251 }))
      .toBe('Corregido: el General nº 1203 queda anulado con su contraasiento nº 1250, y este, General nº 1251, validado en su lugar.')
  })
})
