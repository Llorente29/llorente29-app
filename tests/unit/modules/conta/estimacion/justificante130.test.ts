// P130 (16/12) · Leer el 130 presentado de su justificante en PDF. Los trozos imitan la forma del justificante de la
// AEAT que saca ERP10 (las cajas de las casillas en x≈464, los importes alineados a la derecha en x≈520 y la misma fila
// con 1–3 puntos de diferencia). Datos INVENTADOS (NIF 12345678Z, justificante y CSV de prueba).
import { describe, expect, it } from 'vitest'
import { JustificanteNoLeido, leerJustificante130, type PaginaTexto, type Trozo } from '@/modules/conta/estimacion/justificante130'

const tz = (x: number, y: number, str: string): Trozo => ({ x, y, str })

function justificante(o: { c01?: string; c07?: string; sinFecha?: boolean; periodo?: string } = {}): PaginaTexto[] {
  const hoja: Trozo[] = [
    tz(60, 800, 'INFORMACIÓN DE LA PRESENTACIÓN DE LA DECLARACIÓN'), tz(400, 790, 'Modelo 130'),
    ...(o.sinFecha ? [] : [tz(62, 683, 'Presentación realizada el:'), tz(185, 683, ' 09-10-2030 a las 12:06:45')]),
    tz(62, 643, 'Código Seguro de Verificación:'), tz(211, 643, ' PRUEBA0000000001'),
    tz(62, 623, 'Número de justificante:'), tz(173, 623, ' 1300000000001'),
    tz(62, 553, 'NIF Presentador:'), tz(143, 553, ' 12345678Z'),
  ]
  const modelo: Trozo[] = [
    tz(225, 804, 'Impuesto sobre la Renta de las Personas Físicas'), tz(206, 777, 'Pago fraccionado'), tz(524, 778, '130'),
    tz(55, 732, '12345678Z'), tz(375, 731, 'Ejercicio'), tz(490, 731, 'Período ...'), tz(427, 730, '2030'), tz(535, 730, o.periodo ?? '3T'),
    tz(398, 675, 'Número justificante: 1300000000001'),
    tz(50, 606, 'Ingresos computables correspondientes al conjunto'), tz(464, 606, '01'), tz(522, 604, o.c01 ?? '41.557,91'),
    tz(50, 594, 'Gastos fiscalmente deducibles'), tz(464, 594, '02'), tz(522, 592, '26.488,32'),
    // «Rendimiento neto ( 01 – 02 )»: los números del texto no son la caja; el importe es de la caja más cercana (la 03).
    tz(50, 582, 'Rendimiento neto ('), tz(109, 582, '01 –'), tz(128, 582, '02'), tz(464, 582, '03'), tz(522, 580, '15.069,59'),
    tz(50, 570, '20 por 100 del importe de la casilla'), tz(160, 570, '03'), tz(297, 570, '03'), tz(464, 570, '04'), tz(527, 568, '3.013,92'),
    tz(68, 546, 'De los trimestres anteriores'), tz(286, 546, '07'), tz(430, 546, '16'), tz(464, 546, '05'),
    tz(464, 522, '06'), tz(527, 520, '5.089,96'),
    tz(50, 498, 'Pago fraccionado previo del trimestre'), tz(182, 498, '04 –'), tz(464, 498, '07'), tz(523, 496, o.c07 ?? '-2.076,04'),
    ...['08', '09', '10', '11', '12', '13', '14', '15', '16', '17', '18'].map((k, i) => tz(464, 462 - i * 12, k)),
    tz(50, 269, 'Resultado de la autoliquidación'), tz(160, 269, '17 –'), tz(464, 269, '19'), tz(545, 269, '0,00'),
  ]
  return [{ trozos: hoja }, { trozos: modelo }]
}

