// NOM2a · Del bruto al neto. Todos los importes son inventados; las cuentas de la izquierda están hechas a mano.
import { describe, expect, it } from 'vitest'
import { calcularConceptos, type Entrada, type FilaConcepto } from '../../../supabase/functions/_shared/nomina/conceptos.ts'
import { calcularNeto, cuotaACuatro, cuotaDirecta, type DatosNeto, type Neto } from '../../../supabase/functions/_shared/nomina/neto.ts'
import { LectorReglas, type Ambito, type FilaRegla } from '../../../supabase/functions/_shared/nomina/reglas.ts'

const regla = (clave: string, valor: number, ambito: Ambito = {}, unidad = 'pct', x: Partial<FilaRegla> = {}): FilaRegla =>
  ({ clave, ambito, valor, unidad, desde: '2026-01-01', hasta: '2026-12-31', norma: 'Prueba', articulo: null, enlace: null, estado: 'publicado', ...x })
const T = { paga: 'trabajador' }, E = { paga: 'empresa' }
const REGLAS: FilaRegla[] = [
  regla('tope_max_mes', 5101.2, {}, 'eur_mes'), regla('tope_max_dia', 170.04, {}, 'eur_dia'), regla('tope_min_mes', 1424.4, {}, 'eur_mes'), regla('tope_min_hora', 8.58, {}, 'eur_hora'),
  regla('base_min_mes', 1989.3, { grupo: 1 }, 'eur_mes'), regla('base_min_mes', 1424.4, { grupo: 4 }, 'eur_mes'), regla('base_min_dia', 47.48, { grupo: 8 }, 'eur_dia'), regla('base_min_hora', 8.58, { grupo: 4 }, 'eur_hora'), regla('base_min_hora', 11.98, { grupo: 1 }, 'eur_hora'),
  regla('comunes', 4.7, T), regla('comunes', 23.6, E), regla('equidad', 0.15, T), regla('equidad', 0.75, E),
  regla('desempleo', 1.55, { ...T, contrato: 'indefinido' }), regla('desempleo', 5.5, { ...E, contrato: 'indefinido' }), regla('desempleo', 1.6, { ...T, contrato: 'temporal' }), regla('desempleo', 6.7, { ...E, contrato: 'temporal' }),
  regla('garantia_salarial', 0.2, E), regla('formacion', 0.1, T), regla('formacion', 0.6, E),
  regla('horas_extra', 4.7, { ...T, tipo: 'resto' }), regla('horas_extra', 23.6, { ...E, tipo: 'resto' }), regla('horas_extra', 2, { ...T, tipo: 'fuerza_mayor' }), regla('horas_extra', 12, { ...E, tipo: 'fuerza_mayor' }),
  regla('solidaridad', 0.19, { ...T, tramo: 1 }), regla('solidaridad', 0.96, { ...E, tramo: 1 }), regla('solidaridad', 0.21, { ...T, tramo: 2 }), regla('solidaridad', 1.04, { ...E, tramo: 2 }),
  regla('solidaridad', 0.24, { ...T, tramo: 3 }), regla('solidaridad', 1.22, { ...E, tramo: 3 }), regla('solidaridad_hasta', 5611.32, { tramo: 1 }, 'eur_mes'), regla('solidaridad_hasta', 7651.8, { tramo: 2 }, 'eur_mes'),
  regla('accidentes', 0.8, { cnae_version: '2025', cnae: '56', contingencia: 'incapacidad_temporal' }), regla('accidentes', 0.7, { cnae_version: '2025', cnae: '56', contingencia: 'invalidez_y_muerte' }),
  regla('accidentes', 3.25, { cnae_version: '2025', ocupacion: 'f', contingencia: 'incapacidad_temporal' }), regla('accidentes', 3.45, { cnae_version: '2025', ocupacion: 'f', contingencia: 'invalidez_y_muerte' }),
  regla('contrato_corto', 33.62, E, 'eur'), regla('exento_dieta', 26.67, { pais: 'espana', pernocta: false }, 'eur_dia'), regla('exento_seguro_medico', 500, {}, 'eur_anio'),
  regla('exento_indemnizacion', 180000, {}, 'eur'), regla('retencion_atrasos', 15),
]
const c = (codigo: string, x: Partial<FilaConcepto> = {}): FilaConcepto => ({
  codigo, propio: false, padre: null, padre_base: null, desde: '2023-01-01', nombre: codigo.replaceAll('_', ' '), clase: 'salarial', cotiza_cc: 'si', cotiza_at: 'si', tributa: 'si',
  exento_clave: null, exento_ambito: null, exento_por: null, hora_extra: null, liquidacion: 'mes', en_extra: false, en_vacaciones: true, en_it: true, proporcional: 'nada', formula: null,
  cra: '0001', cuenta: '640', orden: 10, norma: null, nota: null, por_revisar: false, ...x,
})
const NO = { cotiza_cc: 'no', cotiza_at: 'no', tributa: 'no' } as const, EXCESO = { cotiza_cc: 'exceso', cotiza_at: 'exceso', tributa: 'exceso' } as const
const CONCEPTOS = [
  c('salario'), c('prorrata_pagas', { orden: 20 }), c('extra', { cotiza_cc: 'no', hora_extra: 'resto' }), c('extra_mayor', { cotiza_cc: 'no', hora_extra: 'fuerza_mayor' }),
  c('paga', { cotiza_cc: 'prorrata', cotiza_at: 'prorrata' }), c('vacaciones', { liquidacion: 'vacaciones' }), c('atrasos', { liquidacion: 'atrasos' }), c('atrasos_viejos', { liquidacion: 'atrasos', tributa: 'atrasos' }),
  c('dieta', { clase: 'no_salarial', ...EXCESO, exento_clave: 'exento_dieta', exento_ambito: { pais: 'espana', pernocta: false }, exento_por: 'dia', formula: 'unidades * precio' }),
  c('medico', { clase: 'especie', tributa: 'exceso', exento_clave: 'exento_seguro_medico', exento_ambito: {}, exento_por: 'persona_anio' }), c('coche', { clase: 'especie' }),
  c('despido', { clase: 'indemnizacion', ...EXCESO, exento_clave: 'exento_indemnizacion', exento_ambito: {}, exento_por: 'indemnizacion_legal', liquidacion: 'doce_anteriores' }),
  c('fin_temporal', { clase: 'indemnizacion', ...EXCESO, tributa: 'si', exento_clave: 'exento_indemnizacion', exento_ambito: {}, exento_por: 'indemnizacion_legal', liquidacion: 'doce_anteriores' }),
  c('it_empresa', { clase: 'prestacion', ...NO, tributa: 'si' }), c('it_prestacion', { clase: 'prestacion', ...NO, tributa: 'si' }), c('anticipo', { clase: 'deduccion', ...NO }), c('dudoso', { por_revisar: true }),
]
const DATOS: DatosNeto = { grupo: 4, contrato: 'indefinido', dias: 30, actividades: [{ version: '2025', codigo: '5629' }, { version: '2009', codigo: '1111' }], irpf: '10' }
const correr = (entradas: Entrada[], x: Partial<DatosNeto> = {}, reglas = REGLAS, fecha = '2026-03-31') =>
  calcularNeto(calcularConceptos(CONCEPTOS, entradas, { dias: 30, dias_mes: 30 }), new LectorReglas(reglas, fecha), { ...DATOS, ...x })
