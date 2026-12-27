// NOM2b · Del contrato al bruto. Todos los importes son inventados; las cuentas están hechas a mano.
import { describe, expect, it } from 'vitest'
import { calcularBruto, contratosDelMes, type Bruto, type DatosBruto, type FilaCondicion, type FilaPactada } from '../../../supabase/functions/_shared/nomina/bruto.ts'
import type { FilaConcepto } from '../../../supabase/functions/_shared/nomina/conceptos.ts'
import { calcularNeto } from '../../../supabase/functions/_shared/nomina/neto.ts'
import { LectorReglas, type Ambito, type FilaRegla } from '../../../supabase/functions/_shared/nomina/reglas.ts'

const c = (codigo: string, x: Partial<FilaConcepto> = {}): FilaConcepto => ({
  codigo, propio: false, padre: null, padre_base: null, desde: '2023-01-01', nombre: codigo.replaceAll('_', ' '), clase: 'salarial', cotiza_cc: 'si', cotiza_at: 'si', tributa: 'si',
  exento_clave: null, exento_ambito: null, exento_por: null, hora_extra: null, liquidacion: 'mes', en_extra: false, en_vacaciones: true, en_it: true, proporcional: 'dias', formula: null,
  cra: '0001', cuenta: '640', orden: 10, norma: null, nota: null, por_revisar: false, ...x,
})
const CONCEPTOS = [
  c('salario_base', { en_extra: true }), c('antiguedad', { en_extra: true, orden: 20, formula: '5 % * [salario_base] * entero(antiguedad / 3)' }), c('plus_convenio', { orden: 30 }),
  c('incentivo', { orden: 70, proporcional: 'nada' }), c('plus_horas', { orden: 75, proporcional: 'horas' }), c('prorrata_pagas', { orden: 110 }), c('paga_extra', { orden: 120, proporcional: 'nada', cotiza_cc: 'prorrata', cotiza_at: 'prorrata' }),
  c('1', { propio: true, padre: 'salario_base', padre_base: true, en_extra: true }), c('plus_transporte', { clase: 'no_salarial' }),
  c('60', { propio: true, padre: 'prorrata_pagas', padre_base: true, orden: 110 }), c('vacaciones_pendientes', { liquidacion: 'vacaciones' }), c('cuota_sindical', { clase: 'deduccion', proporcional: 'nada', orden: 930 }),
]
const condicion = (x: Partial<FilaCondicion> = {}): FilaCondicion =>
  ({ vigente_desde: '2024-01-10', vigente_hasta: null, grupo_cotizacion: '5', jornada: 'completa', coef_parcial: 0, horas_semana: null, pagas_anuales: 14, pagas_prorrateadas: true, ...x })
const pactado = (importe: number, x: Partial<FilaPactada> = {}): FilaPactada =>
  ({ concepto_codigo: 'salario_base', importe, periodicidad: 'paga', origen: 'pactado', vigente_desde: '2024-01-10', vigente_hasta: null, lote_id: null, ...x })
const DATOS: DatosBruto = {
  anio: 2026, mes: 3, contrato: { fecha_alta: '2024-01-10', fecha_fin_prevista: null, fecha_baja: null, antiguedad_reconocida: null }, condiciones: [condicion()], salario: [pactado(1500)], conceptos: CONCEPTOS, horasDia: 8, festivos: [], ausencias: [],
}
const bruto = (x: Partial<DatosBruto> = {}): Bruto => { const r = calcularBruto({ ...DATOS, ...x }); if (!r.ok) throw new Error(r.faltan.join(' ')); return r.bruto }
const faltan = (x: Partial<DatosBruto> = {}): string[] => { const r = calcularBruto({ ...DATOS, ...x }); return r.ok ? [] : r.faltan }
const lineas = (b: Bruto) => Object.fromEntries(b.calculo.lineas.map((l) => [l.codigo, l.centimos]))
const contrato = (x: Partial<DatosBruto['contrato']>) => ({ contrato: { ...DATOS.contrato, ...x } })
const PLUS: FilaPactada = pactado(90, { concepto_codigo: 'plus_convenio', periodicidad: 'mes' })
const PARCIAL = { jornada: 'parcial', coef_parcial: 0.5 }

