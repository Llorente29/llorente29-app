// tests/conta/x14p/cuadre2026.test.ts
//
// X14p (30/11) · El 2026 de QBO Integrity traído en prueba, medido en producción:
//   · marzo y septiembre: ERP10 cuenta en su resumen las líneas sin cuenta y a 0, que Sumied no mete. Cuadra, y se dice;
//   · mayo y julio: dos asientos iguales (mismo día, mismas cuentas, mismos importes, otro número) que el resumen y el sumas y
//     saldos de ERP10 no cuentan: el mes no da lo mismo, y la frase dice cuáles (14/05: 2289 y 2358, 43,45; 02/07: 2597 y 2957, 32,25);
//   · el sumas y saldos: la diferencia se dice con el debe y el haber (el «0,00 y 0,00» del 30/11 era el mismo saldo con otros
//     movimientos), y el fichero tiene que llegar hasta el día antes de que empiece Sumied.

import { describe, expect, it } from 'vitest'
import { contraElResumen, corteDeLoTraido, fraseDiferencia, fraseHastaSumas, hastaDelFichero, type ApunteT, type FicheroExcel, type ResumenT } from '@/modules/conta/lib/traer'

const linea = (cuenta: string, debe: number, haber: number) => ({ cuenta, concepto: '', debe, haber })
const asiento = (fecha: number, documento: number, lineas: ApunteT['lineas']): ApunteT => ({ serie: '3', documento, fecha, tipo: 1, concepto: '', lineas })
const res = (mes: number, lineas: number): ResumenT => ({ ejercicio: 2026, mes, tipo: 1, nombre: 'Por banco', lineas })

describe('X14p · el diario contra el resumen de ERP10', () => {
  it('marzo: ERP10 cuenta la línea sin cuenta y a 0; Sumied no la mete. Cuadra, y lo dice con su asiento', () => {
    const a6 = asiento(20260331, 6, [linea('62900000', 100, 0), linea('', 0, 0), linea('57200000', 0, 100)])
    const r = contraElResumen([a6], [res(3, 3)], ['2026-03'])
    expect(r).toMatchObject({ cuadra: true, frases: [], lineasErp10: 3, lineasTraidas: 2 })
    expect(r.notas).toEqual(['En marzo de 2026, ERP10 cuenta 3 líneas y Sumied trae 2: la que falta es una línea sin cuenta y a 0 en el debe y en el haber (6 del 31/03/2026). No llevan nada y Sumied no las mete. Cuadra.'])
    // Y si ERP10 no la cuenta, también cuadra (X14o), sin nota.
    expect(contraElResumen([a6], [res(3, 2)], ['2026-03'])).toMatchObject({ cuadra: true, notas: [] })
  })
  it('mayo: dos asientos iguales con otro número que ERP10 no cuenta: no da lo mismo y dice cuáles', () => {
    const uno = asiento(20260514, 2289, [linea('62900015', 4345, 0), linea('57200000', 0, 4345)])
    const otro = asiento(20260514, 2358, [linea('62900015', 4345, 0), linea('57200000', 0, 4345)])
    const r = contraElResumen([uno, otro], [res(5, 2)], ['2026-05'])
    expect(r.cuadra).toBe(false)
    expect(r.frases[0]).toContain('ERP10 cuenta 2 líneas y se han traído 4. En ese mes, hay dos asientos iguales (el mismo día, las mismas cuentas y los mismos importes, con otro número): 2289 y 2358 del 14/05/2026, 2 líneas de 43,45. Mira en ERP10 si los dos están en su diario.')
    // Si el mes cuadra, no se dice nada (dos asientos iguales pueden ser de verdad).
    expect(contraElResumen([uno, otro], [res(5, 4)], ['2026-05'])).toMatchObject({ cuadra: true, frases: [] })
  })
})

describe('X14p · el sumas y saldos de ERP10', () => {
  it('la diferencia, con el debe y el haber; con el mismo saldo, dice que son los movimientos', () => {
    expect(fraseDiferencia({ cuenta: '40000238', nombre: 'Proveedor', alli_debe: 100, alli_haber: 100, traido_debe: 50, traido_haber: 50 }))
      .toBe('40000238 · Proveedor: el saldo es el mismo (0,00), pero no los movimientos: en ERP10, 100,00 al debe y 100,00 al haber; en Sumied, 50,00 al debe y 50,00 al haber.')
    expect(fraseDiferencia({ cuenta: '62900015', nombre: 'Transporte', alli_debe: 1381.99, alli_haber: 217.21, traido_debe: 1457.69, traido_haber: 217.21 }))
      .toBe('62900015 · Transporte: en ERP10, 1.164,78; en Sumied, 1.240,48: 75,70 de diferencia (en ERP10, 1.381,99 al debe y 217,21 al haber; en Sumied, 1.457,69 al debe y 217,21 al haber).')
  })
  it('hasta qué día: el día antes de que empiece Sumied; el fichero que llega más allá no vale y dice hasta cuándo sacarlo', () => {
    expect(corteDeLoTraido({ desde: '2026-01-01', diaDeInicio: '2026-11-01' })).toBe('2026-10-31')
    expect(corteDeLoTraido({ desde: '2025-01-01', diaDeInicio: '2026-11-01' })).toBe('2025-12-31')
    expect(fraseHastaSumas('2026-11-30', '2026-10-31')).toEqual({ vale: false,
      frase: 'El fichero llega hasta el 30/11/2026, y lo de ERP10 que se compara acaba el 31/10/2026: lo de después lo lleva ya Sumied. Sácalo de ERP10 hasta el 31/10/2026 y súbelo otra vez.' })
    expect(fraseHastaSumas('2026-10-31', '2026-10-31')?.vale).toBe(true)
    expect(fraseHastaSumas(null, '2026-10-31')).toEqual({ vale: true,
      frase: 'El fichero no dice hasta qué día llega: tiene que llegar hasta el 31/10/2026, ni un día más. Lo de después lo lleva ya Sumied y no se compara.' })
  })
  it('lee hasta qué día llega el fichero, de las filas de arriba', () => {
    const f = (arriba: FicheroExcel['hojas'][0]['filas']): FicheroExcel => ({ nombre: 's.xlsx', hojas: [{ nombre: 'Datos', filas: [...arriba,
      [{ t: 's', v: 'Subcuenta' }, { t: 's', v: 'Debe' }], [{ t: 's', v: '57200000' }, { t: 'd', v: '2026-12-31' }]] }] })
    expect(hastaDelFichero(f([[{ t: 's', v: 'Balance de sumas y saldos' }], [{ t: 's', v: 'Desde 01/01/2026 hasta 31/10/2026' }]]))).toBe('2026-10-31')
    expect(hastaDelFichero(f([[{ t: 's', v: 'Fecha inicial' }, { t: 'd', v: '2026-01-01' }, { t: 's', v: 'Fecha final' }, { t: 'd', v: '2026-11-30' }]]))).toBe('2026-11-30')
    expect(hastaDelFichero(f([[{ t: 's', v: 'Balance de sumas y saldos' }]]))).toBe(null)
  })
})
