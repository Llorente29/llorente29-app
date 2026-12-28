// NOM3b · La retención de cada mes, calculada: lo que se prevé cobrar, el modelo 145, cuál se aplica y qué se dice. Todo inventado; las cuentas, hechas a mano.
// El algoritmo se prueba en irpf.test.ts. Aquí, que le llegue lo que toca y que nada se suponga.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { FilaConcepto } from '../../../supabase/functions/_shared/nomina/conceptos.ts'
import { calcularMes, type CondicionDelMes, type ConceptoConHuella, type EntradaPersona, type PersonaDelMes, type Recibo } from '../../../supabase/functions/_shared/nomina/mes.ts'
import type { AnioPersona, Modelo145 } from '../../../supabase/functions/_shared/nomina/retencion.ts'
import type { Ambito, FilaRegla } from '../../../supabase/functions/_shared/nomina/reglas.ts'

// Los de la retención, de la propia migración de NOM3a. Los de cotización, los justos.
const SQL = readFileSync('supabase/migrations/20261228T1000_i69ew8_nom3a_retencion.sql', 'utf8')
const IRPF = [...SQL.matchAll(/^ {2}\('(irpf_\w+)',\s*'(\{.*?\})'(?:::jsonb)?,\s*'(\w+)',\s*'([^']*)',\s*([\d.]+|null),\s*([\d.]+|null)\)/gm)]
  .flatMap(([, clave, ambito, unidad, , v26, v27]) => [[2026, v26], [2027, v27]].filter(([, v]) => v !== 'null')
    .map(([anio, valor]): FilaRegla => ({ clave, ambito: JSON.parse(ambito), unidad, valor: String(valor), desde: `${anio}-01-01`, hasta: `${anio}-12-31`, norma: 'Prueba', articulo: null, enlace: null, estado: 'publicado' })))
const PALMA = [...SQL.matchAll(/\((\d+), date '([\d-]+)', date '([\d-]+)', '(publicado|sin_contrastar)'\)/g)]
  .map(([, valor, desde, hasta, estado]): FilaRegla => ({ clave: 'irpf_territorio', ambito: { donde: 'la_palma' }, unidad: 'pct', valor, desde, hasta, norma: 'Prueba', articulo: null, enlace: null, estado: estado as FilaRegla['estado'] }))
const regla = (clave: string, valor: number, ambito: Ambito = {}, unidad = 'pct'): FilaRegla =>
  ({ clave, ambito, valor, unidad, desde: '2026-01-01', hasta: '2027-12-31', norma: 'Prueba', articulo: null, enlace: null, estado: 'publicado' })
const T = { paga: 'trabajador' }, E = { paga: 'empresa' }
const REGLAS: FilaRegla[] = [
  ...IRPF, ...PALMA, regla('tope_max_mes', 5101.2, {}, 'eur_mes'), regla('tope_min_mes', 1424.4, {}, 'eur_mes'), regla('tope_min_hora', 8.58, {}, 'eur_hora'),
  regla('base_min_mes', 1424.4, { grupo: 5 }, 'eur_mes'), regla('base_min_hora', 8.58, { grupo: 5 }, 'eur_hora'),
  regla('comunes', 4.7, T), regla('comunes', 23.6, E), regla('equidad', 0.15, T), regla('equidad', 0.75, E),
  regla('desempleo', 1.55, { ...T, contrato: 'indefinido' }), regla('desempleo', 5.5, { ...E, contrato: 'indefinido' }), regla('desempleo', 1.6, { ...T, contrato: 'temporal' }), regla('desempleo', 6.7, { ...E, contrato: 'temporal' }),
  regla('garantia_salarial', 0.2, E), regla('formacion', 0.1, T), regla('formacion', 0.6, E),
  regla('accidentes', 0.8, { cnae_version: '2025', cnae: '56', contingencia: 'incapacidad_temporal' }), regla('accidentes', 0.7, { cnae_version: '2025', cnae: '56', contingencia: 'invalidez_y_muerte' }),
  regla('contrato_corto', 33.62, E, 'eur'), regla('salario_minimo_anio', 100, {}, 'eur_anio'),
  ...[1, 2, 3].flatMap((tramo) => [regla('solidaridad', 0.19, { ...T, tramo }), regla('solidaridad', 0.96, { ...E, tramo })]), ...[1, 2].map((tramo) => regla('solidaridad_hasta', tramo * 100, { tramo }, 'eur_mes')),
]
const c = (codigo: string, x: Partial<FilaConcepto> = {}): ConceptoConHuella => ({
  codigo, propio: false, padre: null, padre_base: null, desde: '2023-01-01', nombre: codigo, clase: 'salarial', cotiza_cc: 'si', cotiza_at: 'si', tributa: 'si',
  exento_clave: null, exento_ambito: null, exento_por: null, hora_extra: null, liquidacion: 'mes', en_extra: false, en_vacaciones: true, en_it: true, proporcional: 'dias', formula: null,
  cra: '0001', cuenta: '640', orden: 10, norma: null, nota: null, por_revisar: false, ...x, huella: `h-${codigo}`,
})
const condicion = (x: Partial<CondicionDelMes> = {}): CondicionDelMes => ({
  vigente_desde: '2024-01-10', vigente_hasta: null, grupo_cotizacion: '5', jornada: 'completa', coef_parcial: null, horas_semana: null, pagas_anuales: 14, pagas_prorrateadas: true, cuenta_cotizacion: '28000000101',
  convenio_codigo: null, categoria: null, bonificaciones: null, ocupacion_at: null, tipo_contratacion: null, colectivo: null, pluriempleo: null, cotizacion_especial: null, hijo_autonomo: null, guarda_legal: null, ...x,
})
const sueldo = (importe: string, desde = '2024-01-10', hasta: string | null = null) => ({ concepto_codigo: 'salario_base', importe, periodicidad: 'paga' as const, origen: 'pactado' as const, vigente_desde: desde, vigente_hasta: hasta, lote_id: null })
const M145: Modelo145 = {
  situacion: 3, discapacidad: null, hijos: [], ascendientes: [], pension: null, alimentos: null, vivienda: null, mudanza_desde: null, donde: null, irregulares: null, otros_gastos: null, prevision: null,
}
const NADIE: AnioPersona = { meses: [], faltan: [], dias_antes: 0, anterior: null }
type Meses = AnioPersona['meses']
/** Los primeros `n` meses del año, con lo mismo cada uno. */
const van = (n: number, base = '1750.00', ss = '113.76', retenido = '183.58', de: 'cegid' | 'sumied' = 'cegid'): Meses => Array.from({ length: n }, (_, i) => ({ mes: i + 1, de, base, ss, retenido }))
const DIAS = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]
interface Cambios { m145?: Partial<Modelo145> | null; anio?: Partial<AnioPersona> | null; retencion?: Partial<EntradaPersona['retencion']>; contrato?: Partial<NonNullable<EntradaPersona['contrato']>>; condiciones?: CondicionDelMes[]; salario?: ReturnType<typeof sueldo>[]; ficha?: Partial<EntradaPersona['ficha']>; ausencias?: EntradaPersona['ausencias'] }
const persona = (x: Cambios, mes: number): PersonaDelMes => ({
  employee_id: 'p1', contrato_id: 'k1', fecha_conceptos: '2026-01-31', huellas: {},
  entrada: {
    ficha: { nombre: 'Persona Inventada', nacimiento: '1990-05-05', discapacidad: null, autonomo: null, no_residente: null, baja: null, baja_sin_fecha: false, en_otra_empresa: false, ...x.ficha },
    contrato: { numero: '1', clave: '100', fecha_alta: '2024-01-10', fecha_fin_prevista: null, fecha_baja: null, antiguedad_reconocida: null, antiguedad_solo_trabajado: null, ...x.contrato },
    condiciones: x.condiciones ?? [condicion()], salario: { filas: x.salario ?? [sueldo('1500')], sueltas: 0 }, ausencias: x.ausencias ?? [], actividad: [{ version: '2025', codigo: '5610' }],
    retencion: {
      cegid: '9', pedida: null, minimo: null, maximo: null, confirmada: null, modelo_145: x.m145 === null ? null : { ...M145, ...x.m145 },
      anio: x.anio === null ? null : { ...NADIE, ...(mes > 1 ? { meses: van(mes - 1), dias_antes: DIAS[mes - 1] } : {}), ...x.anio }, ...x.retencion,
    },
    convenio: { horas_dia: '8' }, festivos: { dias: [], faltan: [] },
  },
})
const correr = (x: Cambios = {}, mes = 1, anio = 2026, reglas = REGLAS): Recibo =>
  calcularMes({ estado: null, personas: [persona(x, mes)], cubre: ['p1'], conceptos: [c('salario_base', { en_extra: true }), c('prorrata_pagas', { orden: 20 })], otros_conceptos: {}, reglas, huellas: { reglas: 'R', conceptos: 'C' } }, anio, mes)[0]