const neto = (...a: Parameters<typeof correr>): Neto => { const r = correr(...a); if (!r.ok) throw new Error(r.faltan.join(' ')); return r.neto }
const faltan = (...a: Parameters<typeof correr>): string[] => { const r = correr(...a); return r.ok ? [] : r.faltan }
const cuota = (n: Neto, contingencia: string, paga: string): number[] => n.cuotas.filter((q) => q.contingencia === contingencia && q.paga === paga).map((q) => q.centimos)
const sueldo = (importe: number): Entrada => ({ codigo: 'salario', importe })

describe('un mes normal', () => {
  const n = neto([sueldo(150000), { codigo: 'prorrata_pagas', importe: 25000 }, { codigo: 'anticipo', importe: 10000 }])
  it('cada contingencia por su lado, el líquido y el coste', () => {
    expect(n.bases).toMatchObject({ totalComunes: 175000, totalAccidentes: 175000, irpf: 175000, exentoIrpf: 0 })
    expect(n.cuotas.map((q) => [q.paga[0], q.contingencia, q.centimos])).toEqual([
      ['t', 'comunes', 8225], ['t', 'equidad', 263], ['t', 'desempleo', 2713], ['t', 'formacion', 175],
      ['e', 'comunes', 41300], ['e', 'equidad', 1313], ['e', 'desempleo', 9625], ['e', 'garantia_salarial', 350], ['e', 'formacion', 1050], ['e', 'incapacidad_temporal', 1400], ['e', 'invalidez_y_muerte', 1225]])
    expect(n).toMatchObject({ devengado: 175000, trabajador: 11376, empresa: 56263, retenido: 17500, descuentos: 10000, liquido: 136124, coste: 231263, provisional: false, avisos: [] })
  })
  it('dice de dónde sale', () => {
    expect(n.cuotas[0].cuenta).toBe('1.750,00 × 4,70 %')
    expect(n.bases.comunes).toEqual([{ que: 'mes', dias: 30, calculada: 175000, base: 175000, limite: null, cuenta: '1.500,00 + 250,00' }])
    expect(n.retencion).toEqual([{ base: 175000, tipo: 1000, centimos: 17500, cuenta: '1.750,00 × 10,00 %' }])
  })
  it('el desempleo de un temporal, y el recargo de un contrato de menos de 30 días', () => {
    const t = neto([sueldo(200000)], { contrato: 'temporal', acabaContratoCorto: true })
    expect([cuota(t, 'desempleo', 'trabajador'), cuota(t, 'desempleo', 'empresa'), cuota(t, 'contrato_corto', 'empresa')]).toEqual([[3200], [13400], [3362]])
  })
})

