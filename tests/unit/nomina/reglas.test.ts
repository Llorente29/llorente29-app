// NOM1a · El lector de tipos y topes: el valor del día, lo que falta se dice, y lo que no está publicado hace la nómina provisional.
import { describe, it, expect } from 'vitest'
import { LectorReglas, decirQueFalta, enCentesimas, type FilaRegla } from '../../../supabase/functions/_shared/nomina/reglas'

const fila = (clave: string, valor: number | string, extra: Partial<FilaRegla> = {}): FilaRegla => ({
  clave, valor, ambito: {}, unidad: 'pct', desde: '2026-01-01', hasta: '2026-12-31', norma: 'Orden de prueba', articulo: 'art. 1', enlace: null, estado: 'publicado', ...extra,
})
const accidente = (cnae: string, it: number, ims: number, extra: Partial<FilaRegla> = {}, version = '2025'): FilaRegla[] => [
  fila('accidentes', it, { ambito: { contingencia: 'incapacidad_temporal', cnae, cnae_version: version }, hasta: null, ...extra }),
  fila('accidentes', ims, { ambito: { cnae_version: version, cnae, contingencia: 'invalidez_y_muerte' }, hasta: null, ...extra }),
]
const COMUNES = { paga: 'trabajador' }

describe('el valor es el del día que se calcula', () => {
  const filas = [
    fila('equidad', 0.15, { ambito: COMUNES }),
    fila('equidad', 0.17, { ambito: COMUNES, desde: '2027-01-01', hasta: '2027-12-31' }),
  ]
  it('el 31 de diciembre vale el de 2026 y el 1 de enero el de 2027', () => {
    expect(new LectorReglas(filas, '2026-12-31').tipo('equidad', COMUNES)).toBe(15)
    expect(new LectorReglas(filas, '2027-01-01').tipo('equidad', COMUNES)).toBe(17)
  })
  it('en 2028 no hay valor: ni cero ni el del año pasado', () => {
    const l = new LectorReglas(filas, '2028-01-31')
    expect(l.tipo('equidad', COMUNES)).toBeNull()
    expect(l.faltan).toEqual([{ clave: 'equidad', ambito: COMUNES }])
  })
  it('dos valores para el mismo día es un error, no una elección', () => {
    expect(() => new LectorReglas([...filas, fila('equidad', 0.2, { ambito: COMUNES, hasta: null })], '2026-06-30')).toThrow('dos valores')
  })
  it('una fecha mal escrita no se interpreta', () => {
    expect(() => new LectorReglas(filas, '2026-6-1')).toThrow('Fecha no válida')
  })
})

describe('lo que falta y lo que no está publicado', () => {
  const filas = [
    fila('comunes', '4.70', { ambito: COMUNES }),
    fila('tope_max_mes', 5341.2, { unidad: 'eur_mes', estado: 'proyecto' }),
    fila('base_min_hora', 9.04, { unidad: 'eur_hora', ambito: { grupo: 4 }, estado: 'sin_contrastar' }),
  ]
  it('solo es provisional si usa algo sin publicar', () => {
    const l = new LectorReglas(filas, '2026-03-31')
    expect(l.tipo('comunes', COMUNES)).toBe(470)
    expect(l.provisional).toBe(false)
    expect(l.centimos('tope_max_mes')).toBe(534120)
    expect(l.provisional).toBe(true)
    expect(l.sinPublicar.map((f) => f.clave)).toEqual(['tope_max_mes'])
    l.centimos('base_min_hora', { grupo: 4 })
    expect(l.sinPublicar).toHaveLength(2)
  })
  it('pedir dos veces lo mismo no lo apunta dos veces', () => {
    const l = new LectorReglas(filas, '2026-03-31')
    l.tipo('formacion', COMUNES); l.tipo('formacion', COMUNES); l.tipo('comunes', COMUNES); l.tipo('comunes', COMUNES)
    expect(l.faltan).toHaveLength(1)
    expect(l.usadas).toHaveLength(1)
  })
  it('lo dice en claro', () => {
    expect(decirQueFalta({ clave: 'base_min_mes', ambito: { grupo: 4 } }, '2028-01-31')).toBe('Falta la base mínima (grupo 4) del 31/01/2028.')
    expect(decirQueFalta({ clave: 'comunes', ambito: { paga: 'empresa' } }, '2028-01-31')).toBe('Falta el tipo de contingencias comunes (parte de la empresa) del 31/01/2028.')
    expect(decirQueFalta({ clave: 'tope_max_mes', ambito: {} }, '2028-01-31')).toBe('Falta el tope máximo de cotización del 31/01/2028.')
  })
  it('confundir euros con tipos es un error', () => {
    const l = new LectorReglas(filas, '2026-03-31')
    expect(() => l.tipo('tope_max_mes')).toThrow('eur_mes')
    expect(() => l.centimos('comunes', COMUNES)).toThrow('pct')
  })
})

