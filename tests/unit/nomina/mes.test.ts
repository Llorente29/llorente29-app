// NOM2c · El mes de una empresa. Personas, contratos e importes, inventados; las cuentas están hechas a mano.
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { FilaConcepto } from '../../../supabase/functions/_shared/nomina/conceptos.ts'
import { calcularMes, VERSION_MOTOR, type CondicionDelMes, type ConceptoConHuella, type EntradaMes, type EntradaPersona, type PersonaDelMes, type Recibo } from '../../../supabase/functions/_shared/nomina/mes.ts'
import { leerPeticion, tandas } from '../../../supabase/functions/_shared/nomina/peticion.ts'
import type { Ambito, FilaRegla } from '../../../supabase/functions/_shared/nomina/reglas.ts'

const regla = (clave: string, valor: number, ambito: Ambito = {}, unidad = 'pct'): FilaRegla =>
  ({ clave, ambito, valor, unidad, desde: '2026-01-01', hasta: '2026-12-31', norma: 'Prueba', articulo: null, enlace: null, estado: 'publicado' })
const T = { paga: 'trabajador' }, E = { paga: 'empresa' }
const REGLAS: FilaRegla[] = [
  regla('tope_max_mes', 5101.2, {}, 'eur_mes'), regla('tope_max_dia', 170.04, {}, 'eur_dia'), regla('tope_min_mes', 1424.4, {}, 'eur_mes'), regla('tope_min_hora', 8.58, {}, 'eur_hora'),
  regla('base_min_mes', 1424.4, { grupo: 5 }, 'eur_mes'), regla('base_min_hora', 8.58, { grupo: 5 }, 'eur_hora'),
  regla('comunes', 4.7, T), regla('comunes', 23.6, E), regla('equidad', 0.15, T), regla('equidad', 0.75, E),
  regla('desempleo', 1.55, { ...T, contrato: 'indefinido' }), regla('desempleo', 5.5, { ...E, contrato: 'indefinido' }), regla('desempleo', 1.6, { ...T, contrato: 'temporal' }), regla('desempleo', 6.7, { ...E, contrato: 'temporal' }),
  regla('garantia_salarial', 0.2, E), regla('formacion', 0.1, T), regla('formacion', 0.6, E),
  regla('accidentes', 0.8, { cnae_version: '2025', cnae: '56', contingencia: 'incapacidad_temporal' }), regla('accidentes', 0.7, { cnae_version: '2025', cnae: '56', contingencia: 'invalidez_y_muerte' }),
  regla('contrato_corto', 33.62, E, 'eur'), regla('salario_minimo_anio', 17094, {}, 'eur_anio'),
]
const c = (codigo: string, x: Partial<FilaConcepto> = {}): ConceptoConHuella => ({
  codigo, propio: false, padre: null, padre_base: null, desde: '2023-01-01', nombre: codigo.replaceAll('_', ' '), clase: 'salarial', cotiza_cc: 'si', cotiza_at: 'si', tributa: 'si',
  exento_clave: null, exento_ambito: null, exento_por: null, hora_extra: null, liquidacion: 'mes', en_extra: false, en_vacaciones: true, en_it: true, proporcional: 'dias', formula: null,
  cra: '0001', cuenta: '640', orden: 10, norma: null, nota: null, por_revisar: false, ...x, huella: `h-${codigo}`,
})
const CONCEPTOS = [c('salario_base', { en_extra: true }), c('plus_convenio', { orden: 30 }), c('plus_mitad', { orden: 40, formula: '50 % * [plus_convenio]' }), c('trienios', { orden: 50, formula: '5 % * [salario_base] * entero(antiguedad / 3)' }), c('prorrata_pagas', { orden: 110 })]
const CUENTA = '28000000101'
const condicion = (x: Partial<CondicionDelMes> = {}): CondicionDelMes => ({
  vigente_desde: '2024-01-10', vigente_hasta: null, grupo_cotizacion: '5', jornada: 'completa', coef_parcial: null, horas_semana: null, pagas_anuales: 14, pagas_prorrateadas: true, cuenta_cotizacion: CUENTA,
  convenio_codigo: null, categoria: null, bonificaciones: null, ocupacion_at: null, tipo_contratacion: null, colectivo: null, pluriempleo: null, cotizacion_especial: null, hijo_autonomo: null, guarda_legal: null, ...x,
})
const ENTRADA: EntradaPersona = {
  ficha: { nombre: 'Persona Inventada', nacimiento: '1990-05-05', discapacidad: null, autonomo: null, no_residente: null, baja: null, baja_sin_fecha: false, en_otra_empresa: false },
  contrato: { numero: '1', clave: '100', fecha_alta: '2024-01-10', fecha_fin_prevista: null, fecha_baja: null, antiguedad_reconocida: null, antiguedad_solo_trabajado: null },
  condiciones: [condicion()],
  salario: { filas: [{ concepto_codigo: 'salario_base', importe: '1500', periodicidad: 'paga', origen: 'pactado', vigente_desde: '2024-01-10', vigente_hasta: null, lote_id: null }], sueltas: 0 },
  ausencias: [], actividad: [{ version: '2025', codigo: '5610' }], retencion: { cegid: '12.5', pedida: null, minimo: null, maximo: null, confirmada: '12.5' }, convenio: { horas_dia: '8' }, festivos: { dias: [], faltan: [] },
}
const persona = (entrada: Partial<EntradaPersona> = {}, x: Partial<PersonaDelMes> = {}): PersonaDelMes =>
  ({ employee_id: 'p1', contrato_id: 'k1', fecha_conceptos: '2026-03-31', entrada: { ...ENTRADA, ...entrada }, huellas: { ficha: 'a' }, ...x })