const calculo = (r: Recibo) => { const x = r.detalle?.irpf.calculado; if (!x) throw new Error([...r.motivos, ...r.avisos].join(' ') || 'sin calcular'); return x }
const partes = (r: Recibo) => calculo(r).prevision.partes

describe('un año normal', () => {
  const r = correr()
  // 1.500 × 14 / 12 = 1.750,00 al mes: 21.000,00 al año; su Seguridad Social, 113,76 × 12 = 1.365,12. Rendimiento neto, 19.634,88.
  // Reducción por trabajo: 2.364,34 − 1,14 × (19.634,88 − 17.673,52) = 128,39. Base: 19.634,88 − 2.000 − 128,39 = 17.506,49.
  // Cuota: 2.365,50 + 5.056,49 × 24 % − 5.550 × 19 % = 2.524,56; el techo, 43 % × (21.000 − 15.876) = 2.203,32. 2.203,32 / 21.000 = 10,49 %.
  it('en enero prevé doce meses iguales', () => {
    expect(r.motivos).toEqual([])
    expect(calculo(r)).toMatchObject({ tipo: 1049, base: 1750649, minimo: 555000, cuota: 220332, prevision: { total: 2100000, cotizaciones: 136512, partes: { cobrado: 0, este_mes: 175000, lo_que_queda: 1925000, pagas: 0 } } })
    // 1.750 × 10,49 % = 183,575.
    expect(r.totales?.irpf).toBe(18358)
    expect(r.detalle?.irpf).toMatchObject({ aplicado: 1049, de: 'calculada' })
    expect(r.detalle?.retencion[0].cuenta).toBe('1.750,00 × 10,49 %')
  })
  it('y no queda nada a medias', () => expect(r.avisos).toEqual([]))
  it('en junio y en diciembre sale lo mismo: lo cobrado más lo que queda es el mismo año', () => {
    for (const mes of [2, 6, 12]) {
      const x = correr({}, mes)
      expect(x.avisos, String(mes)).toEqual([])
      expect(partes(x), String(mes)).toEqual({ cobrado: 175000 * (mes - 1), este_mes: 175000, lo_que_queda: 175000 * (12 - mes), pagas: 0 })
      expect(x.detalle?.irpf.aplicado, String(mes)).toBe(1049)
    }
  })
  it('la de Cegid no cuenta', () => expect(correr({ retencion: { cegid: '30' } }).detalle?.irpf.aplicado).toBe(1049))
  it('guarda los valores de la ley que ha usado', () => {
    expect(r.reglas.some((x) => x.clave === 'irpf_escala_tipo')).toBe(true)
    expect(r.reglas.some((x) => x.clave === 'comunes')).toBe(true)
  })
  it('lo que se prevé suma lo que se enseña', () => {
    const p = calculo(correr({}, 6)).prevision
    expect(Object.values(p.partes!).reduce((a, b) => a + b, 0)).toBe(p.total)
  })
})