describe('los días', () => {
  it('un mes entero son 30, tenga 28, 30 o 31', () => {
    for (const mes of [2, 3, 4]) {
      const b = bruto({ mes })
      expect(lineas(b)).toEqual({ salario_base: 150000, prorrata_pagas: 25000 })
      expect(b.datos).toEqual({ grupo: 5, dias: 30 })
      expect(b.avisos).toEqual([])
    }
  })
  it('si entra o sale a mitad, los días que ha estado, entre 30', () => {
    // Del 19 al 31 de marzo son 13 días: 1.500 × 13 / 30 = 650; 250 × 13 / 30 = 108,33.
    const b = bruto(contrato({ fecha_alta: '2026-03-19' }))
    expect(lineas(b)).toEqual({ salario_base: 65000, prorrata_pagas: 10833 })
    expect(b.calculo.lineas[0].cuenta).toBe('1.500,00 × 13 / 30')
    expect(bruto(contrato({ fecha_alta: '2026-03-02' })).datos.dias).toBe(30)
    expect(bruto({ mes: 2, ...contrato({ fecha_baja: '2026-02-27' }) }).datos.dias).toBe(27)
    expect(bruto({ mes: 2, ...contrato({ fecha_baja: '2026-02-28' }) }).datos.dias).toBe(30)
  })
  it('si acaba en el mes, avisa de lo que falta', () => {
    expect(bruto(contrato({ fecha_baja: '2026-03-31' })).avisos).toEqual([expect.stringContaining('El contrato acaba el 31/03/2026')])
    expect(bruto(contrato({ fecha_baja: '2026-04-01' })).avisos).toEqual([])
  })
  it('un temporal que acaba el último día se calcula y avisa', () => expect(bruto(contrato({ fecha_fin_prevista: '2026-03-31' })).avisos).toEqual([expect.stringContaining('según lo previsto')]))
  it('del grupo 8 al 11, los días reales entre los del mes', () => {
    const condiciones = [condicion({ grupo_cotizacion: '8' })]
    expect(bruto({ condiciones }).datos.dias).toBe(31)
    expect(lineas(bruto({ condiciones }))).toEqual({ salario_base: 150000, prorrata_pagas: 25000 })
    // 1.500 × 13 / 31 = 629,03; 250 × 13 / 31 = 104,84.
    expect(lineas(bruto({ condiciones, ...contrato({ fecha_alta: '2026-03-19' }) }))).toEqual({ salario_base: 62903, prorrata_pagas: 10484 })
  })
})

