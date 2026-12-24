// EP1 · ¿Un cargo suelto de GoCardless repite la cuota? (supabase/functions/_shared/cobro/repetido.ts). Los conceptos tienen la forma de los
// reales de julio de 2026 a enero de 2027 (medidos el 24/12); clientes inventados (T11).
import { describe, expect, it } from 'vitest'
import { hablaDeLaCuota, loQueRepite } from '../../../../../supabase/functions/_shared/cobro/repetido'

const n = (mes: string, texto: string, cliente = 'Cliente Inventado, S.L.') => ({ mes, importeCent: 5300, lineas: [{ texto, importeCent: 5300 }], cliente })

describe('EP1 · el concepto habla de la cuota', () => {
  it.each([
    ['SERVICIOS MENSUALES', 'Autónomos'], ['Cuota enero', 'Autónomos'], ['GESTORIA MENSUAL CLIENTE INVENTADO', 'Sociedades'], ['cuota diciembre', 'Autónomos'],
    ['Gestoría', 'Autónomos'], ['Servicios contables', 'Autónomos'], ['', 'Autónomos'], [null, 'Autónomos'], ['CLIENTE INVENTADO SL', 'Autónomos'], ['Oficina virtual', 'Oficina Virtual'],
  ])('«%s» repite la cuota de enero', (concepto, linea) => { expect(hablaDeLaCuota(concepto, n('2027-01', linea))).toBe(true) })

  it.each([
    ['2027-01', 'RENOVACION CERTIFICADO DIGITAL'], ['2027-01', 'GESTORIA NOVIEMBRE CLIENTE INVENTADO ACUERDO A COBRAR EN ENERO'],
    ['2026-12', 'REGISTRO DE MARCA CLIENTE INVENTADO'], ['2026-12', 'Cuota Gestoria OCtubre 2026'], ['2026-12', 'PRESENTACION MODELO 600 PRESTAMO ENTRE SOCIO Y SOCIEDAD'],
    ['2026-08', 'TRAMITE DE PRECONRATO PERSONA INVENTADA'], ['2026-08', 'Cambio de Tramo Persona Inventada'], ['2026-07', 'Precontrato Cliente Inventado SL  PARTE 2/2'],
    ['2026-07', 'GESTORIA MENSUAL MAYO (COBRADO EN JUNIO)'], ['2027-01', 'Baja de autónomo'], ['2027-01', 'Cuota pendiente'], ['2027-01', 'Trabajo extra NC-2027-00001'],
  ])('en %s, «%s» es otra cosa', (mes, concepto) => { expect(hablaDeLaCuota(concepto, n(mes, 'GESTORIA MENSUAL'))).toBe(false) })
})

describe('EP1 · hacen falta las dos cosas: importe y concepto', () => {
  it('otro importe no repite, aunque hable de la cuota', () => {
    expect(loQueRepite(n('2027-01', 'Autónomos'), { importeCent: 6050, fecha: '2027-01-04', concepto: 'GESTORIA MENSUAL' })).toBeNull()
    expect(loQueRepite(n('2027-01', 'Autónomos'), { importeCent: 5300, fecha: '2027-01-04', concepto: 'GESTORIA MENSUAL' })).toEqual({ linea: null })
  })
})
