// ANU1b · El fichero del 390 (dr390e2026.xlsx, vers. 1.00), contra el diseño de registro.
//
// La empresa es INVENTADA (NIF B00000000 y 00000000T, nombres de prueba): nada real en el repositorio.
// Las posiciones que se comprueban a mano salen del Excel oficial (regla 31: la prueba no es un espejo
// del generador): [05] en la 281 de la página 02 … ver `POSICIONES`.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { alfanumerico, comprobar390, FicheroNoVale, generar390, importe, PAGINAS, type Datos390 } from '../../../supabase/functions/_shared/impuestos/dr390'
import { DR390E26 } from '../../../supabase/functions/_shared/impuestos/dr390e26'
// @ts-expect-error: el script es .mjs sin tipos
import { moduloTs, REFERENCIA, MODULO } from '../../../scripts/conta/impuestos/dr390.mjs'

const base = (o: Partial<Datos390> = {}): Datos390 => ({
  ejercicio: 2025, nif: 'B00000000', nombre: 'Empresa de Prueba, S.L.', redeme: false, criterioCaja: false, concurso: false,
  actividades: [{ descripcion: 'Servicios de prueba', codigo: '692', epigrafe: '722' }], presenta347: false,
  programa: { version: '0001', nifDesarrollo: 'B11111111' },
  // 1.000,00 al 21 % (210,00); compras corrientes al 21 %: 500,00 con 105,00.
  casillas: { '05': 1000, '06': 210, '33': 1000, '34': 210, '47': 210, '99': 1000, '108': 1000, '605': 500, '606': 105, '48': 500, '49': 105, '64': 105, '65': 105, '84': 105, '86': 105, '95': 105 },
  ...o,
})
const pagina = (f: string, id: string) => f.slice(f.indexOf(`<T390${id}>`), f.indexOf(`</T390${id}>`) + 12)
const en = (pag: string, pos: number, lon: number) => pag.slice(pos - 1, pos - 1 + lon)

describe('el diseño, sacado del Excel oficial', () => {
  it('cada hoja: los campos seguidos, sin huecos, y la última posición es su TOTAL', () => {
    for (const [nombre, hoja] of Object.entries(DR390E26.hojas)) {
      if (nombre === 'DP39000') continue // la cabecera lleva un campo de longitud variable
      const c = hoja.campos
      for (let i = 1; i < c.length; i++) expect(c[i].pos, `${nombre} ${c[i].n}`).toBe((c[i - 1].pos as number) + (c[i - 1].lon as number))
      const ult = c[c.length - 1]
      expect((ult.pos as number) + (ult.lon as number) - 1).toBe(hoja.total)
    }
    expect(PAGINAS.map((p) => DR390E26.hojas[p].total)).toEqual([1188, 1806, 531, 1840, 854, 1519, 862, 781, 1092])
  })

  it('el módulo es el que sale de la referencia (scripts/conta/impuestos/dr390.mjs comprobar)', () => {
    expect(readFileSync(MODULO, 'utf8')).toBe(moduloTs(JSON.parse(readFileSync(REFERENCIA, 'utf8'))))
  })

  it('los números de campo que usa la página 01 son los de su descripción', () => {
    const c = (n: number) => DR390E26.hojas.DP39001.campos.find((x) => x.n === n)?.descripcion ?? ''
    expect(c(7)).toMatch(/NIF\./); expect(c(8)).toMatch(/Apellidos o Razón Social/); expect(c(9)).toMatch(/Nombre\./); expect(c(10)).toMatch(/Ejercicio/)
    expect(c(12)).toMatch(/devolución mensual/); expect(c(19)).toMatch(/Concurso/); expect(c(20)).toMatch(/criterio de caja/); expect(c(21)).toMatch(/destinatario/)
    expect(c(23)).toMatch(/Sustitutiva\?/); expect(c(24)).toMatch(/rectificación de cuotas/); expect(c(26)).toMatch(/Principal/); expect(c(43)).toMatch(/Epígrafe/); expect(c(44)).toMatch(/terceras personas/)
  })
})