describe('un cambio dentro del mes son dos tramos', () => {
  const sube = (dia: string) => [pactado(1200, { vigente_hasta: null }), pactado(1500, { vigente_desde: dia })]
  it('el último lleva lo que falte o sobre hasta 30', () => {
    // Marzo: 14 días a 1.200 y 16 a 1.500: 560 + 800. Las pagas: 200 y 250: 93,33… + 133,33… = 226,67, redondeado una vez.
    const b = bruto({ salario: sube('2026-03-15') })
    expect(b.tramos.map((t) => [t.desde, t.hasta, t.dias])).toEqual([['2026-03-01', '2026-03-14', 14], ['2026-03-15', '2026-03-31', 16]])
    expect(lineas(b)).toEqual({ salario_base: 136000, prorrata_pagas: 22667 })
    expect(b.calculo.lineas[0].cuenta).toBe('1.200,00 × 14 / 30 + 1.500,00 × 16 / 30')
    expect(bruto({ mes: 2, salario: sube('2026-02-15') }).tramos.map((t) => t.dias)).toEqual([14, 16])
  })
  it('lo que cambia el 31 no suma, y lo dice', () => {
    const b = bruto({ salario: sube('2026-03-31') })
    expect(lineas(b)).toEqual({ salario_base: 120000, prorrata_pagas: 20000 })
    expect(b.calculo.lineas[0].cuenta).toBe('1.200,00')
    expect(b.avisos).toEqual([expect.stringContaining('Lo que cambia el 31/03/2026 no cuenta')])
  })
  it('sin mes entero, cada tramo sus días', () => {
    expect(bruto({ ...contrato({ fecha_alta: '2026-03-10' }), salario: sube('2026-03-20') }).tramos.map((t) => t.dias)).toEqual([10, 12])
  })
  it('un cambio que no toca lo que cobra no parte el mes', () => {
    expect(bruto({ condiciones: [condicion(), condicion({ vigente_desde: '2026-03-15' })] }).tramos).toHaveLength(1)
  })
  it('lo que no va por días se cobra una vez, y si cambia pregunta', () => {
    const incentivo = pactado(40, { concepto_codigo: 'incentivo', periodicidad: 'mes' })
    expect(lineas(bruto({ salario: [...sube('2026-03-15'), incentivo] })).incentivo).toBe(4000)
    expect(lineas(bruto({ salario: [...sube('2026-03-15'), { ...incentivo, vigente_hasta: '2026-03-10' }] })).incentivo).toBe(4000)
    expect(faltan({ salario: [...sube('2026-03-15'), incentivo, { ...incentivo, importe: 60, vigente_desde: '2026-03-15' }] })).toEqual([expect.stringContaining('«incentivo» cambia dentro del mes')])
  })
  it('la jornada: lo de la tabla se lleva a cada una y el neto sabe cuántos días fueron completos', () => {
    // Media jornada 14 días y completa 16: 750 × 14 / 30 + 1.500 × 16 / 30 = 350 + 800. Horas: 10 días de lunes a viernes por 4.
    const b = bruto({ condiciones: [condicion(PARCIAL), condicion({ vigente_desde: '2026-03-15' })], salario: [pactado(1500, { origen: 'convenio' })] })
    expect(lineas(b)).toEqual({ salario_base: 115000, prorrata_pagas: 19167 })
    expect(b.datos).toEqual({ grupo: 5, dias: 30, parcial: { horas: '40', coeficiente: '1', diasCompletos: 16 } })
    expect(b.avisos).toEqual([expect.stringContaining('tabla del convenio'), expect.stringContaining('Cambia de jornada en el mes')])
  })
  it('lo pactado con otra jornada no vale para la nueva', () => {
    const condiciones = [condicion(), condicion({ vigente_desde: '2026-02-01', ...PARCIAL })]
    expect(faltan({ condiciones })).toEqual([expect.stringContaining('desde el 01/02/2026')])
    expect(lineas(bruto({ condiciones, salario: [pactado(1500), pactado(750, { vigente_desde: '2026-02-01' })] }))).toEqual({ salario_base: 75000, prorrata_pagas: 12500 })
  })
})

describe('a tiempo parcial', () => {
  it('lo pactado ya va por su jornada; lo de la tabla, no', () => {
    const condiciones = [condicion({ jornada: 'parcial', coef_parcial: '0.625' })]
    expect(lineas(bruto({ condiciones, salario: [pactado(1000)] })).salario_base).toBe(100000)
    const tabla = bruto({ condiciones, salario: [pactado(1000.1, { origen: 'convenio' })] })
    // 1.000,10 × 0,625 = 625,0625. Las pagas: 1.000,10 / 12 = 83,34; × 2 × 0,625 = 104,175.
    expect(lineas(tabla)).toEqual({ salario_base: 62506, prorrata_pagas: 10418 })
    expect(tabla.calculo.lineas[0].cuenta).toBe('1.000,10 × 0,625')
  })
  it('las horas trabajadas: de lunes a viernes, sin los festivos', () => {
    // Marzo de 2026 tiene 22 días de lunes a viernes.
    const condiciones = [condicion(PARCIAL)]
    expect(bruto({ condiciones }).datos.parcial).toEqual({ horas: '88', coeficiente: '0.5' })
    expect(bruto({ condiciones, festivos: ['2026-03-19', '2026-03-22'] }).datos.parcial?.horas).toBe('84')
    expect(bruto({ condiciones: [condicion({ ...PARCIAL, horas_semana: '18.75' })], horasDia: null }).datos.parcial?.horas).toBe('82.5')
    expect(faltan({ condiciones, horasDia: null })).toEqual([expect.stringContaining('Faltan las horas')])
    expect(faltan({ condiciones, festivos: null })).toEqual([expect.stringContaining('Faltan los festivos')])
    expect(faltan({ festivos: null, horasDia: null })).toEqual([])
  })
  it('lo que va por horas se reparte entre las del mes', () => {
    // Del 16 al 31 de marzo, 12 de los 22 días: 110 × 12 / 22 = 60.
    const salario = [pactado(1500), pactado(110, { concepto_codigo: 'plus_horas', periodicidad: 'mes' })]
    expect(lineas(bruto({ ...contrato({ fecha_alta: '2026-03-16' }), salario })).plus_horas).toBe(6000)
  })
})

