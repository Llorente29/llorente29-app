// M130d · El PDF oficial de un modelo presentado: nombre, ruta y cuándo vale (solo el subido después de presentar).
import { describe, expect, it } from 'vitest'
import { documentoVigente, nombrePdfModelo, rutaPdfModelo } from '@/modules/conta/services/modelo130Service'

const base = { estado: 'presentado', presentado_en: '2026-10-09T10:00:00Z', documento_ruta: 'a/modelos/c/130-2026-3-abcd.pdf', documento_nombre: 'justificante.pdf', documento_bytes: 1234, documento_subido_en: '2026-12-16T09:00:00Z', documento_subido_por_nombre: 'Julio' }

describe('PDF oficial del modelo presentado', () => {
  it('el nombre pasa la comprobación de la base', () => {
    for (const n of ['DIEZ_1_1000_130_2026_03.pdf', 'Justificante ñandú (1).PDF', 'ñ.pdf', '.pdf', '']) expect(nombrePdfModelo(n)).toMatch(/^[A-Za-z0-9._-]{1,120}\.pdf$/)
    expect(nombrePdfModelo('Justificante ñandú (1).PDF')).toBe('Justificante_nandu_1.pdf')
  })
  it('la ruta lleva cuenta, empresa, modelo, año, trimestre y huella', () => {
    expect(rutaPdfModelo('A', 'C', '130', 2026, 3, 'ff00')).toBe('A/modelos/C/130-2026-3-ff00.pdf')
  })
  it('vale el subido después de presentar', () => {
    expect(documentoVigente(base)).toMatchObject({ ruta: base.documento_ruta, nombre: 'justificante.pdf', bytes: 1234, subidoPor: 'Julio' })
  })
  it('no vale el anterior a una nueva presentación, ni sin presentar, ni sin ruta', () => {
    expect(documentoVigente({ ...base, presentado_en: '2026-12-17T00:00:00Z' })).toBeNull()
    expect(documentoVigente({ ...base, estado: 'revisado' })).toBeNull()
    expect(documentoVigente({ ...base, documento_ruta: null })).toBeNull()
  })
})