describe('accidentes de trabajo', () => {
  const filas = [
    ...accidente('10', 1.6, 1.6), ...accidente('107', 1.05, 0.9), ...accidente('56', 0.8, 0.7), ...accidente('56', 0.85, 0.7, { desde: '2023-01-01', hasta: '2025-12-31' }, '2009'),
    fila('accidentes', 2.1, { ambito: { cnae_version: '2025', ocupacion: 'g', contingencia: 'incapacidad_temporal' }, hasta: null }),
    fila('accidentes', 1.5, { ambito: { cnae_version: '2025', ocupacion: 'g', contingencia: 'invalidez_y_muerte' }, hasta: null }),
    ...accidente('52', 1.8, 1.5),
    fila('accidentes', 3.35, { ambito: { cnae_version: '2025', cnae: '52', trabajo: 'x', contingencia: 'incapacidad_temporal' }, hasta: null }),
    fila('accidentes', 3.35, { ambito: { cnae_version: '2025', cnae: '52', trabajo: 'x', contingencia: 'invalidez_y_muerte' }, hasta: null }),
  ]
  const en = (fecha = '2026-05-31') => new LectorReglas(filas, fecha)
  it('vale el código más largo que encaja', () => {
    expect(en().accidentes({ cnae: '10.71' })).toEqual({ incapacidadTemporal: 105, invalidezYMuerte: 90 })
    expect(en().accidentes({ cnae: '1082' })).toEqual({ incapacidadTemporal: 160, invalidezYMuerte: 160 })
    expect(en().accidentes({ cnae: '5610' })).toEqual({ incapacidadTemporal: 80, invalidezYMuerte: 70 })
  })
  it('la ocupación manda sobre la actividad, y el trabajo concreto sobre la general', () => {
    expect(en().accidentes({ cnae: '5610', ocupacion: 'G' })).toEqual({ incapacidadTemporal: 210, invalidezYMuerte: 150 })
    expect(en().accidentes({ cnae: '5224', trabajo: 'x' })).toEqual({ incapacidadTemporal: 335, invalidezYMuerte: 335 })
  })
  it('hasta 2025 usa la clasificación de actividades de entonces', () => {
    expect(en('2025-12-31').accidentes({ cnae: '5610' })?.incapacidadTemporal).toBe(85)
    expect(en('2026-01-01').accidentes({ cnae: '5610' })?.incapacidadTemporal).toBe(80)
  })
  it('sin actividad, o con una que no está, no se inventa', () => {
    for (const cnae of [null, '', '9', '4711']) {
      const l = en()
      expect(l.accidentes({ cnae })).toBeNull()
      expect(l.faltan.length).toBeGreaterThan(0)
    }
    const l = en(); l.accidentes({ cnae: '4711' })
    expect(decirQueFalta(l.faltan[0], l.fecha)).toBe('Falta el tipo de accidentes de trabajo (actividad 4711, incapacidad temporal) del 31/05/2026.')
  })
})

describe('los decimales', () => {
  it('pasan a centésimas exactas', () => {
    expect(enCentesimas(4.7)).toBe(470)
    expect(enCentesimas('5101.20')).toBe(510120)
    expect(enCentesimas('5101.2000')).toBe(510120)
    expect(enCentesimas(0.29)).toBe(29)
    expect(enCentesimas(18004)).toBe(1800400)
  })
  it('lo que no es un importe de dos decimales, no', () => {
    for (const v of ['1.235', '-1', '', '1,20', 'NaN']) expect(() => enCentesimas(v)).toThrow('no válido')
  })
})