describe('las pagas extra', () => {
  it('cada paga entre doce, al céntimo', () => {
    // 1.300 / 12 = 108,33; dos pagas, 216,66 (y no 216,67); tres, 324,99.
    expect(lineas(bruto({ salario: [pactado(1300)] })).prorrata_pagas).toBe(21666)
    expect(lineas(bruto({ salario: [pactado(1300)], condiciones: [condicion({ pagas_anuales: 15 })] })).prorrata_pagas).toBe(32499)
  })
  it('un importe al mes con las pagas dentro se parte y suma lo pactado', () => {
    // 1.400 × 12 / 14 = 1.200.
    expect(lineas(bruto({ salario: [pactado(1400, { periodicidad: 'mes' })] }))).toEqual({ salario_base: 120000, prorrata_pagas: 20000 })
    const raro = lineas(bruto({ salario: [pactado(1000.01, { periodicidad: 'mes' })] }))
    expect(raro.salario_base + raro.prorrata_pagas).toBe(100001)
  })
  it('lo que no entra en las pagas no se parte', () => {
    expect(lineas(bruto({ salario: [pactado(1500), pactado(90, { concepto_codigo: 'plus_convenio', periodicidad: 'mes' })] }))).toEqual({ salario_base: 150000, plus_convenio: 9000, prorrata_pagas: 25000 })
  })
  it('lo que va por horas y entra en las pagas se reparte una sola vez', () => {
    // Pagas de un mes: (1.500 + 1.200) / 12 = 225; dos, 450. Con un cambio en medio, lo mismo; desde el 16, 450 × 16 / 30 = 240.
    const salario = [pactado(1500), pactado(1200, { concepto_codigo: 'plus_horas' })]
    expect(lineas(bruto({ salario: [...salario, pactado(1500.01, { vigente_desde: '2026-03-16' })] })).prorrata_pagas).toBe(45000)
    expect(lineas(bruto({ salario, ...contrato({ fecha_alta: '2026-03-16' }) })).prorrata_pagas).toBe(24000)
  })
  it('la tabla con una fórmula que ya mira la jornada no la aplica dos veces', () => {
    const conceptos = [...CONCEPTOS, c('por_jornada', { formula: 'importe * coeficiente' })]
    expect(lineas(bruto({ conceptos, condiciones: [condicion(PARCIAL)], salario: [pactado(750), pactado(100, { concepto_codigo: 'por_jornada', periodicidad: 'mes', origen: 'convenio' })] })).por_jornada).toBe(5000)
  })
  it('sin prorratear, el neto recibe lo del año y se avisa', () => {
    const b = bruto({ condiciones: [condicion({ pagas_prorrateadas: false })] })
    expect(lineas(b)).toEqual({ salario_base: 150000 })
    expect(b.datos.pagasDelAnio).toEqual([{ codigo: 'paga_extra', nombre: 'Pagas extra', anual: 300000 }])
    expect(b.avisos).toEqual([expect.stringContaining('Las pagas extra van aparte')])
    // Con media jornada en la tabla, la mitad; con dos sueldos en el mes, por los días de cada uno: (2.400 × 14 + 3.000 × 16) / 30 = 2.720.
    expect(bruto({ condiciones: [condicion({ ...PARCIAL, pagas_prorrateadas: false })], salario: [pactado(1500, { origen: 'convenio' })] }).datos.pagasDelAnio?.[0].anual).toBe(150000)
    expect(bruto({ condiciones: [condicion({ pagas_prorrateadas: false })], salario: [pactado(1200), pactado(1500, { vigente_desde: '2026-03-15' })] }).datos.pagasDelAnio?.[0].anual).toBe(272000)
  })
  it('con doce, nada aparte', () => expect(lineas(bruto({ condiciones: [condicion({ pagas_anuales: 12, pagas_prorrateadas: null })] }))).toEqual({ salario_base: 150000 }))
  it('si su parte ya viene en el salario, se deja como está', () => {
    const salario = [pactado(1500, { periodicidad: 'mes' }), pactado(251, { concepto_codigo: '60', periodicidad: 'mes' })]
    expect(lineas(bruto({ salario, condiciones: [condicion({ pagas_anuales: null, pagas_prorrateadas: null })] }))).toEqual({ salario_base: 150000, 60: 25100 })
    expect(faltan({ salario, condiciones: [condicion({ pagas_prorrateadas: false })] })).toEqual([expect.stringContaining('a la vez')])
  })
  it('si no se sabe cuántas o cómo, pregunta', () => {
    expect(faltan({ condiciones: [condicion({ pagas_anuales: null })] })).toEqual(['Faltan las pagas al año.'])
    expect(faltan({ condiciones: [condicion({ pagas_prorrateadas: null })] })).toEqual([expect.stringContaining('repartidas')])
  })
})

