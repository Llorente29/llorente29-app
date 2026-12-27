// NOM1c · El sueldo que sale de la tabla del convenio. Convenios, categorías e importes, inventados; las cuentas están hechas a mano.
import { describe, expect, it } from 'vitest'
import { calcularBruto, type Bruto, type DatosBruto, type FilaCondicion, type FilaPactada } from '../../../supabase/functions/_shared/nomina/bruto.ts'
import type { FilaConcepto } from '../../../supabase/functions/_shared/nomina/conceptos.ts'
import type { AntiguedadConvenio, ImporteConvenio, PagaConvenio, TablaConvenio } from '../../../supabase/functions/_shared/nomina/convenio.ts'

const c = (codigo: string, x: Partial<FilaConcepto> = {}): FilaConcepto => ({
  codigo, propio: false, padre: null, padre_base: null, desde: '2023-01-01', nombre: codigo.replaceAll('_', ' '), clase: 'salarial', cotiza_cc: 'si', cotiza_at: 'si', tributa: 'si',
  exento_clave: null, exento_ambito: null, exento_por: null, hora_extra: null, liquidacion: 'mes', en_extra: false, en_vacaciones: true, en_it: true, proporcional: 'dias', formula: null,
  cra: '0001', cuenta: '640', orden: 10, norma: null, nota: null, por_revisar: false, ...x,
})
const CONCEPTOS = [
  c('salario_base', { en_extra: true }), c('antiguedad', { en_extra: true, orden: 20 }), c('plus_convenio', { orden: 30 }), c('plus_transporte', { clase: 'no_salarial', orden: 90 }), c('prorrata_pagas', { orden: 110 }),
  c('1', { propio: true, padre: 'salario_base', padre_base: true, en_extra: true }), c('704', { propio: true, padre: 'plus_convenio', padre_base: true, orden: 30 }),
]
const importe = (concepto: string, valor: number, x: Partial<ImporteConvenio> = {}): ImporteConvenio => ({ concepto, nombre: null, importe: valor, unidad: 'mes', meses: 12, ...x })
const paga = (nombre: string, x: Partial<PagaConvenio> = {}): PagaConvenio => ({ nombre, conceptos: null, dias: 30, prorratea: null, ...x })
const tabla = (x: Partial<TablaConvenio> = {}): TablaConvenio => ({
  codigo: '900', categoria: '12', desde: '2025-01-01', hasta: null, grupo: 5, importes: [importe('1', 1200), importe('704', 190, { meses: 11 })], pagas: [paga('Junio'), paga('Diciembre')], antiguedad: { tipo: 'no', tramos: [], cuenta: null }, ...x,
})
/** Cobra por días y con tres pagas, como en el transporte. */
const POR_DIAS = tabla({ grupo: 8, importes: [importe('1', 40, { unidad: 'dia' }), importe('704', 240)], pagas: ['Navidad', 'Julio', 'Beneficios'].map((n) => paga(n, { conceptos: ['salario_base', 'plus_convenio', 'antiguedad'] })) })
const condicion = (x: Partial<FilaCondicion> = {}): FilaCondicion =>
  ({ vigente_desde: '2024-01-10', vigente_hasta: null, grupo_cotizacion: '5', jornada: 'completa', coef_parcial: null, horas_semana: null, pagas_anuales: 14, pagas_prorrateadas: true, convenio_codigo: '900', categoria: '12', ...x })
const pactado = (valor: number, x: Partial<FilaPactada> = {}): FilaPactada =>
  ({ concepto_codigo: 'salario_base', importe: valor, periodicidad: 'paga', origen: 'pactado', vigente_desde: '2024-01-10', vigente_hasta: null, lote_id: null, ...x })