describe('lo que queda de año, según su contrato', () => {
  it('si acaba a mitad de un mes, hasta ese día', () => {
    // Enero, dos meses enteros y 15 días de abril.
    expect(partes(correr({ contrato: { fecha_fin_prevista: '2026-04-15' } }))).toMatchObject({ este_mes: 175000, lo_que_queda: 350000 + 87500 })
    expect(partes(correr({ contrato: { fecha_fin_prevista: '2027-06-30' } }))?.lo_que_queda).toBe(1925000)
  })
  it('si entra a mitad de mes, los que quedan son enteros', () => {
    // Del 16 al 31 de enero son 16 días: 1.750 × 16 / 30 = 933,33.
    const r = correr({ contrato: { fecha_alta: '2026-01-16' }, condiciones: [condicion({ vigente_desde: '2026-01-16' })], salario: [sueldo('1500', '2026-01-16')] })
    expect(partes(r)?.este_mes).toBeGreaterThanOrEqual(93332)
    expect(partes(r)?.este_mes).toBeLessThanOrEqual(93334)
    expect(partes(r)?.lo_que_queda).toBe(1925000)
    expect(r.avisos).toEqual([])
  })
  it('si le suben el sueldo a mitad de mes, lo que queda va con el nuevo', () => {
    const r = correr({ salario: [sueldo('1500', '2024-01-10', '2026-01-15'), sueldo('1800', '2026-01-16')] })
    expect(partes(r)?.lo_que_queda).toBe(210000 * 11)
  })
  it('las pagas aparte se suman, y se avisa', () => {
    const x = correr({ condiciones: [condicion({ pagas_prorrateadas: false })] })
    expect(partes(x)).toEqual({ cobrado: 0, este_mes: 150000, lo_que_queda: 1650000, pagas: 300000 })
    expect(x.avisos.join()).toContain('Cobra las pagas aparte')
    // En julio ya se le ha pagado una: 7 × 1.500 de seis meses. Falta la otra.
    const meses = van(6, '1500.00').map((m) => (m.mes === 6 ? { ...m, base: '3000.00' } : m))
    expect(partes(correr({ condiciones: [condicion({ pagas_prorrateadas: false })], anio: { meses } }, 7))?.pagas).toBe(150000)
  })
  it('en el tope, la Seguridad Social de cada mes es la del tope', () => {
    const r = correr({ salario: [sueldo('6000')] })
    expect(calculo(r).prevision.cotizaciones).toBe(r.totales!.ss_trabajador * 12)
  })
})

