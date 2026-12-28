// tests/unit/modules/conta/d1piel/marco.test.tsx
//
// D3 · Las iniciales de la persona.

import { describe, expect, it } from 'vitest'
import { iniciales } from '@/modules/conta/piel/marco'

describe('D3 · lo que se calcula', () => {
  it('las iniciales: la primera letra de las dos primeras palabras', () => {
    expect(iniciales('Julio Gª Colón')).toBe('JG')
    expect(iniciales('ana')).toBe('A')
    expect(iniciales('  ')).toBe('')
    expect(iniciales(null)).toBe('')
    expect(iniciales('Tú')).toBe('T')
  })
})