const DATOS: DatosBruto = {
  anio: 2026, mes: 3, contrato: { fecha_alta: '2024-01-10', fecha_fin_prevista: null, fecha_baja: null, antiguedad_reconocida: null }, condiciones: [condicion()], salario: [], conceptos: CONCEPTOS, horasDia: 8, festivos: [], ausencias: [], tablas: [tabla()],
}
const bruto = (x: Partial<DatosBruto> = {}): Bruto => { const r = calcularBruto({ ...DATOS, ...x }); if (!r.ok) throw new Error(r.faltan.join(' ')); return r.bruto }
const faltan = (x: Partial<DatosBruto> = {}): string[] => { const r = calcularBruto({ ...DATOS, ...x }); return r.ok ? [] : r.faltan }
const lineas = (b: Bruto) => Object.fromEntries(b.calculo.lineas.map((l) => [l.codigo, l.centimos]))
const desdeAlta = (fecha_alta: string) => ({ contrato: { ...DATOS.contrato, fecha_alta }, condiciones: [condicion({ vigente_desde: fecha_alta })] })
const VACACIONES = expect.stringContaining('11 meses al año')

describe('sin salario pactado, lo de la tabla', () => {
  it('sueldo, plus y la parte de las pagas', () => {
    // 1.200 × 2 / 12 = 200. Al año: 1.200 × 14 + 190 × 11 = 18.890.
    const b = bruto()
    expect(lineas(b)).toEqual({ 1: 120000, 704: 19000, prorrata_pagas: 20000 })
    expect(b.anual).toBe(1889000)
    expect(b.avisos).toEqual([VACACIONES])
  })
  it('con las pagas aparte, lo que cotizan al año', () => {
    const b = bruto({ condiciones: [condicion({ pagas_prorrateadas: false })] })
    expect(lineas(b)).toEqual({ 1: 120000, 704: 19000 })
    expect(b.datos.pagasDelAnio?.[0].anual).toBe(240000)
    expect(b.anual).toBe(1889000)
  })
  it('a su jornada, una sola vez', () => {
    const b = bruto({ condiciones: [condicion({ jornada: 'parcial', coef_parcial: 0.5 })] })
    expect(lineas(b)).toEqual({ 1: 60000, 704: 9500, prorrata_pagas: 10000 })
    expect(b.anual).toBe(944500)
  })
  it('por días, los del mes; y cada paga, treinta', () => {
    // Marzo: 40 × 31 = 1.240. Cada paga: 1.200 + 240 = 1.440, entre doce 120. Al año: 40 × 365 + 240 × 12 + 1.440 × 3 = 21.800.
    const condiciones = [condicion({ grupo_cotizacion: '8', pagas_anuales: 15 })]
    const b = bruto({ tablas: [POR_DIAS], condiciones })
    expect(lineas(b)).toEqual({ 1: 124000, 704: 24000, prorrata_pagas: 36000 })
    expect(b.anual).toBe(2180000)
    expect(b.avisos).toEqual([])
    expect(lineas(bruto({ mes: 2, tablas: [POR_DIAS], condiciones }))).toEqual({ 1: 112000, 704: 24000, prorrata_pagas: 36000 })
    expect(bruto({ mes: 2, tablas: [POR_DIAS], condiciones }).anual).toBe(2180000)
  })
  it('por año, entre todas las mensualidades', () => {
    const b = bruto({ tablas: [tabla({ importes: [importe('1', 16800, { unidad: 'anio' })] })] })
    expect(lineas(b)).toEqual({ 1: 120000, prorrata_pagas: 20000 })
    expect(b.anual).toBe(1680000)
  })
  it('por años con una paga de quince días, también suma el año', () => {
    // 16.200 entre 13,5 mensualidades: 1.200. La media paga, 600.
    const b = bruto({ tablas: [tabla({ importes: [importe('1', 16200, { unidad: 'anio' })], pagas: [paga('A'), paga('B', { dias: 15 })] })] })
    expect(lineas(b)).toEqual({ 1: 120000, prorrata_pagas: 15000 })
    expect(b.anual).toBe(1620000)
  })
  it('por días con un grupo de cotización que va por meses, no se calcula', () =>
    expect(faltan({ tablas: [POR_DIAS], condiciones: [condicion({ pagas_anuales: 15 })] })).toEqual([expect.stringContaining('por días y su grupo de cotización es el 5')]))
  it('lo que vale cada paga no es una mensualidad: no se calcula', () =>
    expect(faltan({ tablas: [tabla({ importes: [importe('1', 1200), importe('013', 1200, { unidad: 'paga', nombre: 'Paga extra' })] })] })).toEqual([expect.stringContaining('lo que vale cada paga («Paga extra»)')]))
  it('un importe vacío no es un cero', () => expect(faltan({ tablas: [tabla({ importes: [importe('1', 1200), { ...importe('704', 0), importe: null }] })] })).toEqual([expect.stringContaining('falta el importe de «704»')]))
  it('la de Cegid sin comprobar se dice, y sin fecha no vale', () => {
    expect(bruto({ tablas: [tabla({ origen: 'cegid', antiguedad: null })] }).avisos).toEqual([VACACIONES, expect.stringContaining('la tabla que trajo Cegid, del 01/01/2025'), expect.stringContaining('no dice si hay antigüedad')])
    expect(faltan({ tablas: [tabla({ desde_supuesto: true })] })).toEqual([expect.stringContaining('no dice desde cuándo vale')])
  })
  it('por horas aún no se calcula, y lo dice', () => expect(faltan({ tablas: [tabla({ importes: [importe('1', 9, { unidad: 'hora' })] })] })).toEqual([expect.stringContaining('paga por horas')]))
  it('lo que tenga puesto la persona manda sobre lo mismo de la tabla', () => {
    const b = bruto({ salario: [pactado(250, { concepto_codigo: 'plus_convenio', periodicidad: 'mes' })] })
    expect(lineas(b)).toEqual({ 1: 120000, plus_convenio: 25000, prorrata_pagas: 20000 })
  })
})