describe('la antigüedad', () => {
  const salario = [pactado(1200), pactado(0, { concepto_codigo: 'antiguedad' })]
  it('por su fórmula, y entra en las pagas', () => {
    // Desde el 10/01/2020 son 6 años, dos trienios: 5 % × 1.200 × 2 = 120. La paga, 1.320 / 12 = 110; dos, 220.
    expect(lineas(bruto({ salario, ...contrato({ antiguedad_reconocida: '2020-01-10' }) }))).toEqual({ salario_base: 120000, antiguedad: 12000, prorrata_pagas: 22000 })
  })
  it('igual si está puesta «al mes»: lo de una fórmula no lleva las pagas dentro', () => {
    const alMes = [salario[0], { ...salario[1], periodicidad: 'mes' as const }]
    expect(lineas(bruto({ salario: alMes, ...contrato({ antiguedad_reconocida: '2020-01-10' }) })).prorrata_pagas).toBe(22000)
  })
  it('si cumple en el mes, desde ese día y con aviso', () => {
    // Tercer año el 16 de marzo: 15 días sin y 15 con 60 €: 30.
    const b = bruto({ salario, ...contrato({ antiguedad_reconocida: '2023-03-16' }) })
    expect(lineas(b).antiguedad).toBe(3000)
    expect(b.avisos).toEqual([expect.stringContaining('Cumple un año más de antigüedad')])
  })
  it('sin nada que la mire, no parte el mes', () => expect(bruto(contrato({ antiguedad_reconocida: '2023-03-16' })).tramos).toHaveLength(1))
})