describe('el fichero', () => {
  it('lleva la cabecera, las nueve páginas y el cierre, y se relee sin fallos', () => {
    const f = generar390(base())
    expect(f.startsWith('<T390' + '0' + '2025' + '0A' + '0000>' + '<AUX>')).toBe(true) // «<T»+«390»+«0»+EEEE+«0A»+«0000>»
    expect(f.endsWith('</T3900' + '2025' + '0A0000>')).toBe(true)
    expect(f.length).toBe(328 + [1188, 1806, 531, 1840, 854, 1519, 862, 781, 1092].reduce((a, b) => a + b, 0) + 18)
    expect(comprobar390(f, { ejercicio: 2025 })).toMatchObject({ ok: true, fallos: [] })
  })

  it('las posiciones, a mano (Excel oficial): [05] y [06] en la página 02, [605] en la 03, [65] en la 04, [86] y [95] en la 06', () => {
    const f = generar390(base())
    const p2 = pagina(f, '02000'), p3 = pagina(f, '03000'), p4 = pagina(f, '04000'), p6 = pagina(f, '06000')
    // Del Excel, a mano: la fila 23 es el campo 18, [05], y empieza en 13 + 12 × 17 = 217; la [06] va detrás, en la 234.
    expect(en(p2, 217, 17)).toBe('00000000000100000') // [05]
    expect(en(p2, 234, 17)).toBe('00000000000021000') // [06]
    const campo = (hoja: keyof typeof DR390E26.hojas, casilla: string) => DR390E26.hojas[hoja].campos.find((c) => c.casilla === casilla)!
    expect(campo('DP39002', '05').pos).toBe(217)
    expect(en(p3, campo('DP39003', '605').pos as number, 17)).toBe('00000000000050000')
    expect(en(p3, campo('DP39003', '606').pos as number, 17)).toBe('00000000000010500')
    expect(en(p4, campo('DP39004', '65').pos as number, 17)).toBe('00000000000010500')
    expect(en(p6, campo('DP39006', '86').pos as number, 17)).toBe('00000000000010500')
    expect(en(p6, campo('DP39006', '95').pos as number, 17)).toBe('00000000000010500')
    // [87]: territorio común, 100,00 %, en 5 posiciones; y los resultados atribuibles, igual que los de arriba.
    expect(en(p6, campo('DP39006', '87').pos as number, 5)).toBe('10000')
    expect(en(p6, campo('DP39006', '94').pos as number, 17)).toBe('00000000000010500')
  })

  it('la página 01: NIF, razón social, ejercicio, indicadores y actividad', () => {
    const p1 = pagina(generar390(base()), '01000')
    expect(en(p1, 14, 9)).toBe('B00000000')
    expect(en(p1, 23, 60).trim()).toBe('EMPRESA DE PRUEBA S L')
    expect(en(p1, 103, 4)).toBe('2025')
    expect(en(p1, 109, 1)).toBe('0') // sin devolución mensual
    expect(en(p1, 130, 1)).toBe('2') // sin concurso
    expect(en(p1, 131, 1)).toBe('2') // sin criterio de caja
    expect(en(p1, 134, 2)).toBe('00') // ni sustitutiva ni por rectificación de cuotas
    expect(en(p1, 149, 40).trim()).toBe('SERVICIOS DE PRUEBA')
    expect(en(p1, 189, 3)).toBe('692')
    expect(en(p1, 192, 4)).toBe('722 ')
    expect(en(p1, 196, 40).trim()).toBe('') // no hay segunda actividad
    expect(en(p1, 431, 1)).toBe('0')
  })

  it('una persona física lleva apellidos y nombre aparte; sin nombre, no vale', () => {
    const f = generar390(base({ nif: '00000000T', nombre: 'Perez Prueba', nombrePila: 'Ana' }))
    const p1 = pagina(f, '01000')
    expect([en(p1, 23, 60).trim(), en(p1, 83, 20).trim()]).toEqual(['PEREZ PRUEBA', 'ANA'])
    expect(() => generar390(base({ nif: '00000000T', nombre: 'Perez Prueba' }))).toThrow(/nombre aparte/)
  })

  it('lo que Sumied no calcula va a cero y lo que son textos, a blancos', () => {
    const f = generar390(base())
    expect(/^0+$/.test(en(pagina(f, '05000'), 27, 17))).toBe(true)   // importe del módulo 1 del simplificado
    expect(en(pagina(f, '07000'), 200, 40).trim()).toBe('')           // actividad de la prorrata 1
    expect(en(pagina(f, '07000'), 244, 17)).toBe('0'.repeat(17))
  })

  it('un importe negativo lleva la N delante; en un campo sin signo, no vale', () => {
    expect(importe(-12.5, 17, true)).toBe('N0000000000001250'.padStart(17, '0').replace(/^0+N/, 'N'))
    expect(() => importe(-1, 17, false)).toThrow(FicheroNoVale)
    const f = generar390(base({ casillas: { ...base().casillas, '86': -50, '65': -50, '47': 55, '64': 105, '84': -50, '95': 0 } }))
    const campo = DR390E26.hojas.DP39006.campos.find((c) => c.casilla === '86')!
    expect(en(pagina(f, '06000'), campo.pos as number, 17)).toBe('N' + '5000'.padStart(16, '0'))
    expect(() => generar390(base({ casillas: { ...base().casillas, '95': -1 } }))).toThrow(FicheroNoVale)
  })

  it('una casilla que el diseño no tiene, o cifras que no caben, paran el fichero', () => {
    expect(() => generar390(base({ casillas: { '99999': 1 } }))).toThrow(/no están en el diseño/)
    expect(() => generar390(base({ casillas: { '05': 1e15 } }))).toThrow(/no cabe/)
  })

  it('la comprobación pilla un fichero cambiado a mano', () => {
    const f = generar390(base())
    const roto = f.replace('<T39002000>', '<T39002001>')
    expect(comprobar390(roto).ok).toBe(false)
    const campo = DR390E26.hojas.DP39004.campos.find((c) => c.casilla === '65')!
    const i = f.indexOf('<T39004000>') + (campo.pos as number) - 1
    const malo = f.slice(0, i) + '00000000000099900' + f.slice(i + 17)
    expect(comprobar390(malo).fallos.join(' ')).toMatch(/\[65\] dice 999\.00 y \[47\] − \[64\] da 105\.00/)
    expect(comprobar390(f.replace('\n', '') + ' ').ok).toBe(false)
  })

  it('alfanumerico: mayúsculas, sin acentos ni signos', () => {
    expect(alfanumerico('Ñandú, S.L.', 12)).toBe('ÑANDU S L   ')
  })
})