describe('lo que se guardó «del convenio» en la persona es una copia', () => {
  const copia = (valor: number, concepto_codigo = 'salario_base') => pactado(valor, { concepto_codigo, periodicidad: 'mes', origen: 'convenio' })
  it('manda la tabla, y se dice si no son iguales', () => {
    const b = bruto({ salario: [copia(1000), copia(190, 'plus_convenio')] })
    expect(lineas(b)).toEqual({ 1: 120000, 704: 19000, prorrata_pagas: 20000 })
    expect(b.avisos).toEqual(['Tenía guardado del convenio 1.000,00 € de «salario base» y su tabla dice 1.200,00 €: va lo de la tabla.', VACACIONES])
  })
  it('sin tabla, como siempre', () => {
    const b = bruto({ salario: [copia(1000)], tablas: [] })
    expect(lineas(b).salario_base).toBe(100000)
    expect(b.avisos).toEqual([expect.stringContaining('no dice de qué año es')])
  })
})

describe('las pagas', () => {
  it('con doce en el contrato y algo pactado por paga, no se sabe cuántas veces', () =>
    expect(faltan({ condiciones: [condicion({ pagas_anuales: 12 })], salario: [pactado(100, { concepto_codigo: 'plus_convenio' })] })).toEqual([expect.stringContaining('algo pactado «por paga»')]))
  it('si el contrato dice otras, no se calcula', () => expect(faltan({ condiciones: [condicion({ pagas_anuales: 15 })] })).toEqual(['Su contrato dice 15 pagas y su convenio, 14.']))
  it('«12» en el contrato es que van repartidas', () => expect(lineas(bruto({ condiciones: [condicion({ pagas_anuales: 12, pagas_prorrateadas: null })] })).prorrata_pagas).toBe(20000))
  it('si no lo dice el contrato, lo dice el convenio; y si no, falta', () => {
    const condiciones = [condicion({ pagas_anuales: null, pagas_prorrateadas: null })]
    expect(lineas(bruto({ condiciones, tablas: [tabla({ pagas: [paga('A', { prorratea: true }), paga('B', { prorratea: true })] })] })).prorrata_pagas).toBe(20000)
    expect(faltan({ condiciones })).toEqual(['Falta saber si las pagas extra van repartidas en cada mes.'])
  })
  it('cada una con sus conceptos y sus días', () => {
    // Una entera de sueldo y plus: 1.390 / 12 = 115,83. Otra de quince días de sueldo: 600 / 12 = 50.
    const pagas = [paga('A', { conceptos: ['salario_base', 'plus_convenio'] }), paga('B', { conceptos: ['salario_base'], dias: 15 })]
    expect(lineas(bruto({ tablas: [tabla({ pagas })] })).prorrata_pagas).toBe(16583)
  })
})