const correr = (personas: PersonaDelMes[], x: Partial<EntradaMes> = {}): Recibo[] =>
  calcularMes({ estado: null, personas, cubre: personas.map((p) => p.employee_id), conceptos: CONCEPTOS, otros_conceptos: {}, reglas: REGLAS, huellas: { reglas: 'R', conceptos: 'C' }, ...x }, 2026, 3)
const uno = (entrada: Partial<EntradaPersona> = {}): Recibo => correr([persona(entrada)])[0]
const contrato = (x: Partial<NonNullable<EntradaPersona['contrato']>>) => ({ contrato: { ...ENTRADA.contrato!, ...x } })
const ficha = (x: Partial<EntradaPersona['ficha']>) => ({ ficha: { ...ENTRADA.ficha, ...x } })
const con = (x: Partial<CondicionDelMes>) => ({ condiciones: [condicion(x)] })
const PROVISIONAL = 'La retención es del 12,5 %, la confirmada: Sumied aún no la calcula.'
const desempleo = (r: Recibo): (number | null)[] => r.cuotas.filter((q) => q.contingencia === 'desempleo').map((q) => q.tipo)

describe('un mes normal', () => {
  const r = uno()
  it('suma, y cada cosa sale de otra que está en el recibo', () => {
    // 1.500 + 250 de pagas. Trabajador: 82,25 + 2,63 + 27,13 + 1,75. Empresa: 413 + 13,13 + 96,25 + 3,50 + 10,50 + 14 + 12,25. Retención: 1.750 × 12,5 %.
    expect(r.motivos).toEqual([])
    expect(r.totales).toEqual({ dias: 30, devengado: 175000, base_comunes: 175000, base_accidentes: 175000, base_irpf: 175000, ss_trabajador: 11376, irpf: 21875, especie: 0, descuentos: 0, liquido: 141749, ss_empresa: 56263, pago_delegado: 0, coste: 231263 })
    expect(r.lineas.map((l) => [l.codigo, l.centimos, l.cuenta])).toEqual([['salario_base', 150000, '1.500,00'], ['prorrata_pagas', 25000, expect.any(String)]])
    expect(r.cuotas.filter((q) => q.paga === 'trabajador').reduce((s, q) => s + q.centimos, 0)).toBe(11376)
    expect(r.cuotas.filter((q) => q.paga === 'empresa').reduce((s, q) => s + q.centimos, 0)).toBe(56263)
    expect(r.detalle?.retencion.reduce((s, x) => s + x.centimos, 0)).toBe(21875)
  })
  it('mientras no se calcule la retención, es provisional', () => expect(r.avisos).toEqual([PROVISIONAL]))
  it('guarda lo que ha usado, y nada más', () => {
    expect(r.conceptos).toEqual({ salario_base: 'h-salario_base', prorrata_pagas: 'h-prorrata_pagas' })
    expect(r.huellas).toEqual({ ficha: 'a' })
    expect(r.reglas.some((x) => x.clave === 'comunes')).toBe(true)
    expect(r.reglas.some((x) => x.clave === 'contrato_corto' || x.clave === 'desempleo' && x.ambito.contrato === 'temporal')).toBe(false)
  })
  it('y los conceptos que nombran sus fórmulas', () => {
    const mes = { periodicidad: 'mes', origen: 'pactado', vigente_desde: '2024-01-10', vigente_hasta: null, lote_id: null }
    const filas = [...ENTRADA.salario.filas, { ...mes, concepto_codigo: 'plus_convenio', importe: '100' }, { ...mes, concepto_codigo: 'plus_mitad', importe: '0' }] as EntradaPersona['salario']['filas']
    const x = uno({ salario: { filas, sueltas: 0 } })
    expect(x.motivos).toEqual([])
    expect(Object.keys(x.conceptos).sort()).toEqual(['plus_convenio', 'plus_mitad', 'prorrata_pagas', 'salario_base'])
  })
})

