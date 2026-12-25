// tests/unit/modules/conta/renta/fiscales.test.ts
//
// REN21 · Los datos fiscales de Hacienda, con un fichero inventado hecho con su propio diseño.
import { describe, expect, it } from 'vitest'
import diseno from '@/modules/conta/renta/fiscales/diseno2025.json'
import { centimos, dia, leerFichero, type Codigo } from '@/modules/conta/renta/fiscales/leer'
import { datosDeHacienda } from '@/modules/conta/renta/fiscales/aRenta'
import { errorIngresos, ingresosParaElMotor, leerIngresos } from '@/modules/conta/renta/prerenta/ingresos'

const veces: Record<string, number> = {}
function linea(codigo: Codigo, campos: Record<string, string | number>, tipo = '2') {
  veces[codigo] = (veces[codigo] ?? 0) + 1
  const celdas = Array<string>(600).fill(' ')
  const pon = (en: number, v: string) => [...v].forEach((x, i) => { celdas[en - 1 + i] = x })
  pon(1, tipo); pon(2, codigo + String(veces[codigo]).padStart(7 - codigo.length, '0'))
  const sin = new Set(Object.keys(campos))
  for (const c of diseno[codigo].campos) {
    const [n, a, b] = c.split('|')
    if (!sin.delete(n)) continue
    const v = campos[n], t = typeof v === 'number' ? (v < 0 ? 'N' + String(-v).padStart(Number(b) - 1, '0') : String(v).padStart(Number(b), '0')) : v
    if (t.length > Number(b)) throw new Error(`${n}: no cabe`)
    pon(Number(a), t)
  }
  if (sin.size) throw new Error(`${codigo}: no existe ${[...sin].join(', ')}`)
  return celdas.join('').trimEnd()
}
const fichero = (...ls: string[]) => ['0DDFF2025', '1', ...ls, '999'].join('\r\n')
const leer = (...ls: string[]) => datosDeHacienda(leerFichero(fichero(...ls)))
const RC = '9872023VH5797S0001WX'

describe('el fichero', () => {
  it('uno que no es, o cortado a medias, no se lee', () => {
    expect(() => leerFichero('<html>Error 5001</html>')).toThrow('No es un fichero')
    expect(() => leerFichero('0DDFF2025\n1')).toThrow('incompleto')
  })
  it('importes en céntimos, con la N de los negativos, y fechas', () => {
    expect([centimos('N000000010000'), centimos('0000000001234'), centimos('')]).toEqual([-10000, 1234, 0])
    expect(() => centimos('12,30')).toThrow('no se entiende')
    expect([dia('20150301'), dia('00000000')]).toEqual(['2015-03-01', null])
  })
  it('un código que no conoce se dice, no se salta', () => {
    expect(leer('2ZZZ0001 algo').mirar).toEqual([{ titulo: 'Dato nuevo de Hacienda', que: 'Código ZZZ0001: Sumied no lo conoce.' }])
  })
})