describe('la antigüedad', () => {
  const veces: AntiguedadConvenio = { tipo: 'veces', tramos: [{ anios: 2, valor: 1 }, { anios: 4, valor: 2 }, { anios: 9, valor: 4 }], cuenta: 'mes_siguiente' }
  const conBienio = (antiguedad: AntiguedadConvenio | null) => ({ tablas: [tabla({ importes: [importe('1', 1200), importe('antiguedad', 38.7)], antiguedad })] })
  it('tantas veces como diga, según los años cumplidos', () => {
    expect(lineas(bruto({ ...conBienio(veces), ...desdeAlta('2025-01-10') })).antiguedad).toBeUndefined()
    expect(lineas(bruto(conBienio(veces))).antiguedad).toBe(3870)
    expect(lineas(bruto({ ...conBienio(veces), ...desdeAlta('2021-02-01') })).antiguedad).toBe(7740)
    // Entra en las pagas: (1.200 + 77,40) × 2 / 12 = 212,90.
    expect(lineas(bruto({ ...conBienio(veces), ...desdeAlta('2021-02-01') })).prorrata_pagas).toBe(21290)
    expect(lineas(bruto({ ...conBienio(veces), ...desdeAlta('2010-02-01') })).antiguedad).toBe(15480)
  })
  it('desde cuándo cuenta', () => {
    // Cumple dos años el 16 de marzo.
    const el = (cuenta: AntiguedadConvenio['cuenta']) => bruto({ ...conBienio({ ...veces, cuenta }), ...desdeAlta('2024-03-16') })
    expect(lineas(el('mes_siguiente')).antiguedad).toBeUndefined()
    expect(lineas(el('mes')).antiguedad).toBe(3870)
    // Quince días de treinta.
    expect(lineas(el('dia')).antiguedad).toBe(1935)
    expect(el('dia').avisos).toEqual([])
    expect(el(null).avisos).toEqual([expect.stringContaining('no dice desde cuándo')])
  })
  it('en porcentaje, del sueldo base', () => {
    const tablas = [tabla({ importes: [importe('1', 1200)], antiguedad: { tipo: 'porcentaje', tramos: [{ anios: 2, valor: 5 }], cuenta: 'mes' } })]
    expect(lineas(bruto({ tablas }))).toEqual({ 1: 120000, antiguedad: 6000, prorrata_pagas: 21000 })
  })
  it('si la hay y la tabla no dice cuánto, no se calcula', () => expect(faltan({ tablas: [tabla({ antiguedad: veces })] })).toEqual([expect.stringContaining('falta cuánto es para su categoría')]))
  it('con importe y sin regla, no se calcula', () => expect(faltan(conBienio(null))).toEqual([expect.stringContaining('no dice cada cuántos años')]))
})

describe('una tabla nueva a mitad de mes', () => {
  it('cada día con la suya', () => {
    // Marzo: 14 días a 1.200 y 16 a 1.500: 560 + 800.
    const b = bruto({ tablas: [tabla({ hasta: '2026-03-14', importes: [importe('1', 1200)] }), tabla({ desde: '2026-03-15', importes: [importe('1', 1500)] })] })
    expect(b.tramos.map((t) => t.dias)).toEqual([14, 16])
    expect(lineas(b)[1]).toBe(136000)
    expect(b.anual).toBe(2100000)
  })
  it('un convenio nuevo con los mismos importes también abre tramo', () => {
    const condiciones = [condicion(), condicion({ vigente_desde: '2026-03-16', convenio_codigo: '901', pagas_anuales: 14 })]
    expect(bruto({ condiciones, tablas: [tabla(), tabla({ codigo: '901' })] }).tramos).toHaveLength(2)
  })
  it('si la anterior caducó y no hay otra, se dice', () =>
    expect(faltan({ tablas: [tabla({ hasta: '2025-12-31' })] })).toEqual(['Falta el salario pactado del 01/03/2026. Su convenio (900) no tiene tabla en vigor el 01/03/2026.']))
})