describe('el redondeo, como sale en las nóminas de Cegid', () => {
  it('pasa por cuatro decimales y luego a dos: 9,254978 → 9,2550 → 9,26', () => {
    expect([cuotaDirecta(138134, 67), cuotaACuatro(138134, 67)]).toEqual([925, 926])
    expect([cuotaACuatro(100, 50), cuotaACuatro(98, 50), cuotaACuatro(0, 470)]).toEqual([1, 0, 0])
  })
  it('accidentes, por trozos y directo: 803,376 + 83,496 céntimos son 803 + 83', () => {
    const n = neto([sueldo(149000)], { dias: 27, situaciones: [{ motivo: 'baja', dias: 3, baseDiaria: 5000 }] })
    // 1.490,00 × 0,70 % = 10,43 y 150,00 × 0,70 % = 1,05
    expect(n.cuotas.find((q) => q.contingencia === 'invalidez_y_muerte')).toMatchObject({ centimos: 1148, cuenta: '1.490,00 × 0,70 % + 150,00 × 0,70 %' })
    const suelto = neto([sueldo(100422)], { grupo: 4, dias: 28, parcial: { horas: 100, coeficiente: '0.75' }, situaciones: [{ motivo: 'baja', dias: 3, baseDiaria: 3479 }] })
    expect(cuota(suelto, 'incapacidad_temporal', 'empresa')).toEqual([803 + 83])
  })
})

it('la retención va directa a céntimos: 9,254978 son 9,25', () => expect(neto([sueldo(138134)], { irpf: '0.67' }).retenido).toBe(925))
it('la ocupación manda sobre la actividad en accidentes', () => {
  const n = neto([sueldo(200000)], { ocupacion: 'f' })
  expect([cuota(n, 'incapacidad_temporal', 'empresa'), cuota(n, 'invalidez_y_muerte', 'empresa')]).toEqual([[6500], [6900]])
})

describe('la mínima y la máxima', () => {
  it('sube a la mínima del grupo; accidentes, solo a la general (art. 1.2)', () => {
    const n = neto([sueldo(170000)], { grupo: 1 })
    expect(n.bases.comunes[0]).toMatchObject({ calculada: 170000, base: 198930, limite: 'minima' })
    expect(n.bases.totalAccidentes).toBe(170000)
    expect(neto([sueldo(100000)], { grupo: 1 }).bases.totalAccidentes).toBe(142440)
  })
  it('en proporción a los días', () => expect(neto([sueldo(10000)], { dias: 7 }).bases.totalComunes).toBe(33236))
  it('grupos de 8 a 11: por días reales, 31 en marzo', () => {
    expect(neto([sueldo(100000)], { grupo: 8, dias: 31 }).bases).toMatchObject({ totalComunes: 147188, totalAccidentes: 147188 })
    expect(neto([sueldo(900000)], { grupo: 8, dias: 31 }).bases.totalComunes).toBe(527124)
  })
  it('a tiempo parcial, la mínima va por horas y la máxima no baja', () => {
    expect(neto([sueldo(80000)], { grupo: 1, parcial: { horas: 100, coeficiente: '0.6' } }).bases).toMatchObject({ totalComunes: 119800, totalAccidentes: 85800 })
    const parcial = { horas: 132, coeficiente: '0.75' }
    expect(neto([sueldo(100000)], { parcial }).bases.totalComunes).toBe(113256)
    expect(neto([sueldo(600000)], { parcial }).bases.totalComunes).toBe(510120)
  })
  it('lo que pasa de la máxima lleva la cuota de solidaridad, por tramos', () => {
    const n = neto([sueldo(900000)])
    expect(n.cuotas.filter((q) => q.contingencia === 'solidaridad' && q.paga === 'trabajador').map((q) => [q.base, q.centimos])).toEqual([[51012, 97], [204048, 429], [134820, 324]])
    expect(cuota(n, 'solidaridad', 'empresa')).toEqual([490, 2122, 1645])
    expect(neto([sueldo(520000)]).cuotas.filter((q) => q.contingencia === 'solidaridad').map((q) => q.base)).toEqual([9880, 9880])
    expect(neto([sueldo(300000)], { dias: 15 }).cuotas.filter((q) => q.contingencia === 'solidaridad').map((q) => q.base)).toEqual([25506, 19434, 25506, 19434])
    expect(cuota(neto([sueldo(510120)]), 'solidaridad', 'empresa')).toEqual([])
    // Con una baja, los tramos son los de todos los días de alta, y avisa.
    const conBaja = neto([sueldo(520000)], { dias: 20, situaciones: [{ motivo: 'baja', dias: 10, baseDiaria: 5500 }] })
    expect(conBaja.cuotas.filter((q) => q.contingencia === 'solidaridad' && q.paga === 'empresa').map((q) => q.base)).toEqual([9880])
    expect(conBaja.avisos[0]).toContain('solidaridad')
  })
})

