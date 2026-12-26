// tests/unit/modules/conta/movil/movil.test.ts
//
// Sumied (21/12) · Hoy y la Bandeja en el móvil: que la ruta del Inicio y la Bandeja
// los llevan (cuándo salen: movil/interruptor.ts), sin quitar lo de siempre.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('las rutas', () => {
  const modulo = readFileSync('src/modules/conta/module.tsx', 'utf8')
  const bandeja = readFileSync('src/modules/conta/bandeja/BandejaPage.tsx', 'utf8')
  it('el Inicio lleva Hoy de móvil por delante y el de siempre dentro', () => {
    expect(modulo).toContain("<SegunMovil movil={enMarco(<FichasMovil><HoyMovil /></FichasMovil>, '¿Cuánto llevo gastado en luz?')}>{enMarco(<SegunCinta hoy={<InicioPage />}")
  })
  it('la Bandeja se abre en el móvil antes de mandar a la puerta', () => {
    const i = bandeja.indexOf('if (movil) return')
    const j = bandeja.indexOf("if (cinta !== 'cinta') return <CuandoSeSepaLaPiel><Navigate")
    expect(i).toBeGreaterThan(0)
    expect(j).toBeGreaterThan(i)
  })
  it('Hoy de móvil tiene su botón a la Bandeja (regla 50)', () => {
    expect(readFileSync('src/modules/conta/hoy/HoyMovil.tsx', 'utf8')).toMatch(/to=\{rutaBandeja\(\)\}/)
  })
})
