// R23f · «Dirección de las facturas» en palabras (g04/direccion.ts): completa, puesta por una persona, con la ciudad
// propuesta, sin ciudad y sin código postal. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { modeloDireccion } from '@/modules/conta/gestoria/g04/direccion'

const base = { calle: 'Calle Inventada 1', cp: '28051', provincia: null }

describe('R23f · la dirección de las facturas, en palabras', () => {
  it('completa: sale en sus facturas', () => {
    expect(modeloDireccion({ ...base, estado: 'completa', ciudad: 'Madrid' })).toMatchObject({ tono: 'bien', titulo: 'Sus facturas salen con esta dirección.', escribirCiudad: false })
  })
  it('puesta por una persona: dice quién y cuándo', () => {
    expect(modeloDireccion({ ...base, estado: 'confirmada', ciudad: 'Madrid', confirmada: { por: 'Persona de Prueba', cuando: '2026-11-30T10:00:00Z' } })?.texto)
      .toBe('La ciudad la puso Persona de Prueba el 30/11/2026.')
  })
  it('con propuesta: la pregunta, el porqué y que no sale hasta confirmarla', () => {
    const m = modeloDireccion({ ...base, estado: 'propuesta', ciudad: null, propuesta: { ciudad: 'Madrid', porque: 'El código postal 28051 es de Madrid' } })
    expect(m).toMatchObject({ tono: 'falta', titulo: 'Falta la ciudad. ¿Es Madrid?', propuesta: { ciudad: 'Madrid' }, escribirCiudad: true, ciudad: null })
    expect(m?.texto).toBe('El código postal 28051 es de Madrid. Sus facturas no salen hasta que lo confirmes.')
  })
  it('sin ciudad ni propuesta: se escribe; sin código postal: no', () => {
    expect(modeloDireccion({ ...base, estado: 'falta_ciudad', ciudad: null })).toMatchObject({ propuesta: null, escribirCiudad: true })
    expect(modeloDireccion({ ...base, estado: 'falta_cp', cp: null, ciudad: null })).toMatchObject({ tono: 'falta', escribirCiudad: false, titulo: 'Falta el código postal. Sus facturas no salen hasta tenerlo.' })
    expect(modeloDireccion({ estado: 'sin_datos' })).toBeNull()
  })
})
