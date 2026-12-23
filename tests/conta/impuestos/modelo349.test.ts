// 349a2 · El fichero del 349, contra el diseño de la orden (docs/conta/fuentes/textos/orden-modelo-349.txt).
//
// Todo INVENTADO (T11): NIF de prueba, nombres de prueba. Las posiciones se comprueban a mano contra el texto de la orden
// (regla 31: la prueba no es un espejo del generador).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  comprobar349, FicheroNoVale349, generar349, LONGITUD_349, SALTO, validarEntrada349, type Datos349,
} from '../../../supabase/functions/_shared/impuestos/modelo349'

const ORDEN = readFileSync('docs/conta/fuentes/textos/orden-modelo-349.txt', 'utf8')
const base = (o: Partial<Datos349> = {}): Datos349 => ({
  ejercicio: 2026, periodo: '3T', nif: '00000000T', nombre: 'PRUEBA INVENTADA ANA', numero: '3492026230001',
  contacto: { telefono: '600000000', nombre: 'CONTACTO DE PRUEBA' },
  operadores: [
    { pais: 'FR', numero: '00000000001', nombre: 'Operador Inventado SAS', clave: 'I', base: 202.43 },
    { pais: 'DE', numero: '000000001', nombre: 'Operador Inventado GmbH', clave: 'I', base: 179.69 },
    { pais: 'EL', numero: '000000002', nombre: 'Operador Inventado Ñandú', clave: 'A', base: 1000 },
  ],
  rectificaciones: [],
  ...o,
})
const registros = (f: string) => f.split(SALTO).slice(0, -1)
const en = (reg: string, desde: number, hasta: number) => reg.slice(desde - 1, hasta)

describe('el diseño está donde lo dice la orden', () => {
  it('las posiciones que la orden da explícitas están en su texto', () => {
    for (const t of ['59-67 Teléfono', '68-107 Apellidos y nombre', '147-159 Parte entera', '160-161 Parte decimal', '171-183 Parte entera',
      '184-185 Parte decimal', '76-77 Código país', '78-92 Número', '134-144 Parte entera', '145-146 Parte decimal', '147-150', '151-152',
      '153-163 Parte entera', '164-165 Parte decimal', '166-176 Parte entera', '177-178 Parte decimal', '136-137', '138-146', '162-170']) {
      expect(ORDEN, t).toContain(t)
    }
  })
})

describe('el registro 1 (declarante)', () => {
  const f = generar349(base())
  const r = registros(f)
  it('cada registro mide 500 y acaba en CR LF; 1 + 3 registros', () => {
    expect(r).toHaveLength(4)
    r.forEach((x) => expect(x).toHaveLength(LONGITUD_349))
    expect(f.endsWith('\r\n')).toBe(true)
  })
  it('las posiciones, una a una', () => {
    const r1 = r[0]
    expect(en(r1, 1, 1)).toBe('1')
    expect(en(r1, 2, 4)).toBe('349')
    expect(en(r1, 5, 8)).toBe('2026')
    expect(en(r1, 9, 17)).toBe('00000000T')
    expect(en(r1, 18, 57)).toBe('PRUEBA INVENTADA ANA'.padEnd(40))
    expect(en(r1, 58, 58)).toBe(' ')
    expect(en(r1, 59, 67)).toBe('600000000')
    expect(en(r1, 68, 107)).toBe('CONTACTO DE PRUEBA'.padEnd(40))
    expect(en(r1, 108, 120)).toBe('3492026230001')
    expect(en(r1, 121, 122)).toBe('  ')
    expect(en(r1, 123, 135)).toBe('0'.repeat(13))
    expect(en(r1, 136, 137)).toBe('3T')
    expect(en(r1, 138, 146)).toBe('000000003')
    expect(en(r1, 147, 161)).toBe('000000000138212')   // 202,43 + 179,69 + 1000 = 1.382,12 €
    expect(en(r1, 162, 170)).toBe('000000000')
    expect(en(r1, 171, 185)).toBe('0'.repeat(15))
    expect(en(r1, 186, 186)).toBe(' ')
    expect(en(r1, 187, 500).trim()).toBe('')
  })
  it('el registro de operador: país, número a la izquierda, nombre, clave y base', () => {
    const o = r[1]
    expect(en(o, 1, 4)).toBe('2349')
    expect(en(o, 5, 8)).toBe('2026')
    expect(en(o, 9, 17)).toBe('00000000T')
    expect(en(o, 18, 75).trim()).toBe('')
    expect(en(o, 76, 77)).toBe('FR')
    expect(en(o, 78, 92)).toBe('00000000001'.padEnd(15))
    expect(en(o, 93, 132)).toBe('OPERADOR INVENTADO SAS'.padEnd(40))
    expect(en(o, 133, 133)).toBe('I')
    expect(en(o, 134, 146)).toBe('0000000020243')
    expect(en(o, 147, 500).trim()).toBe('')
  })
  it('Grecia va como EL, la Ñ se queda y la clave A sale tal cual', () => {
    const o = r[3]
    expect(en(o, 76, 77)).toBe('EL')
    expect(en(o, 93, 132).trim()).toBe('OPERADOR INVENTADO ÑANDU')
    expect(en(o, 133, 133)).toBe('A')
    expect(en(o, 134, 146)).toBe('0000000100000')
  })
})