describe('por qué no hay importe', () => {
  const porque = (x: Partial<FilaCondicion>, tablas = [tabla()]) => faltan({ condiciones: [condicion(x)], tablas })[0].replace('Falta el salario pactado del 01/03/2026. ', '')
  it('falta el convenio, la categoría o su fila', () => {
    expect(porque({ convenio_codigo: null })).toBe('Tampoco se sabe su convenio.')
    expect(porque({ convenio_codigo: '7' })).toBe('Su convenio (7) no tiene ninguna tabla en vigor.')
    expect(porque({ categoria: null })).toBe('Falta su categoría: sin ella no se sabe qué le toca por convenio.')
    expect(porque({ categoria: '13' })).toBe('Su categoría (13) no está en la tabla de su convenio.')
  })
  it('el grupo de cotización que no es el de su categoría, se avisa', () =>
    expect(bruto({ tablas: [tabla({ grupo: 7 })] }).avisos).toContain('Su categoría va en el grupo de cotización 7 y su contrato dice el 5.'))
})

describe('con salario pactado, manda lo pactado y se mira la tabla', () => {
  it('igual o por encima, nada que decir', () => {
    // 18.890 / 14 = 1.349,29.
    const b = bruto({ salario: [pactado(1349.29)] })
    expect(lineas(b).salario_base).toBe(134929)
    expect(b.avisos).toEqual([])
  })
  it('por debajo, dice cuánto falta al año', () =>
    expect(bruto({ salario: [pactado(1300)] }).avisos).toEqual(['Cobra 18.200,00 € al año y su convenio pide 18.890,00 € para su categoría y su jornada: faltan 690,00 €.']))
  it('a media jornada, la mitad', () => {
    const condiciones = [condicion({ jornada: 'parcial', coef_parcial: 0.5 })]
    expect(bruto({ condiciones, salario: [pactado(675)] }).avisos).toEqual([])
    expect(bruto({ condiciones, salario: [pactado(650)] }).avisos).toEqual([expect.stringContaining('faltan 345,00 €')])
  })
  it('sin categoría no se puede comprobar, y se dice', () =>
    expect(bruto({ condiciones: [condicion({ categoria: null })], salario: [pactado(1500)] }).avisos).toEqual([expect.stringContaining('No se ha podido comprobar que cobra al menos lo de su convenio: Falta su categoría')]))
  it('sin convenio, o sin tabla que rija, tampoco', () => {
    expect(bruto({ tablas: [], salario: [pactado(1000)] }).avisos).toEqual([expect.stringContaining('Su convenio (900) no tiene ninguna tabla en vigor')])
    expect(bruto({ condiciones: [condicion({ convenio_codigo: null })], salario: [pactado(1000)] }).avisos).toEqual([expect.stringContaining('No se sabe su convenio')])
  })
  it('un plus pactado por debajo del de la tabla, con el sueldo de la tabla, se avisa', () =>
    expect(bruto({ salario: [pactado(10, { concepto_codigo: 'plus_convenio', periodicidad: 'mes' })] }).avisos).toEqual([expect.stringContaining('faltan 1.970,00 €')]))
  it('si lo pactado se acaba, no cae a la tabla sin decirlo', () =>
    expect(faltan({ salario: [pactado(2000, { vigente_hasta: '2026-03-15' })] })).toEqual(['Falta el salario pactado del 16/03/2026: el que tenía acabó el 15/03/2026.']))
})
