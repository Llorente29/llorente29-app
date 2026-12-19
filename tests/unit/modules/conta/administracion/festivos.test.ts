// T2 · J4 · La comunidad del despacho: lo que dice cada opción del selector. Datos inventados.
import { describe, it, expect } from 'vitest'
import { etiquetaComunidad } from '@/modules/conta/administracion/festivos'

describe('T2 · J4 · etiquetaComunidad', () => {
  it('con festivos cargados, dice los años', () => {
    expect(etiquetaComunidad({ codigo: 'ES-MD', nombre: 'Comunidad de Madrid', cargados: [2026, 2027] })).toBe('Comunidad de Madrid · festivos 2026 y 2027')
  })
  it('sin festivos cargados, lo dice antes de elegirla', () => {
    expect(etiquetaComunidad({ codigo: 'ES-GA', nombre: 'Galicia', cargados: [] })).toBe('Galicia · sin festivos cargados')
  })
})