describe('lo que no se calcula dice por qué y no lleva ninguna cifra', () => {
  const casos: [string, Partial<EntradaPersona>, string][] = [
    ['sin contrato', { contrato: null }, 'no tiene contrato'],
    ['sin fecha de alta', contrato({ fecha_alta: null }), 'fecha de alta'],
    ['sin condiciones', { condiciones: [] }, 'condiciones'],
    ['autónomo', ficha({ autonomo: true }), 'autónomo'],
    ['no residente', ficha({ no_residente: true }), 'No es residente'],
    ['en otra empresa del despacho', ficha({ en_otra_empresa: true }), 'otra empresa del despacho'],
    ['se fue y el contrato sigue abierto', ficha({ baja: '2026-03-10' }), 'se fue el 10/03/2026 y su contrato sigue abierto'],
    ['se fue antes de que acabe el contrato', { ...ficha({ baja: '2026-03-10' }), ...contrato({ fecha_baja: '2026-03-20' }) }, 'su contrato acaba el 20/03/2026'],
    ['de baja sin fecha', ficha({ baja_sin_fecha: true }), 'de baja, sin fecha'],
    ['prácticas', contrato({ clave: '420' }), 'de prácticas'],
    ['discapacidad con palabras', { ...ficha({ discapacidad: 'Igual o superior al 33 %' }), ...contrato({ clave: '402' }) }, 'no es un porcentaje'],
    ['otra ausencia, aunque diga pagada', { ausencias: [{ tipo: 'otro', desde: '2026-03-02', hasta: '2026-03-02', estado: 'aprobada', pagada: true }] }, 'regulación de empleo'],
    ['pluriempleo', con({ pluriempleo: true }), 'pluriempleo'],
    ['cotización especial', con({ cotizacion_especial: true }), 'cotización especial'],
    ['hijo del autónomo', con({ hijo_autonomo: true }), 'hijo del autónomo'],
    ['consejero', con({ colectivo: '951' }), 'colectivo'],
    ['bonificación', con({ bonificaciones: [{ tipo: 'x' }] }), 'bonificación'],
    ['65 años', ficha({ nacimiento: '1961-03-31' }), '65 años'],
    ['sin cuenta', con({ cuenta_cotizacion: null }), 'cuenta de cotización'],
    ['agrario', con({ cuenta_cotizacion: `0163${CUENTA}` }), 'régimen 0163'],
    ['hogar', con({ cuenta_cotizacion: `0138${CUENTA}` }), 'régimen 0138'],
    ['sin clave', contrato({ clave: null }), 'clave del contrato'],
    ['clave rara', contrato({ clave: '999' }), '«999»'],
    ['jubilación parcial', contrato({ clave: '540' }), 'jubilación parcial'],
    ['artistas', contrato({ clave: '407' }), 'artistas'],
    ['sin retención', { retencion: { ...ENTRADA.retencion, cegid: null, confirmada: null } }, 'Falta el porcentaje de retención'],
    ['retención sin confirmar', { retencion: { ...ENTRADA.retencion, confirmada: null } }, 'Falta que alguien confirme su retención'],
    ['baja médica', { ausencias: [{ tipo: 'baja_medica', desde: '2026-03-31', hasta: '2026-04-20', estado: 'solicitada', pagada: true }] }, 'baja médica'],
    ['permiso sin sueldo', { ausencias: [{ tipo: 'asuntos_propios', desde: '2026-03-02', hasta: '2026-03-02', estado: 'aprobada', pagada: false }] }, 'sin sueldo'],
    ['permiso sin decir', { ausencias: [{ tipo: 'permiso_mudanza', desde: '2026-03-02', hasta: '2026-03-02', estado: 'aprobada', pagada: null }] }, 'sin decir si se paga'],
    ['sin actividad', { actividad: [] }, 'actividad'],
    ['sueldo copiado de Cegid', { salario: { filas: ENTRADA.salario.filas.map((f) => ({ ...f, lote_id: 'l' })), sueltas: 0 } }, 'Cegid'],
  ]
  it.each(casos)('%s', (_, entrada, dice) => {
    const r = uno(entrada)
    expect(r.motivos.join(' ')).toContain(dice)
    expect(r).toMatchObject({ calculado: false, avisos: [], totales: null, lineas: [], cuotas: [], detalle: null, reglas: [], conceptos: {}, huellas: { ficha: 'a', reglas: 'R', conceptos: 'C' } })
  })
  it('los dice todos a la vez', () => expect(uno({ ...con({ pluriempleo: true, cuenta_cotizacion: null }), retencion: { ...ENTRADA.retencion, cegid: null, confirmada: null } }).motivos).toHaveLength(3))
  it('lo que cambia dentro del mes', () => {
    const dos = (x: Partial<CondicionDelMes>) => uno({ condiciones: [condicion(), condicion({ vigente_desde: '2026-03-15', ...x })] }).motivos.join(' ')
    expect(dos({ cuenta_cotizacion: '28000000202' })).toContain('Cambia de cuenta')
    expect(dos({ ocupacion_at: 'a' })).toContain('Cambia de ocupación')
  })
  it('lo de antes de este mes no cuenta', () => {
    expect(uno({ condiciones: [condicion({ pluriempleo: true, cuenta_cotizacion: '28000000202' }), condicion({ vigente_desde: '2026-03-01' })] }).motivos).toEqual([])
    expect(uno({ ausencias: [{ tipo: 'baja_medica', desde: '2026-02-01', hasta: '2026-02-28', estado: 'aprobada', pagada: true }] }).motivos).toEqual([])
  })
  it('irse el último día, o el mismo que acaba el contrato, no para nada', () => {
    expect(uno(ficha({ baja: '2026-03-31' })).calculado).toBe(true)
    expect(uno({ ...ficha({ baja: '2026-03-20' }), ...contrato({ fecha_baja: '2026-03-20' }) }).calculado).toBe(true)
    expect(uno({ ...ficha({ baja_sin_fecha: true }), ...contrato({ fecha_baja: '2026-03-20' }) }).calculado).toBe(true)
  })
  it('a los 64 sí se calcula', () => expect(uno(ficha({ nacimiento: '1961-04-01' })).calculado).toBe(true))
  it('uno que no se calcula no estropea a los demás', () => {
    expect(correr([persona(), persona({ contrato: null }, { employee_id: 'p2', contrato_id: null })]).map((r) => r.calculado)).toEqual([true, false])
  })
})