describe('sin un dato no se supone nada', () => {
  const motivo = (x: Cambios, mes = 1, anio = 2026, reglas = REGLAS) => { const r = correr(x, mes, anio, reglas); expect(r.calculado).toBe(false); expect(r.totales).toBeNull(); return r.motivos.join(' ') }
  it('faltan nóminas de este año', () => {
    expect(motivo({ anio: { meses: van(3), faltan: [4, 5] } }, 6)).toBe('Su retención de IRPF no se puede calcular. Faltan sus nóminas de abril y mayo: se traen de Cegid, o se escribe en su modelo 145 lo que se prevé que cobre este año.')
    expect(motivo({ anio: { meses: [], faltan: [1] } }, 2)).toContain('Falta su nómina de enero')
  })
  it('no se sabe lo cobrado', () => expect(motivo({ anio: null })).toContain('Falta lo que ya ha cobrado este año'))
  it('sin fecha de nacimiento', () => expect(motivo({ ficha: { nacimiento: null } })).toContain('Falta su fecha de nacimiento'))
  it('lo que el modelo 145 dice mal', () => {
    expect(motivo({ m145: { situacion: 1 } })).toContain('exige al menos un hijo')
    expect(motivo({ m145: { hijos: [{ nacimiento: '' }] } })).toContain('año de nacimiento del hijo 1')
    expect(motivo({ m145: { hijos: [{ nacimiento: '2015', discapacidad: 'mucha' }] } })).toContain('discapacidad del hijo 1')
    expect(motivo({ m145: { ascendientes: [{ nacimiento: '1940' }] } })).toContain('con cuántos convive')
  })
  it('lo que se pone a mano porque la ley es otra', () => {
    for (const [cuenta, donde] of [['31', 'Navarra'], ['01', 'Álava'], ['20', 'Gipuzkoa'], ['48', 'Bizkaia']]) expect(motivo({ condiciones: [condicion({ cuenta_cotizacion: `${cuenta}000000101` })] })).toContain(`se pone a mano. Trabaja en ${donde}`)
    expect(motivo({ m145: { donde: 'la_palma' } }, 9)).toContain('La Palma')
    expect(motivo({}, 1, 2026, REGLAS.filter((r) => !r.clave.startsWith('irpf_')))).toContain('no tiene las tablas de 2026')
  })
  it('y lo demás que falte se dice a la vez', () => {
    const r = correr({ anio: { faltan: [1] }, condiciones: [condicion({ pluriempleo: true })] }, 2)
    expect(r.motivos).toHaveLength(2)
  })
  it('con dos contratos en el mes, a mano', () => {
    const p = persona({}, 1), k = p.entrada.contrato!
    const dos = [{ ...p, entrada: { ...p.entrada, contrato: { ...k, fecha_baja: '2026-01-10' } } }, { ...p, contrato_id: 'k2', entrada: { ...p.entrada, contrato: { ...k, numero: '2', fecha_alta: '2026-01-11' } } }]
    const r = calcularMes({ estado: null, personas: dos, cubre: ['p1'], conceptos: [c('salario_base', { en_extra: true }), c('prorrata_pagas')], otros_conceptos: {}, reglas: REGLAS, huellas: { reglas: '', conceptos: '' } }, 2026, 1)
    expect(r.map((x) => x.motivos.join())).toEqual([expect.stringContaining('dos contratos este mes'), expect.stringContaining('dos contratos este mes')])
  })
})

