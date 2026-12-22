// 349a1 · Operaciones con la UE: lo que no es pantalla (src/modules/conta/impuestos/ue349.ts).
import { describe, expect, it } from 'vitest'
import {
  cabecera349, claveEnPalabras349, mensajeCalculado349, ordenarLineas349, origenDeClave349, periodoEnPalabras, plazoPorDefecto349, porQueNoFichero349, sePuedePresentar349,
  type Calculo349, type Linea349,
} from '@/modules/conta/impuestos/ue349'

const calculo = (o: Partial<Calculo349> = {}): Calculo349 => ({
  declaracion: 'd', ejercicio: 2026, periodo: '3T', operadores: 2, rectificaciones: 0, casillas: { '01': 2, '02': 382.12 }, cuadra_con_303: true, errores: 0, avisos: 0, ...o,
})

describe('plazo y cabecera', () => {
  it('el 20 del mes siguiente, el 4T el 30 de enero', () => {
    expect(plazoPorDefecto349(2026, '1T')).toBe('2026-04-20')
    expect(plazoPorDefecto349(2026, '3T')).toBe('2026-10-20')
    expect(plazoPorDefecto349(2026, '4T')).toBe('2027-01-30')
    expect(plazoPorDefecto349(2026, '12')).toBe('2027-01-20')
    expect(plazoPorDefecto349(2026, '02')).toBe('2026-03-20')
  })
  it('la cabecera dice el periodo y cuándo vence', () => {
    expect(cabecera349(2026, '3T', '2026-10-20')).toBe('Operaciones con la UE · 3T 2026 · vence el 20/10/2026')
    expect(cabecera349(2027, '03', '2027-04-20')).toBe('Operaciones con la UE · marzo 2027 · vence el 20/04/2027')
    expect(periodoEnPalabras('2T')).toBe('2T')
  })
})

describe('claves', () => {
  it('en palabras y de dónde salen', () => {
    expect(claveEnPalabras349('I')).toBe('Servicios que te prestan (I)')
    expect(claveEnPalabras349('A')).toBe('Bienes que compras (A)')
    expect(claveEnPalabras349(null)).toContain('Sin decir')
    expect(claveEnPalabras349('E')).toBe('Bienes que vendes (E)')
    expect(claveEnPalabras349('S')).toBe('Servicios que prestas (S)')
    expect(origenDeClave349('actividad')).toBe('por la actividad (epígrafe)')
    expect(origenDeClave349('marcada')).toBe('la marcaste tú')
    expect(origenDeClave349(null)).toBeNull()
  })
})

describe('orden de las líneas', () => {
  it('operadores por país y NIF, rectificaciones por periodo corregido', () => {
    const l: Linea349[] = [
      { tipo: 'rectificacion', pais: 'FR', nif: 'FR1', nombre: 'a', clave: 'I', ejercicio_orig: 2026, periodo_orig: '2T', base_anterior: 10, base: 5, documentos: 1 },
      { tipo: 'operador', pais: 'FR', nif: 'FR9', numero: '9', nombre: 'b', clave: 'I', base: 1, documentos: 1 },
      { tipo: 'operador', pais: 'DE', nif: 'DE1', numero: '1', nombre: 'c', clave: 'I', base: 2, documentos: 1 },
      { tipo: 'operador', pais: null, nif: null, numero: null, nombre: 'sin', clave: null, base: 3, documentos: 1 },
      { tipo: 'rectificacion', pais: 'FR', nif: 'FR1', nombre: 'a', clave: 'I', ejercicio_orig: 2026, periodo_orig: '1T', base_anterior: 10, base: 5, documentos: 1 },
    ]
    const o = ordenarLineas349(l)
    expect(o.operadores.map((x) => x.nombre)).toEqual(['c', 'b', 'sin'])
    expect(o.rectificaciones.map((x) => x.periodo_orig)).toEqual(['1T', '2T'])
  })
})

describe('el mensaje de Calcular (regla 8)', () => {
  it('con su cifra y diciendo que cuadra', () => {
    expect(mensajeCalculado349(calculo())).toBe('Calculado: 2 operadores, 382,12 €. Cuadra con la [10] del 303.')
  })
  it('singular, rectificaciones y errores', () => {
    const m = mensajeCalculado349(calculo({ operadores: 1, rectificaciones: 2, errores: 1, casillas: { '02': 210.83 } }))
    expect(m).toContain('1 operador, 210,83 € y 2 rectificaciones')
    expect(m).toContain('1 cosa por arreglar')
  })
  it('si no cuadra, lo dice', () => {
    expect(mensajeCalculado349(calculo({ cuadra_con_303: false, errores: 1 }))).toContain('No cuadra con la [10] del 303')
  })
  it('sin operaciones, no hay 349', () => {
    expect(mensajeCalculado349(calculo({ operadores: 0, casillas: {} }))).toContain('no hay 349 que presentar')
  })
  it('solo se presenta sin errores', () => {
    expect(sePuedePresentar349({ errores: 0 })).toBe(true)
    expect(sePuedePresentar349({ errores: 2 })).toBe(false)
    expect(sePuedePresentar349(null)).toBe(false)
  })
})

describe('349a2 · por qué no se baja el fichero', () => {
  const ok = { clave: 'eu_349_vs_303', resultado: 'ok' as const, aceptado: false }
  const sin = { clave: 'eu_349_correction', resultado: 'warning' as const, aceptado: false }
  const d = { estado: 'draft', calculado: true }
  it('sin calcular, sin operaciones y con errores no', () => {
    expect(porQueNoFichero349(null, null, true)).toBe('Primero hay que calcularlo.')
    expect(porQueNoFichero349(d, [ok], false)).toContain('no tiene operaciones')
    expect(porQueNoFichero349(d, [{ ...ok, resultado: 'error' }], true)).toContain('falta resolver una cosa')
  })
  it('un abono sin su factura pide la confirmación guardada, antes que otro aviso', () => {
    const otro = { clave: 'eu_349_roi', resultado: 'warning' as const, aceptado: false }
    expect(porQueNoFichero349(d, [sin, otro], true)).toContain('abonos sin la factura')
    expect(porQueNoFichero349(d, [{ ...sin, aceptado: true }, otro], true)).toContain('el aviso')
    expect(porQueNoFichero349(d, [{ ...sin, aceptado: true }, { ...otro, aceptado: true }], true)).toBeNull()
  })
  it('un presentado no pide nada', () => {
    expect(porQueNoFichero349({ estado: 'filed', calculado: true }, [sin], true)).toBeNull()
  })
})