describe('el desempleo sale del contrato', () => {
  const tipo = (clave: string, x: Partial<EntradaPersona> = {}) => desempleo(uno({ ...contrato({ clave }), ...x }))
  it('indefinido y temporal', () => {
    expect(tipo('100')).toEqual([155, 550])
    expect(tipo('402')).toEqual([160, 670])
  })
  it('sustitución, relevo y discapacidad cotizan como un indefinido', () => {
    expect(tipo('410')).toEqual([155, 550])
    expect(tipo('430')).toEqual([155, 550])
    expect(tipo('450')).toEqual([160, 670])
    expect(tipo('402', con({ tipo_contratacion: 'interinidad' }))).toEqual([155, 550])
    expect(tipo('402', con({ tipo_contratacion: 'relevo' }))).toEqual([155, 550])
    expect(tipo('402', ficha({ discapacidad: '33 %' }))).toEqual([155, 550])
    expect(tipo('402', ficha({ discapacidad: '32,9' }))).toEqual([160, 670])
  })
  it('un contrato que cambió a mitad del mes no se calcula, y dice desde cuándo', () => {
    const r = uno({ ...ENTRADA, contrato: { ...ENTRADA.contrato!, clave: '189', clave_desde: '2026-04-15' } })
    expect(r.calculado).toBe(false)
    expect(r.motivos).toEqual(['Su contrato cambió el 15/04/2026: este mes cotiza en dos tramos y aún no se calcula.'])
  })
  it('circunstancias de la producción es un temporal normal', () => expect(tipo('402', con({ colectivo: '967' }))).toEqual([160, 670]))
})

