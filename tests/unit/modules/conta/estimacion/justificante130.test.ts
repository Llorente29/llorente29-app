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
})
