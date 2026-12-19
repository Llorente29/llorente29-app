// ANU1d · El fichero del 347, contra el diseño de la orden (docs/conta/fuentes/textos/orden-modelo-347.txt).
//
// Todo INVENTADO (T11): NIF de prueba, nombres de prueba. Las posiciones que se comprueban a mano salen
// del texto de la orden (regla 31: la prueba no es un espejo del generador).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  CAMPOS_1, CAMPOS_2, comprobar347, FicheroNoVale347, generar347, LONGITUD_347, SALTO, validarEntrada347, type Datos347,
} from '../../../supabase/functions/_shared/impuestos/modelo347'

const ORDEN = readFileSync('docs/conta/fuentes/textos/orden-modelo-347.txt', 'utf8')
const base = (o: Partial<Datos347> = {}): Datos347 => ({
  ejercicio: 2026, nif: '00000000T', nombre: 'PRUEBA INVENTADA ANA', numero: '3472026000001',
  contacto: { telefono: '600000000', nombre: 'CONTACTO DE PRUEBA' },
  declarados: [
    { nif: 'B00000000', nombre: 'Proveedor de Prueba SL', provincia: '28', clave: 'A', importe: 4000.5, t1: 1000.5, t2: 1000, t3: 1000, t4: 1000 },
    { nif: '00000001R', nombre: 'Cliente Prueba Ñoño', provincia: '08', clave: 'B', importe: 9000, t1: 2000, t2: 2000, t3: 2500, t4: 2500, metalico: 6500 },
    { nif: 'B00000026', nombre: 'Casero de Prueba SL', provincia: '28', clave: 'A', importe: 12000, t1: 3000, t2: 3000, t3: 3000, t4: 3000, arrendamiento: true },
  ],
  ...o,
})
const registros = (f: string) => f.split(SALTO).slice(0, -1)
const en = (reg: string, desde: number, hasta: number) => reg.slice(desde - 1, hasta)

describe('el diseño está donde lo dice la orden', () => {
  it('cada campo con posiciones nombradas en la orden coincide con el diseño', () => {
    // Posiciones que el texto de la orden da explícitamente («NNN-MMM» o «NNN SIGNO»).
    for (const t of ['59-67 TELÉFONO', '68-107 APELLIDOS Y NOMBRE', '146-160 IMPORTE', '171-185 IMPORTE', '84-98 IMPORTE', '137-151 IMPORTE',
      '169-183 IMPORTE', '201-215 IMPORTE', '233-247 IMPORTE', '266-280 Número', '285-299 IMPORTE', '117-131 IMPORTE', '153-167 IMPORTE',
      '185-199 IMPORTE', '217-231 IMPORTE', '249-263 IMPORTE']) expect(ORDEN, t).toContain(t)
    const pos = (cs: readonly { nombre: string; desde: number; hasta: number }[], n: string) => { const f = cs.find((x) => x.nombre === n)!; return [f.desde, f.hasta] }
    expect(pos(CAMPOS_1, 'telefono')).toEqual([59, 67])
    expect(pos(CAMPOS_1, 'contacto')).toEqual([68, 107])
    expect(pos(CAMPOS_1, 'importe')).toEqual([146, 160])
    expect(pos(CAMPOS_1, 'importeArrendamientos')).toEqual([171, 185])
    expect(pos(CAMPOS_1, 'sello')).toEqual([488, 500])
    expect(pos(CAMPOS_2, 'importe')).toEqual([84, 98])
    expect(pos(CAMPOS_2, 't1')).toEqual([137, 151])
    expect(pos(CAMPOS_2, 't2')).toEqual([169, 183])
    expect(pos(CAMPOS_2, 't3')).toEqual([201, 215])
    expect(pos(CAMPOS_2, 't4')).toEqual([233, 247])
    expect(pos(CAMPOS_2, 'nifComunitario')).toEqual([266, 280])
    expect(pos(CAMPOS_2, 'importeCriterioCaja')).toEqual([285, 299])
  })
  it('los campos de cada registro van seguidos, sin huecos, hasta la 500', () => {
    for (const cs of [CAMPOS_1, CAMPOS_2]) {
      expect(cs[0].desde).toBe(1)
      for (let i = 1; i < cs.length; i++) expect(cs[i].desde, cs[i].nombre).toBe(cs[i - 1].hasta + 1)
      expect(cs[cs.length - 1].hasta).toBe(LONGITUD_347)
    }
  })
})