describe('la cuota de los contratos de menos de 30 días', () => {
  const corto = (x: Partial<NonNullable<EntradaPersona['contrato']>>, mas: Partial<EntradaPersona> = {}) => uno({ ...contrato({ clave: '402', ...x }), ...mas }).cuotas.some((q) => q.centimos === 3362)
  it('29 días sí, 30 no', () => {
    expect(corto({ fecha_alta: '2026-03-03', fecha_baja: '2026-03-31' })).toBe(true)
    expect(corto({ fecha_alta: '2026-03-02', fecha_baja: '2026-03-31' })).toBe(false)
  })
  it('se paga el mes en que acaba', () => expect(corto({ fecha_alta: '2026-03-20', fecha_baja: '2026-04-05' })).toBe(false))
  it('ni la sustitución ni un indefinido', () => {
    expect(corto({ clave: '410', fecha_alta: '2026-03-03', fecha_baja: '2026-03-20' })).toBe(false)
    expect(corto({ clave: '100', fecha_alta: '2026-03-03', fecha_baja: '2026-03-20' })).toBe(false)
  })
})

describe('lo que se calcula y se avisa', () => {
  const avisa = (entrada: Partial<EntradaPersona>, dice: string) => { const r = uno(entrada); expect(r.motivos).toEqual([]); expect(r.avisos.join(' ')).toContain(dice) }
  it('el contrato y la jornada no casan', () => {
    avisa(contrato({ clave: '200' }), 'a tiempo parcial y su jornada es completa')
    avisa(con({ jornada: 'parcial', coef_parcial: '0.5' }), 'a tiempo completo y su jornada es parcial')
    expect(uno(con({ jornada: 'parcial', coef_parcial: '0.5', guarda_legal: true })).avisos).toEqual([PROVISIONAL])
  })
  it('ayuda sin apuntar, fijo discontinuo y sin fecha de nacimiento', () => {
    avisa(contrato({ clave: '150' }), 'bonificación')
    avisa(contrato({ clave: '300' }), 'fijo discontinuo')
    avisa(ficha({ nacimiento: null }), 'fecha de nacimiento')
    avisa(con({ tipo_contratacion: 'otra' }), '«otra»')
    expect(uno({ ...ficha({ discapacidad: 'No' }), ...contrato({ clave: '402' }) }).avisos).toEqual([PROVISIONAL])
  })
  it('un permiso pedido y sin contestar; el pagado es un día normal', () => {
    avisa({ ausencias: [{ tipo: 'permiso_mudanza', desde: '2026-03-02', hasta: '2026-03-02', estado: 'solicitada', pagada: null }] }, '«permiso por mudanza» desde el 02/03/2026')
    expect(uno({ ausencias: [{ tipo: 'permiso_mudanza', desde: '2026-03-02', hasta: '2026-03-02', estado: 'aprobada', pagada: true }] }).avisos).toEqual([PROVISIONAL])
  })
  it('conceptos sueltos', () => avisa({ salario: { ...ENTRADA.salario, sueltas: 1 } }, 'ningún contrato'))
  it('festivos que faltan, solo si van por horas', () => {
    const festivos = { dias: [], faltan: ['los de su municipio'] }
    avisa({ ...contrato({ clave: '200' }), ...con({ jornada: 'parcial', coef_parcial: '0.5' }), festivos }, 'faltan los festivos: los de su municipio')
    expect(uno({ festivos }).avisos).toEqual([PROVISIONAL])
  })
  it('la retención es la confirmada, no la de Cegid ni la pedida', () => {
    const r = uno({ retencion: { ...ENTRADA.retencion, cegid: '9', pedida: '15', confirmada: '15' } })
    expect(r.totales?.irpf).toBe(26250)
    expect(r.avisos[0]).toContain('15 %, la confirmada')
    expect(uno({ retencion: { ...ENTRADA.retencion, cegid: '15', confirmada: '0' } }).totales?.irpf).toBe(0)
  })
  it('confirmar menos de lo que ha pedido se avisa', () => avisa({ retencion: { ...ENTRADA.retencion, pedida: '15', confirmada: '9' } }, 'Ha pedido que le retengan el 15 %'))
  it('la retención se sale de lo que pide el contrato', () => {
    avisa({ retencion: { ...ENTRADA.retencion, minimo: '15' } }, 'al menos el 15 %')
    avisa({ retencion: { ...ENTRADA.retencion, maximo: '2.5' } }, 'como mucho el 2,5 %')
    expect(uno({ retencion: { ...ENTRADA.retencion, minimo: '2', maximo: '15' } }).avisos).toEqual([PROVISIONAL])
  })
  it('la antigüedad de solo lo trabajado, si la cobra', () => {
    const filas = [...ENTRADA.salario.filas, { ...ENTRADA.salario.filas[0], concepto_codigo: 'trienios', importe: '0', periodicidad: 'mes' as const }]
    avisa({ ...contrato({ antiguedad_solo_trabajado: true }), salario: { filas, sueltas: 0 } }, 'solo los días trabajados')
    expect(uno(contrato({ antiguedad_solo_trabajado: true })).avisos).toEqual([PROVISIONAL])
  })
})

