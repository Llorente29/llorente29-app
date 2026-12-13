// tests/conta/erp10/estimacion.test.ts
//
// AUT1 · El cuerpo que se mandaría a ERP10 (apiCON) para una factura emitida de un autónomo en estimación y para un otro
// ingreso / gasto, con los nombres del Swagger del 13/12 (supabase/functions/_shared/erp10Estimacion.ts). Inventado (T11).

import { describe, expect, it } from 'vitest'
import { EMPRESA_PRUEBAS, RUTAS_ESTIMACION, cuerpoEmitida, cuerpoOtro, emitidaDePrueba, porQueNoVa } from '../../../supabase/functions/_shared/erp10Estimacion'

describe('AUT1 · la emitida de estimación para ERP10', () => {
  it('la de prueba va a la 99999, cuadra y lleva lo del Swagger', () => {
    const f = emitidaDePrueba('2026-12-13')
    expect(EMPRESA_PRUEBAS).toBe('99999')
    expect(porQueNoVa(f)).toBeNull()
    expect(cuerpoEmitida(f)).toMatchObject({
      Ejercicio: 2026, Fecha: 20261213, Actividad: 1, NumeroFactura: 'SUMIED-PRUEBA-2026-1', GrupoIngresos: '01', CifCliente: '00000000T',
      Base1: 1, Iva1: 21, Cuota1: 0.21, TipoRetencion: 1, BaseRetencion: 1, PorcentajeRetencion: 15, CuotaRetencion: 0.15, Total: 1.06, TotalBases: 1, TotalCuota: 0.21,
    })
    expect(RUTAS_ESTIMACION.emitida).toBe('/api/facturasestimaciones/add/emitida')
  })
  it('hasta 4 tipos de I.V.A. y el total que cuadra; si no, dice por qué no va', () => {
    const f = { ...emitidaDePrueba('2026-12-13'), ivas: [{ pct: 21, base: 100, cuota: 21 }, { pct: 10, base: 200, cuota: 20 }], retencion: null, total: 341 }
    expect(cuerpoEmitida(f)).toMatchObject({ Base2: 2, Iva2: 10, Cuota2: 0.2, Total: 3.41 })
    expect(porQueNoVa({ ...f, total: 340 })).toBe('El total no es base más I.V.A. menos la retención.')
    expect(porQueNoVa({ ...f, ivas: [...f.ivas, ...f.ivas, f.ivas[0]] })).toMatch(/ERP10 admite 4/)
    expect(porQueNoVa({ ...f, grupo: '' })).toBe('Falta el grupo de ingresos.')
  })
  it('un otro gasto: TipoGasto es el grupo, el concepto a 40 letras', () => {
    expect(cuerpoOtro('gasto', { empresa: 99999, actividad: 1, numero: 3, fecha: '2026-11-30', grupo: '08', concepto: 'Cuota de autónomos de noviembre de 2026 con un texto largo', importe: 29400 }))
      .toEqual({ Ejercicio: 2026, Empresa: 99999, Actividad: 1, Numero: 3, Fecha: 20261130, TipoGasto: '08', Concepto: 'Cuota de autónomos de noviembre de 2026 ', Importe: 294 })
  })
})
