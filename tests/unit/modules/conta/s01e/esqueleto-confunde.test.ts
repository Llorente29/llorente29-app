// tests/unit/modules/conta/s01e/esqueleto-confunde.test.ts
//
// S01e · Lo que confundía del esqueleto (auditoría, PR 3): el nivel salía suelto («Medio») junto al nombre.

import { describe, expect, it } from 'vitest'
import { NIVELES, fraseNivel } from '@/modules/conta/esqueleto/preferencias'

describe('el nivel, con lo que es', () => {
  it('«Nivel medio», no «Medio» suelto', () => {
    expect(NIVELES.map(fraseNivel)).toEqual(['Nivel sin experiencia', 'Nivel medio', 'Nivel experto'])
  })
})