it('dos contratos en el mes son dos recibos', () => {
  const primero = persona(contrato({ fecha_baja: '2026-03-15' }), { contrato_id: 'k1', fecha_conceptos: '2026-03-15' })
  const salario = { filas: ENTRADA.salario.filas.map((f) => ({ ...f, vigente_desde: '2026-03-16' })), sueltas: 0 }
  const segundo = persona({ ...contrato({ numero: '2', fecha_alta: '2026-03-16' }), condiciones: [condicion({ vigente_desde: '2026-03-16' })], salario }, { contrato_id: 'k2' })
  const r = correr([primero, segundo])
  expect(r.map((x) => [x.contrato_id, x.calculado, x.totales?.dias])).toEqual([['k1', true, 15], ['k2', true, 16]])
  // Los conceptos del primero son los de su último día.
  const otros = CONCEPTOS.map((x) => ({ ...x, huella: `antes-${x.codigo}` }))
  expect(correr([primero, segundo], { otros_conceptos: { '2026-03-15': otros } }).map((x) => x.conceptos.salario_base)).toEqual(['antes-salario_base', 'h-salario_base'])
})

describe('lo que pide la función', () => {
  const EMPRESA = '2c2c0000-0000-4000-8000-0000000000c1', AHORA = new Date('2026-12-27T10:00:00Z')
  const leer = (x: Record<string, unknown>, ahora = AHORA) => leerPeticion({ empresa: EMPRESA, anio: 2026, mes: 12, ...x }, ahora)
  it('desde diciembre de 2023 hasta el mes que viene', () => {
    expect(leer({})).toEqual({ empresa: EMPRESA, anio: 2026, mes: 12, personas: null })
    expect(leer({ anio: 2027, mes: 1 })).toMatchObject({ anio: 2027 })
    expect(leer({ anio: 2027, mes: 2 })).toEqual({ error: 'Ese mes aún no ha llegado.' })
    expect(leer({ anio: 2023, mes: 12 })).toMatchObject({ mes: 12 })
    expect(leer({ anio: 2023, mes: 11 })).toHaveProperty('error')
    // En Madrid ya es enero.
    expect(leer({ anio: 2027, mes: 2 }, new Date('2026-12-31T23:30:00Z'))).toMatchObject({ mes: 2 })
  })
  it('lo que no vale', () => {
    for (const x of [{ empresa: 'x' }, { mes: 0 }, { mes: 13 }, { mes: '3' }, { anio: 2026.5 }, { personas: [] }, { personas: ['x'] }, { personas: 'x' }]) expect(leer(x)).toHaveProperty('error')
    expect(leerPeticion(null, AHORA)).toHaveProperty('error')
    expect(leer({ personas: [EMPRESA, EMPRESA] })).toMatchObject({ personas: [EMPRESA] })
  })
  it('se guarda en tandas de cien, cada persona entera y también quien ya no tiene recibo', () => {
    const personas = Array.from({ length: 101 }, (_, i) => persona({}, { employee_id: `p${i}`, contrato_id: `k${i}` }))
    const recibos = correr([...personas, persona({}, { employee_id: 'p0', contrato_id: 'otro' })])
    const t = tandas([...personas.map((p) => p.employee_id), 'ya_no'], recibos)
    expect(t.map((x) => [x.personas.length, x.recibos.length])).toEqual([[100, 101], [2, 1]])
    expect(t[0].recibos.filter((r) => r.employee_id === 'p0')).toHaveLength(2)
  })
})

