// DEH1 · Quién ha firmado y quién falta. Todo inventado (T11).
import { describe, expect, it } from 'vitest'
import { conQueFirma, filtrar, type FilaDehu } from '@/modules/conta/certificados/firmas'

const fila = (x: Partial<FilaDehu>): FilaDehu => ({ party_id: 'p', cliente: 'Panadería Inventada', nif: 'B-00000000', estado: 'sin_pedir', pedida_el: null, firmada_el: null, retirada_el: null, correcta_at: null, fallo: null, certificado_hasta: null, ...x })

describe('las autorizaciones de la DEHú', () => {
  it('dice si el cliente tiene con qué firmar', () => {
    const ahora = new Date('2026-12-24T12:00:00Z')
    expect(conQueFirma(fila({}), ahora)).toBe('no_consta')
    expect(conQueFirma(fila({ certificado_hasta: '2026-12-01' }), ahora)).toBe('caducado')
    expect(conQueFirma(fila({ certificado_hasta: '2026-12-24' }), ahora)).toBe('si')
  })
  it('las que faltan incluyen las pedidas y las retiradas, y se busca sin tildes o por NIF', () => {
    const filas = [fila({ party_id: '1' }), fila({ party_id: '2', estado: 'pedida' }), fila({ party_id: '3', estado: 'firmada', fallo: 'x' }), fila({ party_id: '4', estado: 'retirada', cliente: 'Otra' })]
    const ids = (v: Parameters<typeof filtrar>[1], b = '') => filtrar(filas, v, b).map((f) => f.party_id).join('')
    expect([ids('todos'), ids('falta'), ids('firmada'), ids('problema')]).toEqual(['1234', '124', '3', '3'])
    expect(ids('todos', 'panaderia')).toBe('123')
    expect(ids('todos', 'b00000000')).toBe('1234')
    expect(ids('todos', 'otra')).toBe('4')
  })
})