describe('horas extra, pagas y vacaciones', () => {
  it('las horas extra no van a comunes, sí a accidentes, y llevan su cuota aparte', () => {
    const n = neto([sueldo(200000), { codigo: 'extra', importe: 10000 }, { codigo: 'extra_mayor', importe: 5000 }])
    expect(n.bases).toMatchObject({ totalComunes: 200000, totalAccidentes: 215000, irpf: 215000 })
    expect([cuota(n, 'horas_extra', 'trabajador'), cuota(n, 'horas_extra', 'empresa'), cuota(n, 'horas_extra_mayor', 'trabajador'), cuota(n, 'horas_extra_mayor', 'empresa')]).toEqual([[470], [2360], [100], [600]])
    // Desempleo, garantía salarial y formación van sobre la de accidentes: 2.150,00.
    expect([cuota(n, 'comunes', 'trabajador'), cuota(n, 'desempleo', 'trabajador'), cuota(n, 'garantia_salarial', 'empresa'), cuota(n, 'formacion', 'empresa')]).toEqual([[9400], [3333], [430], [1290]])
    expect(neto([sueldo(200000), { codigo: 'extra', importe: 10000 }], { parcial: { horas: 80, coeficiente: '0.5' } }).avisos[0]).toContain('tiempo parcial')
  })
  it('una paga aparte cotiza repartida: el mes que no se cobra también', () => {
    const pagasDelAnio = [{ codigo: 'paga', nombre: 'Pagas extra', anual: 360000 }]
    expect(neto([sueldo(200000)], { pagasDelAnio }).bases).toMatchObject({ totalComunes: 230000, irpf: 200000 })
    expect(neto([sueldo(200000), { codigo: 'paga', importe: 180000 }], { pagasDelAnio }).bases).toMatchObject({ totalComunes: 230000, irpf: 380000 })
    expect(neto([sueldo(100000)], { dias: 15, pagasDelAnio }).bases.totalComunes).toBe(115000)
    expect(neto([sueldo(200000)], { grupo: 8, dias: 31, pagasDelAnio }).bases.totalComunes).toBe(230575)
    expect(faltan([sueldo(200000), { codigo: 'paga', importe: 180000 }], { pagasDelAnio: [{ codigo: 'otra', nombre: 'Otra', anual: 100 }] })[0]).toContain('«paga» cotiza repartida')
    expect(faltan([sueldo(200000)], { pagasDelAnio: [{ codigo: 'paga', nombre: 'Pagas extra', anual: 0 }] })).toEqual(['Falta el importe del año de «Pagas extra».'])
    expect(neto([sueldo(200000), { codigo: 'prorrata_pagas', importe: 100 }], { pagasDelAnio }).avisos[0]).toContain('que no sean las mismas')
    expect(faltan([sueldo(200000), { codigo: 'paga', importe: 180000 }])).toEqual(['«paga» cotiza repartida entre los doce meses: falta su importe del año.'])
  })
  it('las vacaciones no disfrutadas, aparte, por sus días', () => {
    const n = neto([sueldo(80000), { codigo: 'vacaciones', importe: 20000 }], { dias: 12, diasVacaciones: 5 })
    expect(n.bases.comunes.map((t) => [t.que, t.base, t.limite])).toEqual([['mes', 80000, null], ['vacaciones', 23740, 'minima']])
    expect(neto([sueldo(80000), { codigo: 'vacaciones', importe: 5000 }], { dias: 12, diasVacaciones: 5, parcial: { horas: 40, coeficiente: '0.5' } }).bases.comunes[1].base).toBe(11870)
    // No pasan de la máxima de sus días, y en accidentes van junto a lo trabajado: 640,48 + 320,48 son 960,96, no 640 + 320.
    expect(neto([sueldo(80000), { codigo: 'vacaciones', importe: 100000 }], { dias: 12, diasVacaciones: 5 }).bases.comunes[1]).toMatchObject({ base: 85020, limite: 'maxima' })
    expect(cuota(neto([sueldo(80060), { codigo: 'vacaciones', importe: 40060 }], { dias: 12, diasVacaciones: 5 }), 'incapacidad_temporal', 'empresa')).toEqual([961])
    expect(faltan([sueldo(80000), { codigo: 'vacaciones', importe: -20000 }], { diasVacaciones: 5 })[0]).toContain('en positivo')
    expect(faltan([sueldo(80000), { codigo: 'vacaciones', importe: 20000 }], { diasVacaciones: 91 })[0]).toContain('demasiados días')
    expect(faltan([sueldo(80000), { codigo: 'vacaciones', importe: 20000 }])).toEqual(['Faltan los días de vacaciones no disfrutadas que se pagan.'])
    expect(faltan([sueldo(80000)], { diasVacaciones: 2 })[0]).toContain('ninguna línea')
  })
})