describe('leerJustificante130', () => {
  it('lee las casillas, la fecha, el justificante y el CSV; lo que no trae importe es 0', () => {
    const j = leerJustificante130(justificante())
    expect(j.ejercicio).toBe(2030)
    expect(j.trimestre).toBe(3)
    expect(j.presentadoEl).toBe('2030-10-09')
    expect(j.justificante).toBe('1300000000001')
    expect(j.csv).toBe('PRUEBA0000000001')
    expect(j.nifs).toContain('12345678Z')
    expect(j.casillas).toMatchObject({ '01': 4155791, '02': 2648832, '03': 1506959, '04': 301392, '05': 0, '06': 508996, '07': -207604, '12': 0, '19': 0 })
  })

  it('no guarda nada si las cifras no casan entre sí', () => {
    expect(() => leerJustificante130(justificante({ c01: '41.557,92' }))).toThrow(/03 ≠ 01 − 02/)
    expect(() => leerJustificante130(justificante({ c07: '-2.076,05' }))).toThrow(/07 ≠ 04 − 05 − 06/)
  })

  it('sin fecha de presentación no consta como presentado', () => {
    expect(() => leerJustificante130(justificante({ sinFecha: true }))).toThrow(JustificanteNoLeido)
  })

  it('el periodo sale del documento (2T)', () => {
    expect(leerJustificante130(justificante({ periodo: '2T' })).trimestre).toBe(2)
  })

  it('un PDF que no es un 130 no se lee', () => {
    expect(() => leerJustificante130([{ trozos: [tz(50, 700, 'Modelo 303'), tz(50, 680, 'Autoliquidación')] }])).toThrow(/modelo 130/)
  })

  // El PDF de la propia Sede: los rótulos y los números de las casillas van dibujados. Solo salen los importes, cada uno en su fila fija.
  const sede = (importes: Record<number, string>, o: { csv?: string; x?: number; anio?: string; y?: number } = {}): PaginaTexto[] => [
    justificante()[0],
    { trozos: [tz(398, 674.6, 'Número justificante: 1300000000001'), tz(55.3, 732.1, '12345678Z'), tz(55.4, 667.8, 'PRUEBA INVENTADA'), tz(428, o.y ?? 729.6, o.anio ?? '2026'), tz(535.5, 729.6, '3T'),
      ...Object.entries(importes).map(([y, v]) => tz(Number(y) === 213.8 ? 196.3 : o.x ?? 527.4, Number(y), v)),
      tz(163.4, 19.9, 'La autenticidad de este documento puede ser comprobada mediante el Código Seguro'), tz(176.5, 10, `de Verificación ${o.csv ?? 'PRUEBA0000000001'} en https://sede.agenciatributaria.gob.es`)] },
  ]
  const BIEN = { 603.6: '10.000,00', 591.96: '4.000,00', 580.08: '6.000,00', 568.2: '1.200,00', 544.8: '500,00', 520.3: '100,00', 496.1: '600,00', 388.3: '600,00', 376.6: '75,00', 364.7: '525,00', 304.9: '525,00', 268.7: '525,00', 213.8: '525,00' }

  it('lee el PDF de la Sede, que no trae escritos los números de las casillas', () => {
    const j = leerJustificante130(sede(BIEN))
    expect(j).toMatchObject({ ejercicio: 2026, trimestre: 3, presentadoEl: '2030-10-09', csv: 'PRUEBA0000000001', justificante: '1300000000001', nifDeclarante: '12345678Z' })
    expect(j.casillas).toMatchObject({ '01': 1000000, '02': 400000, '03': 600000, '04': 120000, '05': 50000, '06': 10000, '07': 60000, '08': 0, '11': 0, '12': 60000, '13': 7500, '14': 52500, '15': 0, '16': 0, '17': 52500, '18': 0, '19': 52500 })
  })

  it('del PDF de la Sede no se guarda nada si algo está fuera de su sitio o no casa', () => {
    expect(() => leerJustificante130(sede({ ...BIEN, 556: '1,00' }))).toThrow(/no están donde van/)
    expect(() => leerJustificante130(sede(BIEN, { x: 300 }))).toThrow(/no están donde van/)
    expect(() => leerJustificante130(sede({ ...BIEN, 544.8: '5OO,0' }))).toThrow(/no están donde van/)
    expect(() => leerJustificante130(sede({ ...BIEN, 568.2: '1.300,00' }))).toThrow(/no están donde van/)
    expect(() => leerJustificante130(sede({ ...BIEN, 213.8: '524,00' }))).toThrow(/no están donde van/)
    expect(() => leerJustificante130(sede({ ...BIEN, 544.8: '501,00' }))).toThrow(/07 ≠ 04 − 05 − 06/)
  })

  it('un impreso que no es el medido no se lee, aunque detrás venga otra página con casillas', () => {
    const otra = justificante()[1]
    expect(() => leerJustificante130(sede(BIEN, { anio: '2027' }))).toThrow(/no están donde van/)
    expect(() => leerJustificante130([...sede(BIEN, { y: 719 }), otra])).toThrow(/no están donde van/)
  })

  it('un borrador del 130 detrás de la presentación de otro modelo no es un 130 presentado', () => {
    const [hoja, modelo] = justificante()
    const hoja303: PaginaTexto = { trozos: hoja.trozos.map((t) => t.str === 'Modelo 130' ? { ...t, str: 'Modelo 303' } : t) }
    const borrador: PaginaTexto = { trozos: [...modelo.trozos, tz(100, 830, 'Borrador no válido para su presentación')] }
    expect(() => leerJustificante130([hoja303, borrador])).toThrow(/modelo 130/)
    expect(() => leerJustificante130([hoja303, modelo])).toThrow(/modelo 130/)
    expect(() => leerJustificante130([borrador])).toThrow(JustificanteNoLeido)
    expect(() => leerJustificante130([{ trozos: [...hoja.trozos, tz(100, 830, 'Borrador no válido para su presentación')] }, modelo])).toThrow(JustificanteNoLeido)
  })

  it('si el pie lleva otro CSV, el modelo no es de esa hoja', () => {
    expect(() => leerJustificante130(sede(BIEN, { csv: 'PRUEBA0000000002' }))).toThrow(JustificanteNoLeido)
  })

  it('el borrador de otro modelo pegado detrás no estorba', () => {
    const borrador: PaginaTexto = { trozos: [tz(100, 800, 'Borrador no válido para su presentación'), tz(464, 600, '10'), tz(520, 600, '99,00')] }
    expect(leerJustificante130([...justificante(), borrador]).casillas['01']).toBe(4155791)
  })
})