describe('lo que no se calcula, y por qué', () => {
  const casos: [string, Partial<DatosBruto>, string][] = [
    ['una baja', { ausencias: [{ nombre: 'baja médica', desde: '2026-02-20', hasta: null }] }, 'Tiene «baja médica» en el mes'],
    ['no está de alta', contrato({ fecha_alta: '2026-04-01' }), 'No está de alta en este mes.'],
    ['ya se fue', contrato({ fecha_baja: '2026-02-28' }), 'No está de alta en este mes.'],
    ['sin alta', contrato({ fecha_alta: null }), 'Falta la fecha de alta.'],
    ['un temporal que debía acabar', contrato({ fecha_fin_prevista: '2026-03-15' }), 'falta su baja o su prórroga'],
    ['sin condiciones unos días', { condiciones: [condicion({ vigente_hasta: '2026-03-20' })] }, 'Faltan las condiciones del contrato del 21/03/2026.'],
    ['sin salario', { salario: [] }, 'Falta el salario pactado del 01/03/2026.'],
    ['unos días sin sueldo base', { salario: [pactado(1500, { vigente_hasta: '2026-03-10' }), PLUS] }, 'Falta el sueldo base desde el 11/03/2026'],
    ['el sueldo empieza después', { salario: [pactado(1500, { vigente_desde: '2026-03-16' }), PLUS] }, 'Falta el sueldo base desde el 01/03/2026'],
    ['dos sueldos base con dos códigos', { salario: [pactado(1500), pactado(1500, { concepto_codigo: '1' })] }, 'Hay dos sueldos base'],
    ['el sueldo a cero', { salario: [pactado(0)] }, 'está a cero'],
    ['las pagas pasan a prorrateadas y el importe no cambia', { condiciones: [condicion({ pagas_prorrateadas: false }), condicion({ vigente_desde: '2026-03-01' })], salario: [pactado(1500, { periodicidad: 'mes' })] }, 'Las pagas cambiaron'],
    ['de 14 a 12 pagas', { condiciones: [condicion(), condicion({ vigente_desde: '2026-03-01', pagas_anuales: 12 })] }, 'Las pagas cambiaron'],
    ['pactado antes de la primera condición', { condiciones: [condicion({ vigente_desde: '2026-03-01', ...PARCIAL })] }, 'no se sabe con qué jornada'],
    ['algo que no es sueldo, por pagas', { salario: [pactado(1500), pactado(120, { concepto_codigo: 'plus_transporte' })] }, 'no es sueldo y va por pagas'],
    ['algo suelto, por pagas', { salario: [pactado(1500), pactado(120, { concepto_codigo: 'incentivo' })] }, 'no va por días y entra en las pagas'],
    ['las pagas, sin la columna', { condiciones: [{ ...condicion(), pagas_anuales: undefined as unknown as null }] }, 'Faltan las pagas al año.'],
    ['entra en sábado a tiempo parcial', { mes: 5, ...contrato({ fecha_alta: '2026-05-30' }), condiciones: [condicion(PARCIAL)] }, 'Solo está de alta en fin de semana'],
    ['por horas y sin festivos', { ...contrato({ fecha_alta: '2026-03-16' }), festivos: null, salario: [pactado(1500), pactado(110, { concepto_codigo: 'plus_horas', periodicidad: 'mes' })] }, 'Faltan los festivos'],
    ['solo un plus', { salario: [pactado(20, { concepto_codigo: 'cuota_sindical' })] }, 'Falta el sueldo base'],
    ['copiado de Cegid', { salario: [pactado(1500, { lote_id: 'x' })] }, 'hay que confirmar lo pactado'],
    ['un concepto que no existe', { salario: [pactado(1500, { concepto_codigo: 'nada' })] }, 'no existe ese día'],
    ['algo que no es de todos los meses', { salario: [pactado(1500), pactado(100, { concepto_codigo: 'vacaciones_pendientes' })] }, 'no es algo de todos los meses'],
    ['en negativo', { salario: [pactado(-1)] }, 'está en negativo'],
    ['dos sueldos el mismo día', { salario: [pactado(1500), pactado(1600)] }, 'sobra uno'],
    ['sin grupo', { condiciones: [condicion({ grupo_cotizacion: null })] }, 'Falta el grupo'],
    ['cambia de grupo', { condiciones: [condicion(), condicion({ vigente_desde: '2026-03-15', grupo_cotizacion: '3' })] }, 'Cambia de grupo'],
    ['parcial sin decir cuánto', { condiciones: [condicion({ jornada: 'parcial', coef_parcial: 0 })] }, 'Falta la jornada'],
  ]
  it.each(casos)('%s', (_, x, mensaje) => { expect(faltan(x).join(' ')).toContain(mensaje) })
  it('una baja de otro mes no la para', () => expect(faltan({ ausencias: [{ nombre: 'baja', desde: '2026-01-02', hasta: '2026-02-28' }] })).toEqual([]))
  it('el código que deja «Dar de alta» vale', () => expect(lineas(bruto({ salario: [pactado(1500, { concepto_codigo: 'SALARIO_BASE' })] })).salario_base).toBe(150000))
  it('un concepto sin revisar llega al neto', () => expect(bruto({ conceptos: CONCEPTOS.map((x) => ({ ...x, por_revisar: true })) }).calculo.porRevisar.map((x) => x.codigo).sort()).toEqual(['prorrata_pagas', 'salario_base']))
})