describe('con una baja en el mes', () => {
  const entradas: Entrada[] = [sueldo(120000), { codigo: 'it_empresa', importe: 20000 }, { codigo: 'it_prestacion', importe: 10000 }]
  it('cotiza por su base de cada día, y lo adelantado se resta del coste', () => {
    const n = neto(entradas, { dias: 20, situaciones: [{ motivo: 'baja', dias: 10, baseDiaria: 5500 }] })
    expect(n.bases).toMatchObject({ totalComunes: 175000, irpf: 150000 })
    expect(n).toMatchObject({ devengado: 150000, trabajador: 11376, pagoDelegado: 10000, coste: 150000 + 56263 - 10000 })
    expect(n.bases.comunes[1].cuenta).toBe('55,00 × 10 días')
  })
  it('si la paga directamente la mutua, al trabajador no se le descuenta la cuota de esos días', () => {
    const n = neto([sueldo(120000)], { dias: 20, situaciones: [{ motivo: 'baja', dias: 10, baseDiaria: 5500, pagoDirecto: true }] })
    expect(n).toMatchObject({ trabajador: 5640 + 180 + 1860 + 120, empresa: 56263 })
  })
  it('un día de baja no baja de la mínima, y uno sin sueldo va por ella', () => {
    expect(neto([sueldo(120000)], { dias: 20, situaciones: [{ motivo: 'baja', dias: 10, baseDiaria: 3000 }] }).bases.totalComunes).toBe(167480)
    expect(neto([sueldo(120000)], { dias: 20, situaciones: [{ motivo: 'sin_sueldo', dias: 10 }] }).bases.totalComunes).toBe(167480)
    expect(neto([sueldo(120000)], { dias: 28, parcial: { horas: 60, coeficiente: '0.5' }, situaciones: [{ motivo: 'baja', dias: 3, baseDiaria: 2000 }] }).bases.totalComunes).toBe(126000)
  })
  it('el mes entero de baja', () => {
    const n = neto([{ codigo: 'it_empresa', importe: 90000 }], { dias: 0, situaciones: [{ motivo: 'baja', dias: 30, baseDiaria: 5500 }] })
    expect(n.bases.totalComunes).toBe(165000)
  })
  it('lo que falta o no cuadra', () => {
    expect(faltan(entradas, { dias: 20, situaciones: [{ motivo: 'baja', dias: 10 }] })).toEqual(['Falta la base de cotización de cada día de baja.'])
    expect(faltan(entradas, { dias: 25, situaciones: [{ motivo: 'baja', dias: 10, baseDiaria: 1 }] })).toEqual(['Los días de cotización pasan de los del mes.'])
    expect(faltan(entradas, { dias: 20, situaciones: [{ motivo: 'baja', dias: 10, baseDiaria: 5500, baseDiariaAccidentes: 0 }] })).toEqual(['Falta la base de cotización de cada día de baja.'])
    expect(faltan(entradas)).toEqual(['Se paga «it empresa» y no dice cuántos días de baja son.'])
    expect(faltan(entradas, { dias: 20, situaciones: [{ motivo: 'baja', dias: 10, baseDiaria: 5500, pagoDirecto: true }] })[0]).toContain('no puede ir en la nómina y pagarla directamente')
    expect(faltan([sueldo(120000), { codigo: 'it_prestacion', importe: -100 }], { dias: 20, situaciones: [{ motivo: 'baja', dias: 10, baseDiaria: 5500 }] })[0]).toContain('se escribe en positivo')
    expect(faltan([sueldo(120000)], { dias: 20, situaciones: [{ motivo: 'huelga' as 'baja', dias: 10, baseDiaria: 5500 }] })[0]).toContain('«huelga»')
  })
  it('un concepto del despacho cuenta como el de base del que nace; si nace de otro del despacho, no se descuenta y avisa', () => {
    const con = (x: Partial<FilaConcepto>): Neto => {
      const conceptos = [...CONCEPTOS, c('72', { clase: 'prestacion', ...NO, tributa: 'si', propio: true, ...x })]
      const r = calcularNeto(calcularConceptos(conceptos, [sueldo(120000), { codigo: '72', importe: 10000 }], { dias: 30, dias_mes: 30 }), new LectorReglas(REGLAS, '2026-03-31'), { ...DATOS, dias: 20, situaciones: [{ motivo: 'baja', dias: 10, baseDiaria: 5500 }] })
      if (!r.ok) throw new Error(r.faltan.join(' '))
      return r.neto
    }
    expect(con({ padre: 'it_prestacion', padre_base: true })).toMatchObject({ pagoDelegado: 10000, avisos: [] })
    expect(con({ padre: 'it_empresa', padre_base: true })).toMatchObject({ pagoDelegado: 0, avisos: [] })
    expect(con({ padre: '71', padre_base: false })).toMatchObject({ pagoDelegado: 0, provisional: true })
  })
  it('la base de accidentes puede ser otra, y en un pago directo no se le descuenta ninguna de las dos', () => {
    const n = neto([sueldo(120000)], { dias: 20, situaciones: [{ motivo: 'baja', dias: 10, baseDiaria: 5500, baseDiariaAccidentes: 6000, pagoDirecto: true }] })
    expect(n.bases).toMatchObject({ totalComunes: 175000, totalAccidentes: 180000 })
    expect(n).toMatchObject({ trabajador: 5640 + 180 + 1860 + 120, empresa: 41300 + 1313 + 9900 + 360 + 1080 + (960 + 480) + (840 + 420) })
  })
  it('en accidentes, la mínima de la baja es la general y no la del grupo; y la máxima, la de sus días', () => {
    const situaciones = [{ motivo: 'baja' as const, dias: 10, baseDiaria: 3000 }]
    expect(neto([sueldo(200000)], { grupo: 1, dias: 20, situaciones }).bases).toMatchObject({ totalComunes: 200000 + 66310, totalAccidentes: 200000 + 47480 })
    expect(neto([sueldo(120000)], { dias: 20, situaciones: [{ ...situaciones[0], baseDiaria: 20000 }] }).bases.totalComunes).toBe(120000 + 170040)
  })
  it('sin sueldo a tiempo parcial, la mínima en su parte', () => {
    expect(neto([sueldo(100000)], { dias: 20, parcial: { horas: 60, coeficiente: '0.5' }, situaciones: [{ motivo: 'sin_sueldo', dias: 10 }] }).bases.totalComunes).toBe(100000 + 23740)
  })
  it('31 días a tiempo parcial con una baja: valen, sin pasar de la máxima de un mes', () => {
    const x: Partial<DatosNeto> = { dias: 1, parcial: { horas: 4, coeficiente: '0.5' }, situaciones: [{ motivo: 'baja', dias: 30, baseDiaria: 17004 }] }
    expect(neto([sueldo(17004)], x).bases.totalComunes).toBe(510120)
    expect(faltan([sueldo(17004)], x, REGLAS, '2026-04-30')).toEqual(['Los días de cotización pasan de los del mes.'])
    expect(faltan([sueldo(17004)], { ...x, parcial: undefined })).toEqual(['Los días de cotización pasan de los del mes.'])
  })
})

