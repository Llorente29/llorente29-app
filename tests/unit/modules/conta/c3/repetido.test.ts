// EP1 · ¿Un cargo suelto de GoCardless repite la cuota? (supabase/functions/_shared/cobro/repetido.ts). Los conceptos tienen la forma de los
// reales de julio de 2026 a enero de 2027 (medidos el 24/12); clientes inventados (T11).
import { describe, expect, it } from 'vitest'
import { hablaDeLaCuota, loQueRepite, sueltoRepetido } from '../../../../../supabase/functions/_shared/cobro/repetido'

const n = (mes: string, texto: string, cliente = 'Cliente Inventado, S.L.') => ({ mes, importeCent: 5300, lineas: [{ texto, importeCent: 5300 }], cliente })

describe('EP1 · el concepto habla de la cuota', () => {
  it.each([
    ['SERVICIOS MENSUALES', 'Autónomos'], ['Cuota enero', 'Autónomos'], ['GESTORIA MENSUAL CLIENTE INVENTADO', 'Sociedades'], ['cuota diciembre', 'Autónomos'],
    ['Gestoría', 'Autónomos'], ['Servicios contables', 'Autónomos'], ['', 'Autónomos'], [null, 'Autónomos'], ['CLIENTE INVENTADO SL', 'Autónomos'], ['Oficina virtual', 'Oficina Virtual'],
    // En la duda, para: palabras que no se reconocen.
    ['Gestión enero', 'Autónomos'], ['Nóminas ene.', 'Autónomos'], ['Honorarios profesionales', 'Autónomos'], ['Impuestos', 'Autónomos'],
    // Se llama como algo de su nota, aunque la palabra suene a trámite.
    ['Altas y bajas de trabajadores', 'Altas y bajas de trabajadores'], ['Presentación de impuestos', 'Presentación de impuestos'],
  ])('«%s» repite la cuota de enero', (concepto, linea) => { expect(hablaDeLaCuota(concepto, n('2027-01', linea))).toBe(true) })

  it.each([
    ['2027-01', 'RENOVACION CERTIFICADO DIGITAL'], ['2027-01', 'GESTORIA NOVIEMBRE CLIENTE INVENTADO ACUERDO A COBRAR EN ENERO'],
    ['2026-12', 'REGISTRO DE MARCA CLIENTE INVENTADO'], ['2026-12', 'Cuota Gestoria OCtubre 2026'], ['2026-12', 'PRESENTACION MODELO 600 PRESTAMO ENTRE SOCIO Y SOCIEDAD'],
    ['2026-08', 'TRAMITE DE PRECONRATO PERSONA INVENTADA'], ['2026-08', 'Cambio de Tramo Persona Inventada'], ['2026-07', 'Precontrato Cliente Inventado SL  PARTE 2/2'],
    ['2026-07', 'GESTORIA MENSUAL MAYO (COBRADO EN JUNIO)'], ['2027-01', 'Baja de autónomo'], ['2027-01', 'Cuota pendiente'], ['2027-01', 'Trabajo extra NC-2027-00001'],
    ['2027-01', 'Cuota nov.'], ['2027-01', 'Requerimiento Inspección AEAT (2022-2024)'], ['2027-01', 'GESTION LABORAL ULTIMO MES (FINIQUITO)'], ['2027-01', 'NOTA SIMPLE REGISTRO MERCANTIL'], ['2027-01', 'Plan de pagos cuota 2'], ['2027-01', 'Cuota 2 aplazamiento'],
  ])('en %s, «%s» es otra cosa', (mes, concepto) => { expect(hablaDeLaCuota(concepto, n(mes, 'GESTORIA MENSUAL'))).toBe(false) })
})

it('EP1 · el nombre del cliente o el de su suscripción no dicen que sea otra cosa', () => {
  expect(hablaDeLaCuota('Cuota enero Registro Inventado SL', n('2027-01', 'Autónomos', 'Registro Inventado, S.L.'))).toBe(true)
  expect(hablaDeLaCuota('GESTORIA MENSUAL ABRIL INVENTADA', n('2027-01', 'Autónomos', 'Abril Inventada'))).toBe(true)
  expect(hablaDeLaCuota('Renovación certificado', { ...n('2027-01', 'Autónomos'), conceptos: ['Renovación de certificado'] })).toBe(true)
})

describe('EP1 · hacen falta las dos cosas: importe y concepto', () => {
  it('otro importe no repite, aunque hable de la cuota', () => {
    expect(loQueRepite(n('2027-01', 'Autónomos'), { importeCent: 6050, fecha: '2027-01-04', concepto: 'GESTORIA MENSUAL' })).toBeNull()
    expect(loQueRepite(n('2027-01', 'Autónomos'), { importeCent: 5300, fecha: '2027-01-04', concepto: 'GESTORIA MENSUAL' })).toBe('su cuota')
  })
  it('repite también una línea, o varias juntas, de una nota que lleva algo más', () => {
    const nota = { ...n('2027-01', 'Autónomos'), importeCent: 12560, lineas: [{ texto: 'Autónomos', importeCent: 5300 }, { texto: 'Laboral', importeCent: 2420 }, { texto: 'Certificado', importeCent: 4840 }] }
    const de = (importeCent: number, concepto = 'Cuota enero') => loQueRepite(nota, { importeCent, fecha: '2027-01-04', concepto })
    expect([de(12560), de(5300), de(7720), de(6000)]).toEqual(['su cuota', '«Autónomos» de su nota', 'varias líneas de su nota juntas', null])
    expect(de(7720, 'Modelo 600')).toBeNull()
    expect(sueltoRepetido(nota, [{ importeCent: 7720, fecha: '2027-01-04', concepto: 'Cuota enero' }])?.porque).toMatch(/^En GoCardless ya hay un cargo suelto de 77,20 € el 04\/01 \(«Cuota enero»\), igual que varias líneas de su nota juntas: se le cobraría dos veces/)
  })
})
