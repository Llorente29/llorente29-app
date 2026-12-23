// tests/unit/modules/conta/movil/movil.test.ts
//
// Sumied (21/12) · Hoy y la Bandeja en el móvil: cuándo salen (movil/interruptor.ts) y que la ruta del Inicio y la Bandeja
// los llevan, sin quitar lo de siempre.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { conSumiedMovil } from '@/modules/conta/movil/interruptor'

const base = { barra: false, cinta: false, movil: true, pedida: null }

describe('conSumiedMovil', () => {
  it('sin barra ni cinta, el móvil de siempre', () => {
    expect(conSumiedMovil(base)).toBe(false)
  })
  it('con la barra o con la cinta, en el móvil, Hoy y la Bandeja de móvil', () => {
    expect(conSumiedMovil({ ...base, barra: true })).toBe(true)
    expect(conSumiedMovil({ ...base, cinta: true })).toBe(true)
  })
  it('en el ordenador, nunca (allí mandan la barra y la cinta)', () => {
    expect(conSumiedMovil({ ...base, barra: true, cinta: true, movil: false })).toBe(false)
  })
  it('mientras no se sabe (null), lo de siempre', () => {
    expect(conSumiedMovil({ ...base, barra: null, cinta: null })).toBe(false)
  })
  it('con ?piel=siempre, lo de siempre para comparar', () => {
    expect(conSumiedMovil({ ...base, barra: true, pedida: 'siempre' })).toBe(false)
  })
})

describe('las rutas', () => {
  const modulo = readFileSync('src/modules/conta/module.tsx', 'utf8')
  const bandeja = readFileSync('src/modules/conta/bandeja/BandejaPage.tsx', 'utf8')
  it('el Inicio lleva Hoy de móvil por delante y el de siempre dentro', () => {
    expect(modulo).toContain("<SegunMovil movil={enMarco(<FichasMovil><HoyMovil /></FichasMovil>, '¿Cuánto llevo gastado en luz?')}>{enMarco(<SegunCinta hoy={<InicioPage />}")
  })
  it('la Bandeja se abre en el móvil antes de mandar a la puerta', () => {
    const i = bandeja.indexOf('if (movil) return')
    const j = bandeja.indexOf("if (piel !== 'barra' && cinta !== 'cinta') return <CuandoSeSepaLaPiel><Navigate")
    expect(i).toBeGreaterThan(0)
    expect(j).toBeGreaterThan(i)
  })
  it('Hoy de móvil tiene su botón a la Bandeja (regla 50)', () => {
    expect(readFileSync('src/modules/conta/hoy/HoyMovil.tsx', 'utf8')).toMatch(/to=\{rutaBandeja\(\)\}/)
  })
})