describe('lo exento y lo que no es dinero', () => {
  it('una dieta, solo lo que pasa del límite de cada día', () => {
    const n = neto([sueldo(200000), { codigo: 'dieta', unidades: 3, precio: 3000 }, { codigo: 'dieta', unidades: 2, precio: 2000 }])
    expect(n.bases).toMatchObject({ totalComunes: 200999, irpf: 200999, exentoIrpf: 12001 })
    expect(n.devengado).toBe(213000)
    // Una devolución, al revés y por lo mismo. Sin unidades, o con ellas al revés, no se sabe el límite.
    expect(neto([sueldo(200000), { codigo: 'dieta', unidades: -3, precio: 3000 }]).bases.irpf).toBe(200000 - 999)
    expect(neto([sueldo(200000), { codigo: 'dieta', unidades: -2, precio: 2000 }]).bases.irpf).toBe(200000)
    for (const unidades of [0, -1]) expect(faltan([sueldo(200000), { codigo: 'medico', importe: 10000, unidades }])).toEqual(['Falta a cuántas personas cubre «medico».'])
  })
  it('el seguro médico cotiza entero y tributa lo que pasa de su límite; se resta del líquido porque ya se ha entregado', () => {
    const n = neto([sueldo(200000), { codigo: 'medico', importe: 10000, unidades: 2 }])
    expect(n.bases).toMatchObject({ totalComunes: 210000, irpf: 201667 })
    expect(n).toMatchObject({ especie: 10000, liquido: 210000 - 10000 - n.trabajador - 20167 })
    expect(faltan([sueldo(200000), { codigo: 'medico', importe: 10000 }])).toEqual(['Falta a cuántas personas cubre «medico».'])
  })
  it('una indemnización hasta lo que marca la ley ni cotiza ni tributa; el resto, sí, y avisa', () => {
    const justa = neto([sueldo(200000), { codigo: 'despido', importe: 300000 }], { indemnizacionLegal: 300000 })
    expect(justa).toMatchObject({ provisional: false, bases: { totalComunes: 200000, irpf: 200000, exentoIrpf: 300000 } })
    const mayor = neto([sueldo(200000), { codigo: 'despido', importe: 300000 }], { indemnizacionLegal: 250000 })
    expect(mayor).toMatchObject({ provisional: true, bases: { totalComunes: 250000, irpf: 250000 } })
    expect(faltan([sueldo(200000), { codigo: 'despido', importe: 300000 }])).toEqual(['Falta la indemnización que marca la ley para «despido».'])
    expect(faltan([sueldo(200000)], { indemnizacionLegal: -1 })[0]).toContain('en positivo')
  })
  it('en el IRPF hay además un techo; y la del fin de un temporal tributa entera sin gastar el límite', () => {
    expect(neto([sueldo(200000), { codigo: 'despido', importe: 20000000 }], { indemnizacionLegal: 20000000 }).bases).toMatchObject({ totalComunes: 200000, irpf: 2200000 })
    expect(neto([sueldo(200000), { codigo: 'fin_temporal', importe: 30000 }], { indemnizacionLegal: 30000 }).bases).toMatchObject({ totalComunes: 200000, irpf: 230000 })
  })
})

