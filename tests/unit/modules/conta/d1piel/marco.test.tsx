// tests/unit/modules/conta/d1piel/marco.test.tsx
//
// D3 · Lo que se calcula para las cabeceras de las fichas y la persona: las iniciales y la etiqueta de la recibida.

import { describe, expect, it } from 'vitest'
import { estadoDeLaRecibida, iniciales } from '@/modules/conta/piel/marco'

describe('D3 · lo que se calcula', () => {
  it('las iniciales: la primera letra de las dos primeras palabras', () => {
    expect(iniciales('Julio Gª Colón')).toBe('JG')
    expect(iniciales('ana')).toBe('A')
    expect(iniciales('  ')).toBe('')
    expect(iniciales(null)).toBe('')
    expect(iniciales('Tú')).toBe('T')
  })
  it('la etiqueta de la recibida', () => {
    expect(estadoDeLaRecibida({ aMano: false, cargada: true, modo: 'escribir', leida: true })).toEqual({ texto: 'Leída por Sumied · revisar', tono: 'leida' })
    expect(estadoDeLaRecibida({ aMano: true, cargada: false, modo: 'escribir', leida: false })).toEqual({ texto: 'Nueva · a mano', tono: 'mano' })
    expect(estadoDeLaRecibida({ aMano: false, cargada: true, modo: 'escribir', leida: false })?.texto).toBe('Por revisar')
    expect(estadoDeLaRecibida({ aMano: false, cargada: true, modo: 'contabilizada', leida: true })?.texto).toBe('Contabilizada')
    expect(estadoDeLaRecibida({ aMano: false, cargada: true, modo: 'descartada', leida: true })?.texto).toBe('Descartada')
    expect(estadoDeLaRecibida({ aMano: false, cargada: false, modo: 'escribir', leida: false })).toBeNull()
  })
})