describe('de Hacienda a la renta', () => {
  it('quién es, su cuenta, su familia y su familia numerosa', () => {
    const d = leer(
      linea('DG', { 'Estado civil': '2' }, '3'),
      linea('TI', { NIF: '12345678Z', 'Apellidos y Nombre': 'PRUEBA INVENTADA UNO', 'Fecha de nacimiento': '19850101', Sexo: 'M', 'Comunidad autónoma': '12', IBAN: 'ES9121000418450200051332' }, '3'),
      linea('DE', { 'Apellidos y nombre': 'HIJO INVENTADO', 'Fecha de nacimiento': '20150301', 'Vinculación': 'A', 'Volumen de rentas': 0 }, '3'),
      linea('DE', { 'Apellidos y nombre': 'HIJA INVENTADA', 'Fecha de nacimiento': '20250301', 'Vinculación': 'D', 'NIF otro progenitor': '22222222J', 'Apellidos y nombre otro progenitor': 'OTRO INVENTADO', 'Sexo otro progenitor': 'H' }, '3'),
      linea('FA', { 'Tipo de familia numerosa': 'E', 'Número de identificación familia numerosa': '28/0000/2016' }),
    )
    expect(d.titular).toMatchObject({ nif: '12345678Z', sexo: 'M', estadoCivil: 'casado', comunidad: 'madrid', iban: 'ES9121000418450200051332', nacimiento: '1985-01-01' })
    expect(d.hijos).toMatchObject([{ nombre: 'HIJO INVENTADO', deLosDos: true, recienNacido: false, otro: null }, { recienNacido: true, otro: { nif: '22222222J', sexo: 'H' } }])
    expect(d.numerosa).toEqual({ titulo: '28/0000/2016', especial: true })
  })
  it('sueldos juntos por pagador, bancos, planes, donativos e hipoteca: lo que recibe el motor', () => {
    const nomina = { 'NIF pagador': 'B00000000', 'Nombre del pagador': 'EMPRESA INVENTADA SL' }
    const d = leer(
      linea('TI', { NIF: '12345678Z', 'Fecha adquisición vivienda habitual': '20090404', 'Número de préstamo hipotecario': 'ES00INVENTADO0001', 'Deducción en vivienda ejercicio anterior': '1' }, '3'),
      linea('RTA', { ...nomina, 'Clave y Subclave de percepcion': 'A', 'Percepciones dinerarias': 2_900_000, Retenciones: 440_000, 'Gastos deducibles': 190_500 }),
      linea('RTA', { ...nomina, 'Clave y Subclave de percepcion': 'A', 'Percepciones dinerarias': 0, 'Retribucion dineraria por Incapacidad Laboral': 100_000, 'Retencion Incapacidad Laboral': 10_000 }),
      linea('RTA', { 'NIF pagador': 'Q00000000', 'Clave y Subclave de percepcion': 'C1', 'Percepciones dinerarias': 50_000 }),
      linea('CB', { 'Rendimientos dinerarios': 10_000, Retenciones: 1_900 }), linea('REA', { 'Clave y subclave': 'A02', 'Importe Integro': 20_000, 'Retención': 3_800 }), linea('REA', { 'Clave y subclave': 'GAS', 'Gastos deducibles': 1_000 }),
      linea('PP', { Clave: 'A', Subclave: '01', 'Aportación': 120_000 }), linea('DN', { Importe: 30_000, 'Recurrencia donativo': '1' }),
      linea('PHD', { 'Capital amortizado': 500_000, Intereses: 100_000, 'Gastos financieros': 5_000 }), linea('PHM', { 'Minoración del principal por la entidad': 5_000 }),
    )
    expect(d.mirar).toEqual([])
    expect(d.hipoteca).toEqual({ compra: '2009-04-04', prestamo: 'ES00INVENTADO0001' })
    const i = leerIngresos(d.ingresos)
    expect(i).toEqual(d.ingresos)
    expect(errorIngresos(i, 2025, false)).toBeNull()
    expect(ingresosParaElMotor(i, undefined, { ejercicio: 2025, quien: 'p', discapacidad: null })).toMatchObject({
      entrada: { '0003': 3_050_000, '0013': 190_500, '0596': 450_000, '0027': 10_000, '0029': 20_000, '0037': 1_000, '0597': 5_700 },
      datos: { previsionSocial: { propias: 120_000 }, viviendaHabitual: [{ pagado: 600_000 }] }, donativos: 30_000,
    })
  })
  it('casas: la suya no se imputa, la vacía sí con su parte, y la alquilada pide lo cobrado', () => {
    const casa = { 'Referencia Catastral (NRC)': RC, 'Vía': 'INVENTADA', 'Número': '0012', Municipio: 'MADRID', 'Clase bien': 'UR', Clave: 'V', 'Valor catastral total': 10_000_000, 'Valor catastral construcción': 6_000_000, 'Marca valor catastral revisado': 'S', 'Codigo derecho': 'PR', 'Días': '365' }
    const d = leer(
      linea('UR', { ...casa, '% Participación': '10000', 'Marca de Uso': 'H' }), linea('UR', { ...casa, '% Participación': '05000', 'Marca de Uso': 'O' }), linea('UR', { ...casa, '% Participación': '03333', 'Marca de Uso': 'O', 'Marca valor catastral revisado': 'N' }),
      linea('UR', { ...casa, '% Participación': '10000', 'Marca de Uso': 'A' }), linea('AMI', { 'Referencia Catastral': RC, 'Tipo de adquisición': '2', 'Fecha de adquisición': '20100505', 'Importe de la adquisición': 15_000_000, 'Gastos en la adquisición': 1_000_000 }),
    )
    expect(d.ingresos.listas.casas).toEqual([{ uso: 'disposicion', dias: 365, catastral: 10_000_000, parte: 50 }, { uso: 'disposicion', dias: 365, antiguo: 1, catastral: 3_333_000 }])
    expect(d.casas.map((c) => c.uso)).toEqual(['habitual', 'disposicion', 'disposicion', 'alquilada'])
    expect(d.casas[3]).toMatchObject({ referencia: RC, propiedad: 100, construccion: 6_000_000, compra: { fecha: '2010-05-05', coste: 15_000_000, gastos: 1_000_000, heredada: true } })
    expect(d.mirar).toEqual([{ titulo: 'Casa alquilada', que: 'INVENTADA 12, MADRID: falta lo cobrado y los gastos.' }])
  })
  it('fondos vendidos, pérdidas de otros años y lo que se compara con sus libros', () => {
    const d = leer(
      linea('FIC', { 'Nombre del Fondo': 'FONDO INVENTADO', 'Importe de la Venta': 500_000, Ganancia: 50_000 }), linea('FIE', { 'Importe enajenación': 100_000, 'Pérdida': 20_000, 'Ganancia Pat. Reducidad (DT9ª Ley 35/2006)': 'B' }),
      linea('PDC', { 'Importe 2023': 30_000, 'Importe 2024': 0 }), linea('RTC', { 'Clave y subclave': 'G1', 'Retribución dineraria': 2_000_000, 'Retención': 300_000 }),
      linea('PF', { Modelo: '130', Tipo: 'I', Importe: 40_000 }), linea('PF', { Modelo: '130', Tipo: 'N', Importe: 0 }), linea('CT', { Importe: 360_000 }),
    )
    expect(d.ingresos.listas.ventas).toEqual([{ clase: 'fondo', venta: 500_000, compra: 450_000 }, { clase: 'fondo', venta: 100_000, compra: 120_000 }])
    expect(d.ingresos.listas.pendientes).toEqual([{ clase: 'perdida_ahorro', ano: 2023, importe: 30_000 }])
    expect(d.actividad).toEqual({ cobrado: 2_000_000, retenido: 300_000, pagosACuenta: 40_000, cuotas: 360_000 })
  })
  it('lo que no sabe repartir lo dice con su nombre y su importe', () => {
    expect(leer(linea('IP', { 'Nombre del Declarante': 'AYUNTAMIENTO INVENTADO', Importe: 123_456 })).mirar).toEqual([{ titulo: 'Subvenciones', que: 'AYUNTAMIENTO INVENTADO: 1.234,56 €' }])
  })
})
