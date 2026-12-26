// tests/unit/modules/conta/q08/frenteAGocardless.test.ts
//
// Q08 · Paso 3 · «Revisar el cobro» frente a GoCardless: cada tipo de
// diferencia, con su motivo en palabras de la calle, y el Excel con lo mismo.
// Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { CABECERA_EXCEL, extrasDeLasLineas, filasExcel, frenteAGocardless, motivoEnPalabras, pausadasPorSumied } from '@/modules/conta/gestoria/g05/frenteAGocardless'

const MES = '2026-12'
const susc = (gcClienteId: string, importe: number, fecha = '2026-12-04', nombre = 'GESTORIA MENSUAL', estado = 'active') => ({ gcClienteId, nombre, importe, fecha, estado })
const CLIENTES = [
  { gcId: 'CU-IGUAL', nombre: 'Cliente Igual SL', partyId: 'p-igual' },
  { gcId: 'CU-DISTINTO', nombre: 'Cliente Distinto SL', partyId: 'p-distinto' },
  { gcId: 'CU-NUEVO', nombre: 'Cliente Nuevo SL', partyId: null },
  { gcId: 'CU-SUELTO', nombre: 'Cliente Sin Ficha SL', partyId: null },
]
// El nuevo se ató por el Excel de QBO (enlace de una persona); el suelto no tiene ficha.
const ENLACES = [{ gcClienteId: 'CU-NUEVO', partyId: 'p-nuevo', estado: 'atado' }, { gcClienteId: 'CU-SUELTO', partyId: null, estado: 'propuesto' }]
const RECIBOS = [
  { partyId: 'p-igual', cliente: 'Cliente Igual SL', totalCent: 12100 },
  { partyId: 'p-distinto', cliente: 'Cliente Distinto SL', totalCent: 15000 },
  { partyId: 'p-baja', cliente: 'Cliente De Baja SL', totalCent: 9000 },
  { partyId: 'p-fuera', cliente: 'Cliente Este Mes No SL', totalCent: 5000, decision: 'este_mes_no' },
]
const SUSC = [
  susc('CU-IGUAL', 121), susc('CU-DISTINTO', 121), susc('CU-DISTINTO', 40, '2026-12-07', 'Vigilancia de notificaciones'),
  susc('CU-NUEVO', 106), susc('CU-SUELTO', 60.5),
  susc('CU-IGUAL', 99, '2027-01-04'), // de enero: no entra
  susc('CU-IGUAL', 99, '2026-12-04', 'Pausada', 'paused'), // pausada: no entra
]

describe('Q08 · frente a GoCardless: cada diferencia con su motivo', () => {
  const f = frenteAGocardless(MES, RECIBOS, SUSC, CLIENTES, ENLACES)
  const de = (cliente: string) => f.filas.find((x) => x.cliente === cliente)!
  it('igual: el mismo importe los dos', () => {
    expect(de('Cliente Igual SL')).toMatchObject({ sumiedCent: 12100, gcCent: 12100, motivo: null, fechas: ['04/12'] })
  })
  it('importe distinto: suma todas sus suscripciones del mes, con sus días de cargo', () => {
    expect(de('Cliente Distinto SL')).toMatchObject({ sumiedCent: 15000, gcCent: 16100, motivo: 'importe_distinto', fechas: ['04/12', '07/12'] })
  })
  it('nueva en diciembre: GoCardless la cobra y Sumied no tiene recibo (atado por el enlace de una persona)', () => {
    expect(de('Cliente Nuevo SL')).toMatchObject({ partyId: 'p-nuevo', sumiedCent: 0, gcCent: 10600, motivo: 'nueva' })
  })
  it('no se cobra en diciembre: Sumied tiene recibo y GoCardless no cobra; «este mes no» no cuenta', () => {
    expect(de('Cliente De Baja SL')).toMatchObject({ sumiedCent: 9000, gcCent: 0, motivo: 'no_se_cobra' })
    expect(f.filas.find((x) => x.cliente === 'Cliente Este Mes No SL')).toBeUndefined()
  })
  it('sin atar a su ficha: lo que cobra GoCardless a un cliente sin ficha', () => {
    expect(de('Cliente Sin Ficha SL')).toMatchObject({ partyId: null, gcCent: 6050, motivo: 'sin_atar' })
  })
  it('las diferencias arriba (sin atar, nuevas, no se cobran, importe distinto), las iguales debajo; los totales', () => {
    expect(f.diferencias.map((x) => x.motivo)).toEqual(['sin_atar', 'nueva', 'no_se_cobra', 'importe_distinto'])
    expect(f.iguales.map((x) => x.cliente)).toEqual(['Cliente Igual SL'])
    expect(f.cuantas).toEqual({ sin_atar: 1, nueva: 1, no_se_cobra: 1, importe_distinto: 1 })
    expect([f.totalSumiedCent, f.totalGcCent]).toEqual([12100 + 15000 + 9000, 12100 + 16100 + 10600 + 6050])
  })
  it('el motivo, en palabras de la calle', () => {
    expect(['nueva', 'no_se_cobra', 'importe_distinto', 'sin_atar'].map((m) => motivoEnPalabras(m as 'nueva', MES)))
      .toEqual(['Nueva en diciembre', 'No se cobra en diciembre', 'Importe distinto', 'Sin atar a su ficha'])
  })
  it('el Excel, con lo mismo que la pantalla', () => {
    const x = filasExcel(f)
    expect(x).toHaveLength(f.filas.length)
    expect(x[3]).toEqual(['Cliente Distinto SL', 'Importe distinto', 150, 161, 11, '04/12, 07/12', 'GESTORIA MENSUAL | Vigilancia de notificaciones', 0])
    expect(CABECERA_EXCEL).toHaveLength(x[0].length)
  })
})

