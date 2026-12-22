// tests/conta/erp10/traidaLibrosVista.test.ts — TLA1 · Lo que se dice de la traída sola de los autónomos (src/modules/conta/erp10/traidaLibros.ts). Inventado (T11).

import { describe, expect, it } from 'vitest'
import { aTraidaLibros, comoVaLibros, fraseDeEntrada } from '@/modules/conta/erp10/traidaLibros'

const AHORA = new Date('2026-12-22T17:00:00Z')
const base = { modo: 'encendido', encendida: true, autonomo: true, se_mira: true, cuantos: 118, ultima_en: '2026-12-22T16:40:00Z', ultima_bien_en: '2026-12-22T16:40:00Z', error: null, entrados: 3, esperan: 0, retenidos: [] }

describe('la traída sola de un autónomo, dicha', () => {
  it('cómo va en cada posición', () => {
    expect(comoVaLibros(aTraidaLibros({ ...base, modo: 'apagado' }), AHORA)).toBe('')
    expect(comoVaLibros(aTraidaLibros(base), AHORA)).toBe('Sumied ha mirado sus libros de ERP10 hoy a las 17:40.')
    expect(comoVaLibros(aTraidaLibros({ ...base, esperan: 2 }), AHORA)).toContain('2 documentos nuevos entran en la próxima vuelta.')
    expect(comoVaLibros(aTraidaLibros({ ...base, modo: 'mirar', esperan: 1 }), AHORA)).toBe('De momento solo mira y prueba qué entraría, sin meter nada. Sumied ha mirado sus libros de ERP10 hoy a las 17:40. 1 documento entraría al encenderlo.')
    expect(comoVaLibros(aTraidaLibros({ ...base, error: 'ERP10 tarda demasiado en contestar.', ultima_bien_en: null }), AHORA)).toBe('La última vez, hoy a las 17:40, no se ha podido: ERP10 tarda demasiado en contestar. Lo vuelve a intentar solo.')
    expect(comoVaLibros(aTraidaLibros({ ...base, ultima_en: null }), AHORA)).toContain('Todavía no ha mirado')
    expect(comoVaLibros(aTraidaLibros({ ...base, se_mira: false }), AHORA)).toContain('A este no se le mira')
    expect(comoVaLibros(aTraidaLibros({ ...base, sin_leer: 2 }), AHORA)).toContain('2 documentos de ERP10 no se pueden leer')
  })
  it('lo apartado dice qué es, y uno sin fecha no se inventa la fecha', () => {
    const t = aTraidaLibros({ ...base, retenidos: [{ clave: 'a', fecha: null, numero: '7', que: 'otro_gasto', factura: null, importe: '12.5', motivo: 'En ERP10 no tiene fecha.' }, { clave: 'b', fecha: '2026-12-01', numero: '8', que: 'recibida', factura: 'R-8', tercero: 'INVENTADO', importe: 1, motivo: 'x' }] })
    expect(t.retenidos).toMatchObject([{ fecha: null, que: 'Otro gasto', importe: 12.5 }, { fecha: '2026-12-01', que: 'Recibida R-8' }])
  })
  it('una posición que no se conoce es apagado; y la frase de la sincronización, según la posición', () => {
    expect(aTraidaLibros({ modo: 'x' })).toMatchObject({ modo: 'apagado', autonomo: false })
    const aMano = 'se trae a mano con «Traer de ERP10».'
    expect([['encendido', true], ['mirar', true], ['encendido', false]].map(([modo, seMira]) => fraseDeEntrada({ modo, seMira } as Parameters<typeof fraseDeEntrada>[0]))).toEqual(['lo que se mete allí entra solo.', aMano, aMano])
  })
})