describe('el convenio y el salario mínimo', () => {
  const tabla = { codigo: '900', categoria: '1', desde: '2026-01-01', hasta: null, grupo: 5, importes: [{ concepto: 'salario_base', nombre: null, importe: 1600, unidad: 'mes', meses: 12 }], pagas: [], antiguedad: null } as const
  const convenio = { horas_dia: '8', tablas: [{ ...tabla, importes: [...tabla.importes], pagas: [] }] }
  const pactar = (importe: string) => ({ salario: { filas: [{ ...ENTRADA.salario.filas[0], importe }], sueltas: 0 } })
  it('sin salario pactado, el de la tabla', () => {
    // Dos pagas de 1.600 entre doce, cada una al céntimo: 133,33 × 2.
    const r = uno({ salario: { filas: [], sueltas: 0 }, convenio, ...con({ convenio_codigo: '900', categoria: '1' }) })
    expect(r.motivos).toEqual([])
    expect(r.lineas.map((l) => [l.codigo, l.centimos])).toEqual([['salario_base', 160000], ['prorrata_pagas', 26666]])
  })
  it('avisa si cobra menos que el salario mínimo, por el año y por su jornada', () => {
    // 1.200 × 14 = 16.800.
    expect(uno(pactar('1200')).avisos).toEqual([PROVISIONAL, 'Cobra 16.800,00 € al año y el salario mínimo es de 17.094,00 €.'])
    expect(uno(pactar('1221')).avisos).toEqual([PROVISIONAL])
    // A media jornada, la mitad: 8.547. 600 × 14 = 8.400.
    const media = con({ jornada: 'parcial', coef_parcial: '0.5', horas_semana: '20' }), clave = contrato({ clave: '200' })
    expect(uno({ ...pactar('600'), ...media, ...clave }).avisos).toContain('Cobra 8.400,00 € al año y el salario mínimo, por su jornada, es de 8.547,00 €.')
    expect(uno({ ...pactar('611'), ...media, ...clave }).avisos.join()).not.toContain('mínimo')
  })
  it('si no se sabe el del año, lo dice', () => expect(correr([persona()], { reglas: REGLAS.filter((x) => x.clave !== 'salario_minimo_anio') })[0].avisos.join()).toContain('No está el salario mínimo'))
})

it('la versión del cálculo es la misma en la base', () => {
  const dir = 'supabase/migrations/'
  const versiones = readdirSync(dir).filter((f) => f >= '20261227T1700' && f.endsWith('.sql')).sort().flatMap((f) => [...readFileSync(dir + f, 'utf8').matchAll(/function public\._nom_motor\(\)[^$]*\$\$ select '([^']+)'/g)].map((m) => m[1]))
  expect(versiones.at(-1)).toBe(VERSION_MOTOR)
})
