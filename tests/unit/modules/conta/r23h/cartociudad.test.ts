// tests/unit/modules/conta/r23h/cartociudad.test.ts
//
// R23h · El código postal que falta, en CartoCiudad: qué se pregunta por cada cliente y qué se saca de la respuesta.
// Respuestas inventadas con la forma de /geocoder/api/geocoder/find (sin red).
import { describe, expect, it } from 'vitest'
import { aBuscar, calleParaBuscar, frase, leerRespuesta, urlDe } from '../../../../../supabase/functions/conta-cp-buscar/cartociudad'

describe('R23h · CartoCiudad', () => {
  it('la calle con su número, sin piso ni puerta', () => {
    expect(calleParaBuscar('CALLE INVENTADA NUM 4, 3º B')).toBe('CALLE INVENTADA 4')
    expect(calleParaBuscar('Calle Inventada 12 p04 iz')).toBe('Calle Inventada 12')
    expect(calleParaBuscar('Avenida Inventada, 7, 1 C')).toBe('Avenida Inventada 7')
    expect(calleParaBuscar('Plaza Inventada')).toBe('Plaza Inventada')
    expect(calleParaBuscar(null)).toBe('')
  })
  it('se pregunta solo por los que tienen calle y ningún código postal', () => {
    const dato = (campo: string, x: Record<string, unknown>) => ({ campo, estado: 'mirar', propuesta: null, ficha: null, fuentes: {}, ...x })
    const r = aBuscar([
      { partyId: 'a', datos: [dato('cp', {}), dato('calle', { propuesta: 'Calle Inventada 4, 3º C' }), dato('ciudad', { fuentes: { bitrix: 'Getafe' } })] },
      { partyId: 'b', datos: [dato('cp', { propuesta: '28051' }), dato('calle', { propuesta: 'Calle Inventada 5' })] },
      { partyId: 'c', datos: [dato('cp', {}), dato('calle', {})] },
    ])
    expect(r).toEqual([{ partyId: 'a', consulta: 'Calle Inventada 4, Getafe' }])
    expect(urlDe('Calle Inventada 4, Getafe')).toBe('https://www.cartociudad.es/geocoder/api/geocoder/find?q=Calle%20Inventada%204%2C%20Getafe')
  })
  it('de la respuesta, el código postal con cinco cifras, el municipio y la provincia', () => {
    expect(leerRespuesta(JSON.stringify({ postalCode: '28051', muni: 'Madrid', province: 'Madrid', type: 'portal', state: 1 })))
      .toEqual({ cp: '28051', municipio: 'Madrid', provincia: 'Madrid', tipo: 'portal/1' })
    expect(leerRespuesta('callback({"postalCode":"8907","muni":"Hospitalet de Llobregat, L\'","province":"Barcelona"})').cp).toBe('08907')
    expect(leerRespuesta('{}').cp).toBeNull()
    expect(leerRespuesta('no es json').cp).toBeNull()
    expect(frase(0, 0)).toMatch(/no hay nada que buscar/)
    expect(frase(3, 2)).toBe('Buscados 3 clientes en el callejero de CartoCiudad: ha encontrado el código postal de 2. Salen como propuesta: confírmalos uno a uno.')
  })
})