describe('la previsión que escribe el despacho en el modelo 145', () => {
  it('manda, aunque falten nóminas, y su Seguridad Social va en proporción', () => {
    const r = correr({ m145: { prevision: '24000' }, anio: { meses: [], faltan: [1, 2, 3, 4, 5], dias_antes: 151 } }, 6)
    // 113,76 × 12 × 24.000 / 21.000 = 1.560,137.
    expect(calculo(r).prevision).toEqual({ total: 2400000, cotizaciones: 156014, partes: null })
  })
  it('si ya ha cobrado más, está mal', () => expect(correr({ m145: { prevision: '5000' } }, 6).motivos.join()).toContain('y ya lleva 10.500,00 €'))
  it('lo variable del año pasado se avisa', () => {
    const anterior = { meses: 12, base: '23500.00' }
    expect(correr({ anio: { anterior } }).avisos.join()).toContain('El año pasado cobró 23.500,00 € y para este se prevén 21.000,00 €')
    expect(correr({ anio: { anterior }, m145: { prevision: '23500' } }).avisos).toEqual([])
    expect(correr({ anio: { anterior: { meses: 11, base: '23500.00' } } }).avisos).toEqual([])
  })
})

describe('el modelo 145 llega al cálculo', () => {
  const de = (m145: Partial<Modelo145>, x: Cambios = {}) => calculo(correr({ ...x, m145 }))
  it('hijos, ascendientes y discapacidad', () => {
    // 5.550 + 2.400 / 2. El que cuenta entero, 2.400; con discapacidad y ayuda, 3.000 + 3.000 más.
    expect(de({ hijos: [{ nacimiento: '2015' }] }).minimo).toBe(675000)
    expect(de({ hijos: [{ nacimiento: 2015, entero: true }] }).minimo).toBe(795000)
    expect(de({ hijos: [{ nacimiento: '2015-03-01', entero: true, discapacidad: 'AYUDA' }] }).minimo).toBe(1395000)
    expect(de({ ascendientes: [{ nacimiento: '1955', conviven: '1' }] }).minimo).toBe(670000)
    expect(de({ discapacidad: '65' }).minimo).toBe(555000 + 900000 + 300000)
    expect(de({ discapacidad: 'AYUDA' }).minimo).toBe(555000 + 300000 + 300000)
  })
  it('la situación, la pensión, los alimentos y la vivienda', () => {
    expect(de({ situacion: 2 }).cuota).toBeLessThan(de({}).cuota)
    expect(de({ pension: '1200' }).base).toBe(de({}).base - 120000)
    expect(de({ alimentos: '3000' }).cuota).toBeLessThan(de({}).cuota)
    // 2 % de 21.000.
    expect(de({ vivienda: true }).vivienda).toBe(42000)
  })
  it('la mudanza, el año en que es y el siguiente', () => {
    expect(de({ mudanza_desde: '2025-05-01' }).base).toBe(de({}).base - 200000)
    expect(de({ mudanza_desde: '2024-05-01' }).base).toBe(de({}).base)
  })
  it('Ceuta y Melilla: si vive y trabaja allí', () => {
    const alli = { condiciones: [condicion({ cuenta_cotizacion: '51000000101' })] }
    expect(de({ donde: 'ceuta' }, alli).tipo).toBe(419)
    expect(de({ donde: 'ceuta' }).tipo).toBe(1049)
    expect(correr(alli).avisos.join()).toContain('Trabaja en Ceuta y su modelo 145 no dice si vive allí')
  })
  it('sin modelo 145, situación 3 y se avisa', () => {
    const r = correr({ m145: null })
    expect(r.detalle?.irpf.aplicado).toBe(1049)
    expect(r.avisos).toEqual(['No está su modelo 145: la retención se calcula como manda la ley en ese caso, situación 3 y sin hijos.'])
    expect(correr({ m145: { situacion: null } }).avisos.join()).toContain('no dice la situación familiar')
  })
  it('lo que dice y no se cuenta, se avisa', () => {
    expect(correr({ m145: { irregulares: '500' } }).avisos.join()).toContain('rentas irregulares')
    expect(correr({ ficha: { discapacidad: '33' } }).avisos.join()).toContain('Su ficha dice que tiene una discapacidad')
    expect(correr({ ficha: { discapacidad: '33' }, m145: { discapacidad: '33' } }).avisos).toEqual([])
  })
  it('lo que explica el porcentaje no lo deja provisional', () => {
    const r = correr({ m145: { hijos: [{ nacimiento: '1995' }] } })
    expect(calculo(r).notas.join()).toContain('25 años')
    expect(r.avisos).toEqual([])
  })
  it('La Palma en 2027 queda provisional', () => {
    const r = correr({ m145: { donde: 'la_palma' }, condiciones: [condicion({ cuenta_cotizacion: '38000000101' })] }, 1, 2027)
    expect(r.avisos.join()).toContain('Aún sin confirmar')
  })
})