describe('varios contratos', () => {
  const k = (fecha_alta: string, fecha_baja: string | null) => ({ fecha_alta, fecha_baja })
  it('un recibo cada uno, en su orden', () => {
    const r = contratosDelMes([k('2026-03-17', null), k('2025-01-01', '2026-03-10'), k('2024-01-01', '2024-06-01')], 2026, 3)
    expect(r.contratos.map((x) => x.fecha_alta)).toEqual(['2025-01-01', '2026-03-17'])
    expect(r.aviso).toBeNull()
  })
  it('dos que cubren el mes suman 31, o 28, y lo dice', () => {
    expect(contratosDelMes([k('2025-01-01', '2026-03-16'), k('2026-03-17', null)], 2026, 3).aviso).toContain('suman 31 días')
    expect(contratosDelMes([k('2025-01-01', '2026-02-16'), k('2026-02-17', null)], 2026, 2).aviso).toContain('suman 28 días')
    expect(contratosDelMes([k('2025-01-01', '2026-04-16'), k('2026-04-17', null)], 2026, 4).aviso).toBeNull()
  })
  it('uno sin fecha de alta no se pierde', () => expect(contratosDelMes([{ fecha_alta: null, fecha_baja: null }], 2026, 3).contratos).toHaveLength(1))
  it('dos a la vez, también', () => expect(contratosDelMes([k('2025-01-01', null), k('2026-03-17', null)], 2026, 3).aviso).toContain('dos contratos a la vez'))
})

describe('y del bruto al neto', () => {
  const regla = (clave: string, valor: number, ambito: Ambito = {}, unidad = 'pct'): FilaRegla =>
    ({ clave, ambito, valor, unidad, desde: '2026-01-01', hasta: null, norma: 'Prueba', articulo: null, enlace: null, estado: 'publicado' })
  const T = { paga: 'trabajador' }, E = { paga: 'empresa' }
  const REGLAS = [
    regla('tope_max_mes', 5000, {}, 'eur_mes'), regla('tope_min_mes', 1500, {}, 'eur_mes'), regla('tope_min_hora', 9, {}, 'eur_hora'), regla('base_min_mes', 1500, { grupo: 5 }, 'eur_mes'), regla('base_min_hora', 9, { grupo: 5 }, 'eur_hora'),
    ...[T, E].flatMap((q) => [regla('comunes', 5, q), regla('equidad', 0.1, q), regla('desempleo', 2, { ...q, contrato: 'indefinido' }), regla('formacion', 0.1, q)]), regla('garantia_salarial', 0.2, E),
    regla('accidentes', 1, { cnae_version: '2025', cnae: '56', contingencia: 'incapacidad_temporal' }), regla('accidentes', 1, { cnae_version: '2025', cnae: '56', contingencia: 'invalidez_y_muerte' }),
  ]
  const base = (b: Bruto, reglas = REGLAS): number => {
    const r = calcularNeto(b.calculo, new LectorReglas(reglas, '2026-03-31'), { ...b.datos, contrato: 'indefinido', actividades: [{ version: '2025', codigo: '5610' }], irpf: 2 })
    if (!r.ok) throw new Error(r.faltan.join(' '))
    return r.neto.bases.totalComunes
  }
  it('la base es lo cobrado, con las pagas repartidas o aparte', () => {
    expect(base(bruto())).toBe(175000)
    expect(base(bruto({ condiciones: [condicion({ pagas_prorrateadas: false })] }))).toBe(175000)
  })
  it('con un cambio de jornada, la mínima suma las horas de una parte y los días de la otra', () => {
    // 40 horas × 9 = 360, y 1.500 × 16 / 30 = 800: 1.160. Cobra 600 × 14 / 30 × 0,5 + 600 × 16 / 30 + pagas, menos que eso.
    expect(base(bruto({ condiciones: [condicion(PARCIAL), condicion({ vigente_desde: '2026-03-15' })], salario: [pactado(600, { origen: 'convenio' })] }))).toBe(116000)
  })
  it('a tiempo parcial no pide la mínima por meses, que no usa', () => {
    expect(base(bruto({ condiciones: [condicion(PARCIAL)], salario: [pactado(600)] }), REGLAS.filter((r) => r.clave !== 'base_min_mes'))).toBe(79200)
  })
})