describe('Los trabajos extra no están en GoCardless y no son una diferencia', () => {
  it('se suman por sus líneas (las que llevan extraId)', () => {
    expect(extrasDeLasLineas([{ importeCent: 12100 }, { importeCent: 2120, extraId: 'e1' }])).toBe(2120)
    expect(extrasDeLasLineas(null)).toBe(0)
  })
  it('cuota y extra: se compara solo la cuota; solo extra: no sale en la comparación; el total cuadra a la vista', () => {
    const f = frenteAGocardless(MES, [
      { partyId: 'p-igual', cliente: 'Cliente Igual SL', totalCent: 14220, extrasCent: 2120 },
      { partyId: 'p-solo', cliente: 'Cliente Solo Extra SL', totalCent: 6360, extrasCent: 6360 },
    ], [susc('CU-IGUAL', 121)], CLIENTES, ENLACES)
    expect(f.diferencias).toEqual([])
    expect(f.iguales).toHaveLength(1)
    expect(f).toMatchObject({ totalSumiedCent: 12100, totalGcCent: 12100, extras: { n: 2, cent: 8480 } })
    expect(filasExcel(f).map((x) => [x[0], x[1], x[2], x[7]])).toEqual([['Cliente Igual SL', 'Igual', 121, 21.2], ['Cliente Solo Extra SL', 'Solo trabajo extra', 0, 63.6]])
  })
  it('una cuota distinta sigue saliendo aunque el extra tape la diferencia', () => {
    const f = frenteAGocardless(MES, [{ partyId: 'p-igual', cliente: 'Cliente Igual SL', totalCent: 12100, extrasCent: 2120 }], [susc('CU-IGUAL', 121)], CLIENTES, ENLACES)
    expect(f.diferencias).toMatchObject([{ motivo: 'importe_distinto', sumiedCent: 9980, gcCent: 12100 }])
  })
})

describe('CAN1 · A quien Sumied le ha pausado sus suscripciones lo cobra Sumied: no es una diferencia', () => {
  const RECIBO_IGUAL = { partyId: 'p-igual', cliente: 'Cliente Igual SL', totalCent: 12100 }
  it('pausado y con nota: «lo cobra Sumied», aparte, sin contar en lo comparado', () => {
    const f = frenteAGocardless(MES, [RECIBO_IGUAL, { partyId: 'p-baja', cliente: 'Cliente De Baja SL', totalCent: 9000 }], [], CLIENTES, ENLACES, ['CU-IGUAL'])
    expect(f.loCobraSumied).toMatchObject({ cent: 12100, filas: [{ cliente: 'Cliente Igual SL', sumiedCent: 12100, gcCent: 0, motivo: null }] })
    // Al que no se le ha pausado nada y GoCardless no cobra, se sigue diciendo.
    expect(f.diferencias).toMatchObject([{ cliente: 'Cliente De Baja SL', motivo: 'no_se_cobra' }])
    // El total cuadra a la vista: lo de Sumied más lo comparado es todo lo que cobra Sumied (norma 9).
    expect(f.loCobraSumied.cent + f.totalSumiedCent).toBe(21100)
  })
  it('si GoCardless aún le cobra algo ese mes, se compara como siempre', () => {
    const f = frenteAGocardless(MES, [RECIBO_IGUAL], [susc('CU-IGUAL', 40)], CLIENTES, ENLACES, ['CU-IGUAL'])
    expect([f.loCobraSumied.filas.length, f.diferencias[0].motivo]).toEqual([0, 'importe_distinto'])
  })
  it('pausado, atado por el enlace de una persona; y pausado sin nota: no sale', () => {
    const f = frenteAGocardless(MES, [{ partyId: 'p-nuevo', cliente: 'Cliente Nuevo SL', totalCent: 10600 }], [], CLIENTES, ENLACES, ['CU-NUEVO', 'CU-IGUAL', 'CU-SUELTO'])
    expect(f.loCobraSumied.filas.map((x) => x.cliente)).toEqual(['Cliente Nuevo SL'])
    expect(f.filas).toEqual([])
  })
  it('el Excel: «Lo cobra Sumied», sin diferencia, y su trabajo extra una sola vez', () => {
    const f = frenteAGocardless(MES, [{ ...RECIBO_IGUAL, totalCent: 14220, extrasCent: 2120 }], [], CLIENTES, ENLACES, ['CU-IGUAL'])
    expect(filasExcel(f)).toEqual([['Cliente Igual SL', 'Lo cobra Sumied', 121, 0, null, '', '', 21.2]])
  })
  it('quién está pausado por Sumied: lo dice el registro, por lo último que se hizo', () => {
    const paso = (suscripcion: string, accion: string, estado: string, cuando: string) => ({ suscripcion, accion, estado, cuando })
    expect(pausadasPorSumied(['SB1', 'SB2', 'SB3', 'SB4', 'SB5'], [
      paso('SB1', 'pausar', 'hecha', '2026-12-29T10:00'), paso('SB1', 'pausar', 'saltada', '2026-12-29T11:00'),
      paso('SB2', 'pausar', 'hecha', '2026-12-29T10:00'), paso('SB2', 'reanudar', 'hecha', '2026-12-30T10:00'), // otro la volvió a pausar en GoCardless
      paso('SB3', 'pausar', 'sin_respuesta', '2026-12-29T10:00'), paso('SB3', 'reanudar', 'fallo', '2026-12-29T12:00'),
      paso('SB4', 'pausar', 'fallo', '2026-12-29T10:00'), // SB5: pausada por otros, sin registro
      paso('SB9', 'pausar', 'hecha', '2026-12-29T10:00'), // ya no está en pausa
    ])).toEqual(['SB1', 'SB3'])
  })
})