describe('las rectificaciones', () => {
  const d = base({
    operadores: [base().operadores[0]],
    rectificaciones: [{ pais: 'FR', numero: '00000000001', nombre: 'Operador Inventado SAS', clave: 'I', ejercicio: 2026, periodo: '2T', baseRectificada: 150.5, baseAnterior: 213.22 }],
  })
  const f = generar349(d)
  const r = registros(f)
  it('registro de rectificación: 1–133 como el operador, 147–178 con lo corregido', () => {
    const x = r[2]
    expect(en(x, 1, 133)).toBe(r[1].slice(0, 133))
    expect(en(x, 134, 146).trim()).toBe('')
    expect(en(x, 147, 150)).toBe('2026')
    expect(en(x, 151, 152)).toBe('2T')
    expect(en(x, 153, 165)).toBe('0000000015050')
    expect(en(x, 166, 178)).toBe('0000000021322')
    expect(en(x, 179, 500).trim()).toBe('')
  })
  it('el registro 1 cuenta la rectificación y suma la base rectificada', () => {
    expect(en(r[0], 162, 170)).toBe('000000001')
    expect(en(r[0], 171, 185)).toBe('000000000015050')
  })
  it('la relectura da los totales', () => {
    const c = comprobar349(f, d)
    expect(c.ok).toBe(true)
    expect(c).toMatchObject({ operadores: 1, rectificaciones: 1, total: 202.43, totalRectificado: 150.5 })
  })
})

describe('lo que no vale', () => {
  it('importes negativos, país de fuera, clave rara y fichero vacío', () => {
    expect(() => generar349(base({ operadores: [{ ...base().operadores[0], base: -1 }] }))).toThrow(FicheroNoVale349)
    expect(validarEntrada349(base({ operadores: [{ ...base().operadores[0], pais: 'US' }] })).join(' ')).toContain('no es un Estado miembro')
    expect(validarEntrada349(base({ operadores: [{ ...base().operadores[0], pais: 'GR' }] })).join(' ')).toContain('Grecia es EL')
    expect(validarEntrada349(base({ operadores: [{ ...base().operadores[0], clave: 'X' as 'A' }] })).join(' ')).toContain('ni la S')
    expect(validarEntrada349(base({ operadores: [], rectificaciones: [] })).join(' ')).toContain('nada que presentar')
    expect(validarEntrada349(base({ numero: '123' })).join(' ')).toContain('349')
    expect(validarEntrada349(base({ periodo: '5T' })).join(' ')).toContain('no es un trimestre')
  })
  it('un nombre largo se corta a 40 y un mes también es periodo', () => {
    const largo = 'O'.repeat(60)
    const f = generar349(base({ periodo: '07', operadores: [{ ...base().operadores[0], nombre: largo }] }))
    expect(en(registros(f)[1], 93, 132)).toBe('O'.repeat(40))
    expect(en(registros(f)[0], 136, 137)).toBe('07')
  })
  it('la relectura se queja de un fichero tocado', () => {
    const f = generar349(base())
    const r = registros(f)
    r[0] = r[0].slice(0, 137) + '000000009' + r[0].slice(146)   // dice 9 operadores
    expect(comprobar349(r.map((x) => x + SALTO).join('')).fallos.join(' ')).toContain('dice 9 operadores')
    expect(comprobar349(f.replace(/\r\n/g, '\n')).ok).toBe(false)
  })
  it('UEV2: las ventas van con la clave E o S en la posición 133', () => {
    const ventas = [
      { pais: 'DE', numero: '000000001', nombre: 'Cliente Inventado GmbH', clave: 'S' as const, base: 450 },
      { pais: 'FR', numero: '00000000001', nombre: 'Cliente Inventado SAS', clave: 'E' as const, base: 300 },
    ]
    expect(validarEntrada349(base({ operadores: ventas }))).toEqual([])
    const r = registros(generar349(base({ operadores: ventas })))
    expect(en(r[1], 133, 133)).toBe('S')
    expect(en(r[2], 133, 133)).toBe('E')
    expect(comprobar349(generar349(base({ operadores: ventas }))).ok).toBe(true)
  })
  it('un operador repetido con la misma clave no pasa', () => {
    const o = base().operadores[0]
    expect(() => generar349(base({ operadores: [o, o] }))).toThrow(/repite el operador/)
  })
})