describe('los contratos de menos de un año llevan al menos el 2 %', () => {
  const temporal = (desde: string, x: Cambios['contrato'], importe = '1000') => correr({
    contrato: { clave: '402', fecha_alta: desde, ...x }, condiciones: [condicion({ vigente_desde: desde })], salario: [sueldo(importe, desde)],
  })
  it('menos de un año, sí; un año justo, no', () => {
    expect(temporal('2026-01-01', { fecha_fin_prevista: '2026-06-30' }).detalle?.irpf.aplicado).toBe(200)
    expect(temporal('2026-01-01', { fecha_fin_prevista: '2026-12-30' }).detalle?.irpf.aplicado).toBe(200)
    expect(temporal('2026-01-01', { fecha_fin_prevista: '2026-12-31' }).detalle?.irpf.aplicado).toBe(0)
  })
  it('cuenta lo que se firmó, aunque acabe antes', () => expect(temporal('2026-01-01', { fecha_fin_prevista: '2026-12-31', fecha_baja: '2026-01-31' }).detalle?.irpf.aplicado).toBe(0))
  it('sin fecha de fin, se avisa', () => expect(temporal('2026-01-01', {}).avisos.join()).toContain('es temporal y no dice cuándo acaba'))
  it('un indefinido que se va no es de menos de un año', () => expect(correr({ contrato: { fecha_baja: '2026-01-31' }, salario: [sueldo('1000')] }).detalle?.irpf.aplicado).toBe(0))
})