describe('lo que la deja provisional', () => {
  it('unos atrasos cotizan en otros meses; los de años anteriores llevan su retención fija', () => {
    const n = neto([sueldo(200000), { codigo: 'atrasos', importe: 10000 }, { codigo: 'atrasos_viejos', importe: 20000 }])
    expect(n.bases).toMatchObject({ totalComunes: 230000, irpf: 210000, irpfAtrasos: 20000 })
    expect(n.retencion.map((r) => [r.tipo, r.centimos])).toEqual([[1000, 21000], [1500, 3000]])
    expect(n).toMatchObject({ provisional: true, retenido: 24000 })
    expect(n.avisos).toHaveLength(2)
    expect(faltan([sueldo(200000), { codigo: 'atrasos', importe: -100 }])[0]).toContain('otros meses')
  })
  it('un concepto sin revisar, un valor sin publicar y un líquido negativo', () => {
    expect(neto([sueldo(200000), { codigo: 'dudoso', importe: 100 }]).avisos).toEqual(['Nadie ha revisado cómo cotiza y tributa «dudoso».'])
    expect(neto([sueldo(200000)], {}, REGLAS.map((r) => (r.clave === 'formacion' ? { ...r, estado: 'proyecto' as const } : r))).avisos).toEqual(['Usa 2 valores de la ley sin publicar o sin comprobar.'])
    expect(neto([sueldo(150000), { codigo: 'anticipo', importe: 150000 }]).avisos[0]).toContain('negativo')
  })
})