describe('el fichero', () => {
  const f = generar347(base())
  const [r1, ...r2] = registros(f)

  it('un registro 1 y uno 2 por declarado, de 500, con CR LF', () => {
    expect(r2).toHaveLength(3)
    for (const r of [r1, ...r2]) expect(r).toHaveLength(500)
    expect(f.endsWith(SALTO)).toBe(true)
  })
  it('registro 1: modelo, año, NIF a la derecha, soporte, teléfono y número', () => {
    expect(en(r1, 1, 8)).toBe('13472026')
    expect(en(r1, 9, 17)).toBe('00000000T')
    expect(en(r1, 18, 57)).toBe('PRUEBA INVENTADA ANA'.padEnd(40))
    expect(en(r1, 58, 58)).toBe('T')
    expect(en(r1, 59, 67)).toBe('600000000')
    expect(en(r1, 108, 120)).toBe('3472026000001')
    expect(en(r1, 121, 122)).toBe('  ')
    expect(en(r1, 123, 135)).toBe('0'.repeat(13))
  })
  it('registro 1: 3 declarados y la suma de sus importes (4.000,50 + 9.000 + 12.000)', () => {
    expect(en(r1, 136, 144)).toBe('000000003')
    expect(en(r1, 145, 145)).toBe(' ')
    expect(en(r1, 146, 160)).toBe('000000002500050')
    expect(en(r1, 161, 169)).toBe('000000000')
    expect(en(r1, 488, 500)).toBe(' '.repeat(13))
  })
  it('registro 2 de compras: clave A, provincia, importe y trimestres', () => {
    const r = r2[0]
    expect(en(r, 1, 4)).toBe('2347')
    expect(en(r, 5, 8)).toBe('2026')
    expect(en(r, 9, 26)).toBe('00000000T' + 'B00000000')
    expect(en(r, 27, 35)).toBe(' '.repeat(9))
    expect(en(r, 36, 75)).toBe('PROVEEDOR DE PRUEBA SL'.padEnd(40))
    expect(en(r, 76, 82)).toBe('D28   A')
    expect(en(r, 83, 98)).toBe(' 000000000400050')
    expect(en(r, 99, 100)).toBe('  ')
    expect(en(r, 101, 115)).toBe('0'.repeat(15))
    expect(en(r, 136, 151)).toBe(' 000000000100050')
    expect(en(r, 168, 183)).toBe(' 000000000100000')
    expect(en(r, 232, 247)).toBe(' 000000000100000')
    expect(en(r, 264, 283)).toBe(' '.repeat(20))
    expect(en(r, 285, 299)).toBe('0'.repeat(15))
    expect(en(r, 300, 500)).toBe(' '.repeat(201))
  })
  it('un cliente con metálico: clave B, la Ñ se queda y el ejercicio del metálico', () => {
    const r = r2[1]
    expect(en(r, 18, 26)).toBe('00000001R')
    expect(en(r, 36, 75)).toBe('CLIENTE PRUEBA ÑOÑO'.padEnd(40))
    expect(en(r, 76, 82)).toBe('D08   B')
    expect(en(r, 101, 115)).toBe('000000000650000')
    expect(en(r, 132, 135)).toBe('2026')
  })
  it('el tercero con contrato de local: la X del alquiler en la 100', () => {
    const r = r2[2]
    expect(en(r, 99, 100)).toBe(' X')
    expect(en(r, 83, 98)).toBe(' 000000001200000')
  })
  it('lo relee y cuadra', () => {
    const c = comprobar347(f, base())
    expect(c.fallos).toEqual([])
    expect(c.declarados).toBe(3)
    expect(c.total).toBe(25000.5)
  })
})

describe('lo que no vale se dice', () => {
  const sin = (o: Partial<Datos347>) => validarEntrada347(base(o)).join(' ')
  it('NIF, provincia, clave, trimestres, número y ejercicio', () => {
    const d = base().declarados
    expect(sin({ declarados: [{ ...d[0], nif: 'B00000099' }] })).toMatch(/NIF/)
    expect(sin({ declarados: [{ ...d[0], provincia: '' }] })).toMatch(/provincia/)
    expect(sin({ declarados: [{ ...d[0], provincia: '99' }] })).toMatch(/provincia/)
    expect(sin({ declarados: [{ ...d[0], t1: 1 }] })).toMatch(/trimestres/)
    expect(sin({ declarados: [{ ...d[0], metalico: 7000 }] })).toMatch(/metálico/)
    expect(sin({ numero: '12' })).toMatch(/347/)
    expect(sin({ ejercicio: 2024 })).toMatch(/2025/)
    expect(() => generar347(base({ ejercicio: 2024 }))).toThrow(FicheroNoVale347)
  })
  it('un importe negativo lleva su N y suma con signo', () => {
    const d = base().declarados[0]
    const f = generar347(base({ declarados: [{ ...d, importe: -4000, t1: -1000, t2: -1000, t3: -1000, t4: -1000 }] }))
    const [r1, r2] = registros(f)
    expect(en(r2, 83, 98)).toBe('N000000000400000')
    expect(en(r1, 145, 160)).toBe('N000000000400000')
    expect(comprobar347(f).ok).toBe(true)
  })
  it('un fichero tocado a mano no pasa', () => {
    const f = generar347(base())
    expect(comprobar347(f.replace('000000003', '000000002')).ok).toBe(false)
    expect(comprobar347(f.replace(/\r\n$/, '')).ok).toBe(false)
    const lineas = f.split(SALTO)
    lineas[1] = lineas[1].slice(0, 499)
    expect(comprobar347(lineas.join(SALTO)).ok).toBe(false)
    expect(comprobar347(f, { ejercicio: 2027, nif: '00000000T' }).ok).toBe(false)
  })
})