describe('cuál se aplica', () => {
  const que = (retencion: Cambios['retencion'], x: Cambios = {}, mes = 1) => { const r = correr({ ...x, retencion }, mes); return { r, tipo: r.detalle?.irpf.aplicado, de: r.detalle?.irpf.de, avisos: r.avisos.join(' ') } }
  it('la pedida, si es mayor; si es menor, la calculada', () => {
    expect(que({ pedida: '15' })).toMatchObject({ tipo: 1500, de: 'pedida', avisos: '' })
    expect(que({ pedida: '5' })).toMatchObject({ tipo: 1049, de: 'calculada', avisos: '' })
  })
  it('la mínima de su contrato; la máxima no baja lo que manda la ley', () => {
    expect(que({ minimo: '12.5' })).toMatchObject({ tipo: 1250, de: 'contrato', avisos: '' })
    expect(que({ maximo: '8' })).toMatchObject({ tipo: 1049, avisos: 'Su contrato pide retener como mucho el 8,00 % y se le retiene el 10,49 %.' })
  })
  it('la puesta a mano manda, y se dice si es menos de lo que manda la ley', () => {
    expect(que({ confirmada: '12' })).toMatchObject({ tipo: 1200, de: 'a_mano', avisos: '' })
    expect(que({ confirmada: '8' })).toMatchObject({ tipo: 800, de: 'a_mano', avisos: 'Su retención se ha puesto a mano, el 8,00 %, y por la ley le toca al menos el 10,49 %.' })
    expect(que({ confirmada: '0' }).r.totales?.irpf).toBe(0)
  })
  it('a mano y sin poder comprobarla, se avisa; donde la ley es otra, no', () => {
    expect(que({ confirmada: '12' }, { ficha: { nacimiento: null } }).avisos).toContain('no se ha podido comprobar. Falta su fecha de nacimiento.')
    expect(que({ confirmada: '12' }, { condiciones: [condicion({ cuenta_cotizacion: '31000000101' })] })).toMatchObject({ tipo: 1200, avisos: '' })
  })
  it('a mano, y después ha cambiado lo que se miró', () => expect(que({ confirmada: '12', ha_cambiado: true }).avisos).toContain('después ha cambiado'))
  it('si lleva retenido otro porcentaje, falta regularizar: se avisa hasta que alguien la pone a mano', () => {
    const anio = { meses: van(5, '1750.00', '113.76', '140.00') }
    expect(que({}, { anio }, 6)).toMatchObject({ tipo: 1049, avisos: 'Este año se le ha retenido el 8,00 % y le sale el 10,49 %: lo que queda de año hay que regularizarlo, y Sumied aún no lo hace. Pon a mano la que valga.' })
    // 700 + 9 % de los 12.250 que quedan son 1.802,50; por la ley, 2.202,90. Llega con (2.202,90 − 700) / 12.250 = 12,27 %.
    expect(que({ confirmada: '9' }, { anio }, 6)).toMatchObject({ tipo: 900, avisos: 'Su retención se ha puesto a mano, el 9,00 %: con ella se le retienen 1.802,50 € en el año y por la ley son 2.202,90 €.' })
    expect(que({ confirmada: '12.27' }, { anio }, 6)).toMatchObject({ tipo: 1227, avisos: '' })
    // Si es la que pidió, va igual que siempre.
    expect(que({ pedida: '15' }, { anio: { meses: van(5, '1750.00', '113.76', '262.50') } }, 6).avisos).toBe('')
  })
  it('la puesta a mano por debajo de la ley se avisa todos los meses, no solo el primero', () => {
    for (const mes of [2, 6, 12]) expect(que({ confirmada: '2' }, { anio: { meses: van(mes - 1, '1750.00', '113.76', '35.00') } }, mes).avisos, String(mes)).toContain('por la ley son 2.202,90 €')
    // El sueldo sube al doble en junio y la de antes ya no llega.
    expect(que({ confirmada: '10.49' }, { salario: [sueldo('1500', '2024-01-10', '2026-05-31'), sueldo('3000', '2026-06-01')] }, 6).avisos).toContain('puesto a mano, el 10,49 %')
    // Al máximo no se puede pedir más.
    expect(que({ confirmada: '47' }, { anio: { meses: van(11, '1750.00', '113.76', '0.00') } }, 12).avisos).toBe('')
  })
  it('quien pide más a mitad de año no tiene nada que regularizar', () => {
    expect(que({ pedida: '15' }, {}, 7)).toMatchObject({ tipo: 1500, avisos: '' })
    expect(que({ pedida: '15' }, { anio: { meses: van(7).map((m) => (m.mes === 7 ? { ...m, retenido: '262.50' } : m)) } }, 8).avisos).toBe('')
    expect(que({ minimo: '15' }, {}, 7).avisos).toBe('')
    expect(que({ pedida: '15' }, { anio: { meses: van(6, '1750.00', '113.76', '87.50') } }, 7).avisos).toContain('hay que regularizarlo')
  })
})

