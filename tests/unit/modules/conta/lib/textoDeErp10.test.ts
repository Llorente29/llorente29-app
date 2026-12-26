import { describe, expect, it } from 'vitest'
import { textoDeErp10 } from '@/modules/conta/lib/errorBase'

describe('textoDeErp10', () => {
  it('dice de quién es el fallo cuando ERP10 rechaza una lectura', () => {
    const t = textoDeErp10('ERP10 contesta 400 al leer /api/apuntes.')
    expect(t).toContain('error 400')
    expect(t).not.toContain('/api/')
  })
  it('deja igual lo que no tiene esa forma', () => {
    expect(textoDeErp10('Está tardando más de lo normal.')).toBe('Está tardando más de lo normal.')
  })
})
