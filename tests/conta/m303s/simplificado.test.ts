// M303S · El I.V.A. simplificado (módulos): las tablas de la Orden en la base y en el navegador, el fichero oficial (páginas 02 y 04) y la pantalla.
//
// Las cuentas son las de la prueba SQL (20261223_m303s_iva_simplificado_prueba.sql), hechas a mano: 1 asalariado, el titular y 10 t. Las
// posiciones salen del Excel oficial (página 02: epígrafe en la 209, [C] en la 403, [F] en la 445, [47] en la 901, [58] en la 1088; página 04:
// actividad en la 13, epígrafe en la 16, territorio común en la 76, volumen en la 370), no del generador (regla 31).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { comprobar303, FicheroNoVale, generar303, type Actividad303, type Datos303 } from '../../../supabase/functions/_shared/impuestos/dr303'
import { TABLAS_IVA, tablaIvaDe, unidadesQueTeclear } from '../../../supabase/functions/_shared/estimacion/modulosIva'
import { tablaDe } from '../../../supabase/functions/_shared/estimacion/modulosTablas'
import { casillasAMano, esSimplificado, faltanDatosBase, lineasSimplificado } from '../../../src/modules/conta/impuestos/simplificado303'
import { casillasJustificante, cuadranCasillas } from '../../../src/modules/conta/impuestos/declaracion'
import { liquidacionSimplificada } from '../../../src/modules/conta/impuestos/trimestre'

const SQL = readFileSync('supabase/migrations/20261223T1400_80cy1u_m303s_iva_simplificado.sql', 'utf8')
const modulos = (n: number) => [{ nombre: 'Personal empleado', unidades: n, importe: Math.round(n * 414999) / 100 }, { nombre: 'Carga de vehículos', unidades: 10, importe: 3885.5 }]
const transporte: Actividad303 = { epigrafe: '722', indicador: '1', modulos: modulos(2), C: 12185.48, D: 0, Z: 0, E: 5, F: 609.27, dias_temporada: 0, dias: 90 }
const base = (o: Partial<Datos303> = {}): Datos303 => ({
  ejercicio: 2026, periodo: '1T', nif: 'B00000000', nombre: 'Empresa de Prueba', tipo: 'I', redeme: false, sii: false, iban: null, programa: { version: '0001', nifDesarrollo: 'B11111111' },
  casillas: { '47': 609.27, '51': 105, '53': 21, '54': 735.27, '55': 420, '57': 420, '58': 315.27, '64': 315.27, '65': 100, '66': 315.27, '69': 315.27, '71': 315.27 },
  simplificado: { actividades: [transporte], presenta_347: true }, ...o,
})
const cuarto = (o: Partial<Datos303> = {}): Datos303 => base({
  periodo: '4T',
  casillas: { '48': 13781.88, '49': 1827.81, '50': 11954.07, '54': 11954.07, '58': 11954.07, '64': 11954.07, '65': 100, '66': 11954.07, '69': 11954.07, '71': 11954.07, '86': 60000, '88': 60000 },
  simplificado: { actividades: [{ epigrafe: '722', indicador: '1', modulos: modulos(2.5), C: 14260.48, D: 0, G: 478.6, H: 0, I: 13781.88, J: 10, K: 0, L: 1426.05, M: 13781.88, dias_4t: 0, soportadas: 336 }], presenta_347: true }, ...o,
})
const pag = (f: string, n: string) => f.slice(f.indexOf(`<T303${n}000>`), f.indexOf(`</T303${n}000>`) + 12)
const en = (p: string, pos: number, lon: number) => p.slice(pos - 1, pos - 1 + lon)
const fallos = (d: Datos303) => { try { generar303(d); return [] } catch (e) { if (e instanceof FicheroNoVale) return e.fallos; throw e } }

