// Emparejar categorías de Cegid con las del boletín. Datos inventados.
import { describe, expect, it } from 'vitest'
import type { Categoria, Importe } from '@/modules/conta/laboral/convenios/convenios'
import { claseDeLocal, filasDeParejas, fraseParejas, proponer } from '@/modules/conta/laboral/convenios/equivalencias'

const cat = (categoria: string, nombre: string, euros: number): Categoria => ({
  categoria, nombre, grupo: null, cotizacion: null, fijo: [], siPasa: [], base: { importe: euros, unidad: 'mes' } as Importe,
})
const BOLETIN = [cat('I C', 'Nivel I, clase C', 1250), cat('III B', 'Nivel III, clase B', 1250), cat('III C', 'Nivel III, clase C', 1160), cat('IV D', 'Nivel IV, catering', 1196)]

describe('equivalencia de categorías', () => {
  it('lee la clase de local del nombre de Cegid, aunque venga cortado', () => {
    expect(['X (REST.5 Y 4 TENED)', 'X (REST. 3 TENED)', 'X (RES.2 Y 1 TEN', 'X( CATERING)', 'X DE CATERING', 'X'].map(claseDeLocal)).toEqual(['A', 'B', 'C', 'D', null, null])
  })
  it('un grupo o unos meses no son una clase de local', () => {
    expect(['MOZO (GRUPO 3)', 'OFICIAL (NIVEL 3)', 'X (3 MESES)', 'X (HOTEL 4 Y 3)', 'X (REST.3 Y 2)', 'X (REST 3TEN)', 'X (RES.5 Y4 TENE)'].map(claseDeLocal)).toEqual([null, null, null, null, null, 'B', 'A'])
  })
  it('propone clara solo si coinciden sueldo y clase', () => {
    expect(proponer(cat('1', 'CAMARERO (REST.3 TENED)', 1250), BOLETIN)).toMatchObject({ categoria: 'III B', clara: true })
    expect(proponer(cat('2', 'CAMARERO (2 Y 1 TENED)', 1160), BOLETIN)).toMatchObject({ categoria: 'III C', clara: true })
  })
  it('con dudas no la da por buena', () => {
    expect(proponer(cat('3', 'COCINERO', 1160), BOLETIN)).toMatchObject({ categoria: 'III C', clara: false })
    expect(proponer(cat('4', 'COCINERO', 1250), BOLETIN)).toMatchObject({ categoria: null, clara: false, posibles: ['I C', 'III B'] })
    expect(proponer(cat('5', 'CAMARERO (REST.5 Y 4 TENED)', 1160), BOLETIN)).toMatchObject({ categoria: 'III C', clara: false })
    expect(proponer(cat('6', 'CAMARERO (REST.3 TENED)', 999), BOLETIN)).toMatchObject({ categoria: null, clara: false })
  })
  it('nada queda emparejado si nadie lo ha guardado, y la cuenta suma', () => {
    const cegid = [cat('1', 'UNO (REST.3 TENED)', 1250), cat('2', 'DOS', 1250), cat('3', 'TRES (CATERING)', 1196), cat('III C', 'la misma', 1160)]
    const sin = filasDeParejas(cegid, BOLETIN, [], new Map([['3', 2]]))
    expect(sin.map((f) => [f.categoria, f.pareja?.categoria ?? null])).toEqual([['3', null], ['1', null], ['2', null]])
    const con = filasDeParejas(cegid, BOLETIN, [{ categoria: '1', categoria_nueva: 'III B' }], new Map())
    expect(fraseParejas(con)).toBe('3 categorías de Cegid que esta tabla llama de otra manera: 1 emparejada y 2 sin emparejar (1 con propuesta clara y 1 que hay que mirar).')
  })
})
