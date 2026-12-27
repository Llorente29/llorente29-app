// ASP3a · La ficha tiene cuatro pestañas y las direcciones de las siete de antes siguen llevando a lo que tenían.
import { describe, expect, it } from 'vitest'
import { PESTANAS, pestanaDe } from '@/modules/conta/laboral/ficha/pestanas'

describe('pestañas de la ficha', () => {
  it('son Contrato, Persona, Nóminas y ausencias y Notas', () => {
    expect(PESTANAS.map((p) => p.texto)).toEqual(['Contrato', 'Persona', 'Nóminas y ausencias', 'Notas'])
  })
  it('sin pestaña o con una que no existe, Contrato', () => {
    expect(pestanaDe(null)).toBe('contrato')
    expect(pestanaDe('nada')).toBe('contrato')
  })
  it('las de ahora se abren tal cual', () => {
    for (const p of PESTANAS) expect(pestanaDe(p.id)).toBe(p.id)
  })
  it('las direcciones de antes llevan a donde ahora vive cada cosa', () => {
    expect(pestanaDe('resumen')).toBe('contrato')
    expect(pestanaDe('quien')).toBe('persona')
    expect(pestanaDe('irpf')).toBe('persona')
    expect(pestanaDe('historia')).toBe('persona')
    expect(pestanaDe('tiempo')).toBe('nominas')
  })
})