describe('las tablas de la Orden', () => {
  it('las del navegador son las de la base, una a una', () => {
    const filas = [...SQL.matchAll(/^ {6}\((\d{4}), '(\d+)', +'(\w+)', +(\d+), '([^']+)', +([\d.]+), (\d+), (\d+), ('\d'|null)\)/gm)]
      .map((m) => [Number(m[1]), m[2], m[3], Number(m[4]), m[5], Math.round(Number(m[6]) * 100), Number(m[7]), Number(m[8]), m[9] === 'null' ? null : m[9].slice(1, -1)])
    const ts = Object.entries(TABLAS_IVA).flatMap(([y, t]) => Object.entries(t).flatMap(([ep, x]) => x.modulos.map((m, i) => [Number(y), ep, m.clave, i + 1, m.texto, m.importe, x.cuotaMinimaPct, x.ingresoCuentaPct, x.indicador])))
    const orden = (a: unknown[][]) => a.map((x) => JSON.stringify(x)).sort()
    expect(filas.length).toBe(16)
    expect(orden(filas)).toEqual(orden(ts))
  })
  it('con la letra de ERP10 vale; el de residuos y el que no está, no', () => {
    expect(tablaIvaDe(2026, '722A')?.cuotaMinimaPct).toBe(10)
    expect(tablaIvaDe(2026, '849.5')?.modulos.length).toBe(2)
    expect([tablaIvaDe(2026, '722B'), tablaIvaDe(2026, '665'), tablaIvaDe(2027, '722')]).toEqual([null, null, null])
  })
  it('lo que hay que teclear: sin repetir, y con el titular aunque no haya tabla del I.R.P.F.', () => {
    expect(unidadesQueTeclear(tablaDe(2026, '722A')!.modulos, tablaIvaDe(2026, '722A')).map((m) => m.clave)).toEqual(['no_asalariado', 'carga'])
    expect(unidadesQueTeclear(null, tablaIvaDe(2026, '673.2')).map((m) => m.clave)).toEqual(['no_asalariado', 'potencia', 'mesas', 'barra', 'maquinas_a', 'maquinas_b'])
  })
})

describe('el fichero del 1T', () => {
  const f = generar303(base()), p02 = pag(f, '02')
  it('lleva la 02 entre la 01 y la 03, y no la 04', () => {
    expect(p02.length).toBe(1900)
    expect(f.length).toBe(328 + 1581 + 1900 + 1017 + 823 + 18)
    expect(f.indexOf('<T30302000>')).toBeGreaterThan(f.indexOf('</T30301000>'))
    expect(f.indexOf('<T30302000>')).toBeLessThan(f.indexOf('<T30303000>'))
    expect(f).not.toContain('<T30304000>')
    expect([en(pag(f, '01'), 111, 1), en(pag(f, '01'), 128, 2)]).toEqual(['1', '00']) // solo simplificado; lo del 390, en el 4T
  })
  it('cada dato en su sitio del Excel', () => {
    expect(en(p02, 209, 5)).toBe('722 1')
    expect(en(p02, 214, 27)).toBe('0000000200' + '00000000000829998')
    expect(en(p02, 241, 27)).toBe('0000001000' + '00000000000388550')
    expect(en(p02, 403, 17)).toBe('00000000001218548')
    expect(en(p02, 437, 25)).toBe('000' + '00500' + '00000000000060927')
    expect([en(p02, 901, 17), en(p02, 1088, 17)]).toEqual(['00000000000060927', '00000000000031527'])
    expect(en(p02, 1105, 5)).toBe('00090')
    expect(en(p02, 555, 4)).toBe('    ') // sin segunda actividad
  })
  it('releído, cuadra; y si algo no cuadra, lo dice', () => {
    expect(comprobar303(f, base())).toMatchObject({ ok: true, casillas: { '47': 609.27, '58': 315.27, '71': 315.27 } })
    expect(fallos(base({ simplificado: { actividades: [{ ...transporte, F: 600 }], presenta_347: false } })).join()).toMatch(/\[47\].*da 600\.00/)
    expect(fallos(base({ simplificado: { actividades: [], presenta_347: false } })).join()).toMatch(/Falta el detalle de los módulos/)
    expect(fallos(base({ simplificado: { actividades: [transporte, transporte, transporte], presenta_347: false } })).join()).toMatch(/3 actividades/)
    expect(comprobar303(f.replace(p02, ''), base()).fallos.join()).toMatch(/Falta la página 02/)
  })
  it('sin simplificado, el de siempre: ni 02 ni 04', () => {
    const g = generar303(base({ tipo: 'N', simplificado: null, casillas: { '65': 100 } }))
    expect(g).not.toMatch(/<T3030[24]000>/)
    expect(en(pag(g, '01'), 111, 1)).toBe('3')
  })
})

describe('el fichero del 4T', () => {
  const f = generar303(cuarto()), p02 = pag(f, '02'), p04 = pag(f, '04')
  it('lleva la 04 entre la 03 y la DID, y dice que no presenta el 390', () => {
    expect(p04.length).toBe(998)
    expect(f.indexOf('<T30304000>')).toBeGreaterThan(f.indexOf('</T30303000>'))
    expect(f.indexOf('<T30304000>')).toBeLessThan(f.indexOf('<T303DID00>'))
    expect(en(pag(f, '01'), 128, 2)).toBe('11') // exonerado, con operaciones en el año
    expect(en(p04, 13, 7)).toBe('A03722 ')
    expect(en(p04, 55, 1)).toBe('X')
    expect(en(p04, 56, 25)).toBe('00000'.repeat(4) + '10000')
    expect(en(p04, 370, 17)).toBe('00000000006000000')
  })
  it('la cuota del año, en la 02', () => {
    expect(en(p02, 437, 25)).toBe('0'.repeat(25)) // lo de 1T a 3T, a cero
    expect([en(p02, 462, 17), en(p02, 482, 17), en(p02, 499, 5), en(p02, 521, 17), en(p02, 538, 17)]).toEqual(['00000000000047860', '00000000001378188', '01000', '00000000000142605', '00000000001378188'])
    expect(en(p02, 1120, 17)).toBe('00000000000033600')
    expect(comprobar303(f, cuarto()).fallos).toEqual([])
  })
  it('más abonos que compras en el año: no hay fichero, y se dice', () => {
    const a = { ...cuarto().simplificado!.actividades[0], G: -20, soportadas: -20 }
    expect(fallos(cuarto({ simplificado: { actividades: [a], presenta_347: false } })).join()).toMatch(/más abonos que compras/)
  })
  it('un resultado negativo antes de la mínima lleva su N', () => {
    const a = { ...cuarto().simplificado!.actividades[0], G: 15000, I: -739.52, M: 1426.05 }
    const c = { ...cuarto().casillas, '48': 1426.05, '49': 0, '50': 1426.05, '54': 1426.05, '58': 1426.05, '64': 1426.05, '66': 1426.05, '69': 1426.05, '71': 1426.05 }
    expect(en(pag(generar303(cuarto({ casillas: c, simplificado: { actividades: [a], presenta_347: false } })), '02'), 482, 17)).toBe('N0000000000073952')
  })
})

describe('la pantalla', () => {
  const v = (c: Record<string, number>) => (k: string) => c[k] ?? 0
  const suma = (l: { importe: number }[]) => Math.round(l.reduce((s, x) => s + x.importe, 0) * 100) / 100
  it('las líneas suman la [58], en el 1T y en el 4T', () => {
    expect(suma(lineasSimplificado(v(base().casillas), '1T'))).toBe(315.27)
    expect(suma(lineasSimplificado(v(cuarto().casillas), '4T'))).toBe(11954.07)
    expect(lineasSimplificado(v(base().casillas), '1T').map((l) => l.casilla)).toEqual(['47', '51', '53', '55'])
  })
  it('un justificante sin detalle: la diferencia se enseña, y la cuota que no se sabe no sale a 0', () => {
    const l = lineasSimplificado(v({ '58': 726, '47': 600 }), '3T')
    expect([suma(l), l.map((x) => x.casilla)]).toEqual([726, ['47', '58']])
    expect(lineasSimplificado(v({ '58': 300 }), '4T').map((x) => [x.titulo, x.importe])).toEqual([['Resultado del justificante', 300]])
    expect(lineasSimplificado(v({}), '4T').map((x) => x.casilla)).toEqual(['48', '49'])
  })
  it('sabe cuál es del simplificado: un justificante con la [58] a 0, no', () => {
    const c = (casilla: string, valor: number) => ({ casilla, valor, texto: null, origen: 'calculated', motivo: null })
    expect(esSimplificado([c('58', 0), c('27', 100)])).toBe(false)
    expect(esSimplificado([], [{ clave: 'simplified' }])).toBe(true)
    expect(liquidacionSimplificada([c('27', 100)], '1T')).toBeNull()
    expect(liquidacionSimplificada([c('47', 600), c('58', 600), c('71', 600)], '1T')).toMatchObject({ total: 600, resultado: 600 })
  })
  it('pide lo que falta, y deja corregir lo escrito', () => {
    const c = (faltas: string[]) => ({ clave: 'simplified', detalle: { faltas } })
    expect(casillasAMano(c(['… escribe en la casilla [49] la suma…']), [])).toEqual(['49'])
    expect(casillasAMano(c([]), [{ casilla: '52', origen: 'manual' }])).toEqual(['52'])
    expect(faltanDatosBase(c(['Faltan los datos-base a 1 de enero…']))).toBe(true)
  })
  it('el justificante de fuera: la [58] en vez de la [27] y la [45], y la [47] para el 4T', () => {
    const d = (periodo: string) => ({ periodo, casillas: [], comprobaciones: [{ id: 'x', clave: 'simplified', resultado: 'error' as const, titulo: '', detalle: {}, aceptada_por: null, aceptada_el: null, motivo: null }] })
    expect(casillasJustificante(d('2T'))).toEqual(['47', '58', '110', '78', '87', '71'])
    expect(casillasJustificante(d('4T'))).toEqual(['58', '110', '78', '87', '71'])
    expect(cuadranCasillas({ '58': 300, '110': 100, '78': 100, '87': 0, '71': 200 }, casillasJustificante(d('4T')))).toBeNull()
    expect(cuadranCasillas({ '58': 300, '110': 0, '78': 0, '87': 0, '71': 200 }, casillasJustificante(d('4T')))).toMatch(/\[58\] − \[78\] da/)
  })
})
