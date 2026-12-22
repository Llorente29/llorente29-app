// tests/unit/modules/conta/estimacion/modelo131Fichero.test.ts
//
// M131d3 · El fichero del 131 contra el diseño de registro DR131_2026 de la AEAT: las posiciones y los TOTAL del propio diseño
// (página 01 = 831, DPA00 = 598, DID00 = 257, cabecera 328) y los campos en su posición exacta (1-based, como el diseño).
import { describe, expect, it } from 'vitest'
import { CASILLAS_131, type Casillas131 } from '@/modules/conta/estimacion/modulos'
import { fichero131, pagina01, paginaDid, paginaDpa, tipo131, tramoDeduccion131, type DatosFichero131 } from '@/modules/conta/estimacion/modelo131Fichero'

const cas = (p: Partial<Casillas131> = {}): Casillas131 => ({ ...(Object.fromEntries(CASILLAS_131.map((k) => [k, 0])) as Casillas131), ...p })
const campo = (s: string, pos: number, lon: number) => s.slice(pos - 1, pos - 1 + lon)
const base = (p: Partial<DatosFichero131> = {}): DatosFichero131 => ({
  ejercicio: 2026, trimestre: 3, nif: '00000000T', nombre: 'GARCIA PEREZ, ANA', tipo: 'I',
  casillas: cas({ '01': 1234567, '02': 49383, '07': 49383, '08': 1000, '10': 48383, '13': 48383, '15': 48383 }),
  actividades: [{ epigrafe: '722', rendimiento: 1234567, porcentaje: 400, resultado: 49383 }], ...p,
})