describe('lo que queda de año no siempre son meses iguales a este', () => {
  const incentivo = (hasta: string | null, sigue?: boolean) => ({ ...sueldo('1000', '2026-01-01', hasta), concepto_codigo: 'incentivo', periodicidad: 'mes' as const, ...(sigue === undefined ? {} : { sigue }) })
  const con = (fila: ReturnType<typeof incentivo>) => {
    const p = persona({}, 1)
    const r = calcularMes({ estado: null, personas: [{ ...p, entrada: { ...p.entrada, salario: { filas: [sueldo('1500'), fila], sueltas: 0 } } }], cubre: ['p1'],
      conceptos: [c('salario_base', { en_extra: true }), c('incentivo', { orden: 15 }), c('prorrata_pagas', { orden: 20 })], otros_conceptos: {}, reglas: REGLAS, huellas: { reglas: '', conceptos: '' } }, 2026, 1)[0]
    return partes(r)
  }
  it('un concepto que acaba se cuenta hasta su día; si le sigue otro importe, hasta diciembre', () => {
    expect(con(incentivo('2026-01-31'))).toMatchObject({ este_mes: 275000, lo_que_queda: 1925000 })
    expect(con(incentivo('2026-02-28'))).toMatchObject({ lo_que_queda: 1925000 + 100000 })
    expect(con(incentivo('2026-01-31', true))).toMatchObject({ lo_que_queda: 275000 * 11 })
    expect(con(incentivo(null))).toMatchObject({ lo_que_queda: 275000 * 11 })
  })
  it('el sueldo base que acaba no deja a la persona sin sueldo', () => expect(partes(correr({ salario: [sueldo('1500', '2024-01-10', '2026-01-31')] }))?.lo_que_queda).toBe(1925000))
  it('el sueldo base escrito de las dos maneras es el mismo', () => {
    const r = correr({ salario: [{ ...sueldo('1500', '2024-01-10', '2026-01-15'), concepto_codigo: 'SALARIO_BASE' }, sueldo('1800', '2026-01-16')] })
    expect(partes(r)?.lo_que_queda).toBe(210000 * 11)
  })
  it('por días: los del año, sea cual sea el mes', () => {
    const dia = (clave: string, valor: number, ambito: Ambito = {}) => regla(clave, valor, ambito, 'eur_dia')
    const reglas = [...REGLAS, dia('tope_max_dia', 170.04), dia('base_min_dia', 47.48, { grupo: 9 })]
    const tabla = { codigo: 'inventado', categoria: 'Peón', desde: '2024-01-01', hasta: null, grupo: 9, importes: [{ concepto: 'salario_base', nombre: null, importe: '50', unidad: 'dia' as const, meses: 12 }], pagas: [], antiguedad: null }
    const en = (mes: number) => {
      const p = persona({ condiciones: [condicion({ grupo_cotizacion: '9', pagas_anuales: 12, pagas_prorrateadas: null, convenio_codigo: 'inventado', categoria: 'Peón' })], salario: [] }, mes)
      const meses = Array.from({ length: mes - 1 }, (_, i) => ({ mes: i + 1, de: 'cegid' as const, base: `${50 * (DIAS[i + 1] - DIAS[i])}.00`, ss: '100.00', retenido: '86.00' }))
      const e = { ...p.entrada, convenio: { horas_dia: '8', tablas: [tabla] }, retencion: { ...p.entrada.retencion, anio: { ...NADIE, meses, dias_antes: DIAS[mes - 1] } } }
      return calcularMes({ estado: null, personas: [{ ...p, entrada: e }], cubre: ['p1'], conceptos: [c('salario_base')], otros_conceptos: {}, reglas, huellas: { reglas: '', conceptos: '' } }, 2026, mes)[0]
    }
    for (const mes of [1, 2, 3, 4, 12]) expect(calculo(en(mes)).prevision.total, String(mes)).toBe(1825000)
  })
  it('con pagas aparte y un cambio de sueldo, solo falta la paga que falta', () => {
    const aparte = [condicion({ pagas_prorrateadas: false })], meses = van(6, '1500.00').map((m) => (m.mes === 6 ? { ...m, base: '3000.00' } : m))
    expect(partes(correr({ condiciones: aparte, salario: [sueldo('1500', '2024-01-10', '2026-06-30'), sueldo('1800', '2026-07-01')], anio: { meses } }, 7))?.pagas).toBe(180000)
    expect(partes(correr({ condiciones: aparte, salario: [sueldo('1500', '2024-01-10', '2026-06-30'), sueldo('750', '2026-07-01')], anio: { meses } }, 7))?.pagas).toBe(75000)
  })
  it('la previsión escrita no cotiza por encima de la máxima', () => {
    // 90.000 / 12 = 7.500 al mes; cotiza por 5.101,20 al 6,5 %: 331,58. La solidaridad de la prueba, 0,19 % de lo que pasa: 4,56.
    const r = correr({ salario: [sueldo('4285')], m145: { prevision: '90000' } })
    expect(calculo(r).prevision.cotizaciones).toBeGreaterThan(402000)
    expect(calculo(r).prevision.cotizaciones).toBeLessThan(404500)
  })
  it('los hijos que no se entienden no se pasan por alto', () => {
    expect(correr({ m145: { hijos: 'dos' } }).motivos.join()).toContain('no se entienden los hijos')
    expect(correr({ m145: { ascendientes: [1950] } }).motivos.join()).toContain('no se entienden los ascendientes')
  })
})