describe('sin un dato no se calcula, y se dice cuál', () => {
  it('un valor de la ley, la actividad del año o un concepto', () => {
    expect(faltan([sueldo(200000)], {}, REGLAS.filter((r) => r.clave !== 'garantia_salarial'))).toEqual(['Falta el tipo de garantía salarial (parte de la empresa) del 31/03/2026.'])
    expect(faltan([sueldo(200000)], { actividades: [{ version: '2009', codigo: '5629' }] })).toEqual(['Falta el código de actividad de cuatro cifras (CNAE-2025) del 31/03/2026.'])
    expect(faltan([{ codigo: 'salario' }])).toEqual(['Falta el importe de «salario».'])
    expect(faltan([sueldo(200000)], {}, REGLAS, '2027-01-31').length).toBeGreaterThan(5)
  })
  it('un dato del mes mal puesto', () => {
    expect(faltan([sueldo(1)], { grupo: 12 })).toEqual(['Falta el grupo de cotización, del 1 al 11.'])
    expect(faltan([sueldo(1)], { dias: 31 })).toEqual(['Los días de cotización pasan de los del mes.'])
    expect(faltan([sueldo(1)], { grupo: 8, dias: 29 }, REGLAS, '2026-02-28')).toEqual(['Los días de cotización pasan de los del mes.'])
    expect(faltan([sueldo(1)], { dias: 0 })[0]).toContain('ningún día trabajado')
    expect(faltan([sueldo(1)], { contrato: 'alternancia' })[0]).toContain('cuota única')
    expect(faltan([sueldo(1)], { contrato: 'otro' as 'temporal' })[0]).toContain('indefinido o temporal')
    for (const horas of [-1, 0, 249]) expect(faltan([sueldo(1)], { parcial: { horas, coeficiente: '0.5' } })).toEqual(['Las horas del mes no cuadran con los días.'])
    expect(faltan([sueldo(1)], { dias: 7.5 })[0]).toContain('enteros')
    for (const irpf of ['', '101', '-1', '12.345', 'dos']) expect(faltan([sueldo(1)], { irpf })[0]).toContain('retención')
    expect(faltan([sueldo(1)], { parcial: { horas: 80, coeficiente: 0 } })[0]).toContain('jornada')
    expect(faltan([sueldo(1)], { parcial: { horas: 'ochenta', coeficiente: 1 } })[0]).toContain('No es un número')
  })
  it('hasta 2025 usa la actividad de 2009, y antes de 2025 no hay solidaridad', () => {
    const de = (anio: string) => REGLAS.filter((r) => !r.clave.startsWith('solidaridad') && r.clave !== 'accidentes').map((r) => ({ ...r, desde: `${anio}-01-01`, hasta: `${anio}-12-31` }))
    const de2009 = ['incapacidad_temporal', 'invalidez_y_muerte'].map((contingencia) => regla('accidentes', 1, { cnae_version: '2009', cnae: '1111', contingencia }, 'pct', { desde: '2023-01-01', hasta: '2025-12-31' }))
    expect(cuota(neto([sueldo(900000)], {}, [...de('2024'), ...de2009], '2024-05-31'), 'incapacidad_temporal', 'empresa')).toEqual([5101])
    const solidaridad2025 = REGLAS.filter((r) => r.clave.startsWith('solidaridad')).map((r) => ({ ...r, desde: '2025-01-01', hasta: '2025-12-31' }))
    expect(cuota(neto([sueldo(900000)], {}, [...de('2025'), ...solidaridad2025, ...de2009], '2025-05-31'), 'solidaridad', 'empresa')).toEqual([490, 2122, 1645])
  })
})

it('todo suma: lo devengado es el líquido más lo que se quita, y las cuotas dan los totales', () => {
  for (let i = 1; i <= 200; i++) {
    const n = neto([sueldo(3177 * i), { codigo: 'extra', importe: 131 * i }, { codigo: 'coche', importe: 17 * i }, { codigo: 'dieta', unidades: 3, precio: 13 * i }, { codigo: 'anticipo', importe: 7 * i }],
      { dias: 1 + (i % 20), irpf: ((i * 13) % 3000) / 100, situaciones: [{ motivo: 'baja', dias: i % 10, baseDiaria: 4000 + i }] })
    expect(n.liquido + n.especie + n.trabajador + n.retenido + n.descuentos).toBe(n.devengado)
    expect(n.cuotas.reduce((s, q) => s + q.centimos, 0)).toBe(n.trabajador + n.empresa)
    for (const cual of ['comunes', 'accidentes'] as const) expect(n.bases[cual].reduce((s, t) => s + t.base, 0)).toBe(cual === 'comunes' ? n.bases.totalComunes : n.bases.totalAccidentes)
  }
})