describe('modelo 131 · el diseño de registro de la AEAT', () => {
  it('las páginas miden lo que dice el TOTAL del diseño', () => {
    expect(pagina01(base()).length).toBe(831)
    expect(paginaDpa({ epigrafe: '722' }).length).toBe(598)
    expect(paginaDid('ES0000000000000000000000').length).toBe(257)
  })
  it('página 01: cada campo en su posición', () => {
    const p = pagina01(base({ discapacidad33: true, tramoDeduccion: 2 }))
    expect(campo(p, 1, 11)).toBe('<T13101000>')
    expect(campo(p, 12, 1)).toBe(' ')
    expect(campo(p, 13, 1)).toBe('I')
    expect(campo(p, 14, 9)).toBe('00000000T')
    expect(campo(p, 23, 60).trim()).toBe('GARCIA PEREZ')
    expect(campo(p, 83, 20).trim()).toBe('ANA')
    expect(campo(p, 103, 4)).toBe('2026')
    expect(campo(p, 107, 2)).toBe('3T')
    expect(campo(p, 109, 1)).toBe('X')
    expect(campo(p, 110, 4).trim()).toBe('722')
    expect(campo(p, 114, 17)).toBe('00000000001234567')
    expect(campo(p, 131, 5)).toBe('00400')
    expect(campo(p, 136, 17)).toBe('00000000000049383')
    expect(campo(p, 153, 4)).toBe('    ') // actividad 2 vacía
  })
  it('página 01: las casillas 01 a 15 en las posiciones del diseño', () => {
    const p = pagina01(base({ casillas: cas({ '01': 1, '02': 2, '03': 3, '04': 4, '05': 5, '06': 6, '07': 7, '08': 8, '09': 9, '10': 10, '11': 11, '12': 12, '13': 13, '14': 14, '15': -15 }), tramoDeduccion: 3 }))
    const pos: Record<string, number> = { '01': 325, '02': 342, '03': 390, '04': 407, '05': 488, '06': 505, '07': 522, '08': 539, '09': 562, '10': 579, '11': 596, '12': 624, '13': 641, '14': 658, '15': 675 }
    for (const [k, v] of Object.entries(pos)) expect(campo(p, v, 17), k).toBe(k === '15' ? 'N0000000000000015' : String(Number(k)).padStart(17, '0'))
    expect(campo(p, 556, 1)).toBe('3')
    expect(campo(p, 692, 1)).toBe(' ')
    expect(campo(p, 820, 12)).toBe('</T13101000>')
  })
  it('una complementaria marca la X y el justificante anterior', () => {
    const p = pagina01(base({ complementaria: { justificanteAnterior: '1310000000001' } }))
    expect(campo(p, 692, 1)).toBe('X')
    expect(campo(p, 693, 13)).toBe('1310000000001')
  })
  it('DPA00: epígrafe, módulos 1 y 7, índices, días y cierre en su posición', () => {
    const p = paginaDpa({ epigrafe: '722', vehiculos: 3, porcentajeSuperior: 550, modulos: [{ unidades: 150, rendimiento: 2000 }, ...Array(5).fill({ unidades: 0, rendimiento: 0 }), { unidades: 7, rendimiento: 9 }], indices: [90, 0, 0, 0, 0], diasTrimestre: 92 })
    expect(campo(p, 1, 11)).toBe('<T131DPA00>')
    expect(campo(p, 13, 4).trim()).toBe('722')
    expect(campo(p, 31, 2)).toBe('03')
    expect(campo(p, 43, 4)).toBe('0550')
    expect(campo(p, 136, 10)).toBe('0000000150')
    expect(campo(p, 146, 17)).toBe('00000000000002000')
    expect(campo(p, 298, 10)).toBe('0000000007')
    expect(campo(p, 308, 17)).toBe('00000000000000009')
    expect(campo(p, 345, 4)).toBe('0090')
    expect(campo(p, 385, 2)).toBe('92')
    expect(campo(p, 587, 12)).toBe('</T131DPA00>')
  })
  it('DID00: el IBAN en la 12 y el cierre en la 246', () => {
    const p = paginaDid('es00 0000 0000 0000 0000 0000')
    expect(campo(p, 12, 34).trim()).toBe('ES0000000000000000000000')
    expect(campo(p, 246, 12)).toBe('</T131DID00>')
  })
  it('el fichero: sobre, cabecera de 328, página 01 y, solo si se domicilia, la DID', () => {
    const f = fichero131({ ...base({ tipo: 'I' }), version: '1234', nifDesarrollo: 'B00000000' })
    expect(f.startsWith('<T13102026' + '3T0000><AUX>')).toBe(true)
    expect(campo(f, 93, 4)).toBe('1234')
    expect(campo(f, 101, 9)).toBe('B00000000')
    expect(campo(f, 323, 6)).toBe('</AUX>')
    expect(campo(f, 329, 11)).toBe('<T13101000>')
    expect(f.endsWith('</T131020263T0000>')).toBe(true)
    expect(f.length).toBe(328 + 831 + 18)
    const u = fichero131({ ...base({ tipo: 'U', iban: 'ES0000000000000000000000' }), detalle: [{ epigrafe: '722' }] })
    expect(u.length).toBe(328 + 831 + 598 + 257 + 18)
    expect(u).toContain('<T131DID00>')
    expect(f).not.toContain('DID00')
  })
  it('un número que no cabe falla en vez de recortarse; un IBAN malo no se domicilia; sin NIF no hay fichero', () => {
    expect(() => pagina01(base({ ingresosSinDatosBase: 12345678901 }))).toThrow(/no cabe/)
    expect(() => paginaDid('ES12')).toThrow(/IBAN/)
    expect(() => pagina01(base({ nif: ' ' }))).toThrow(/NIF/)
  })
  it('más de 5 actividades no caben en la página 01', () => {
    expect(() => pagina01(base({ actividades: Array(6).fill({ epigrafe: '722', rendimiento: 0, porcentaje: 400, resultado: 0 }) }))).toThrow(/5 actividades/)
  })
  it('tipo de autoliquidación y tramo de la deducción', () => {
    expect(tipo131(-5, 2, 'ingreso')).toBe('B'); expect(tipo131(-5, 4, 'ingreso')).toBe('N'); expect(tipo131(0, 1, 'ingreso')).toBe('N')
    expect(tipo131(5, 1, 'domiciliacion')).toBe('U'); expect(tipo131(5, 1, 'cuenta_corriente')).toBe('G'); expect(tipo131(5, 1, 'ingreso')).toBe('I')
    expect([null, 900000, 900001, 1000001, 1100001, 1200001].map(tramoDeduccion131)).toEqual([0, 1, 2, 3, 4, 0])
  })
})
