import { describe, expect, it } from 'vitest'
import { cifraDelSi, decidir, pasosDe, resumen } from '../../../../../../supabase/functions/_shared/cobro/ordenUnica.ts'

const A = { party_id: 'a', cobrar_cent: 6050, tienePausa: true }
const B = { party_id: 'b', cobrar_cent: 3000, tienePausa: false }

describe('orden única (UB1)', () => {
  it('el orden es nota, aviso, pausa (si hay), cargo', () => {
    expect(pasosDe(A)).toEqual(['nota', 'aviso', 'pausa', 'cargo'])
    expect(pasosDe(B)).toEqual(['nota', 'aviso', 'cargo'])
  })
  it('empieza por la nota y no se salta pasos', () => {
    const d = decidir([A, B], [{ party_id: 'a', cobrar_cent: 6050 }, { party_id: 'b', cobrar_cent: 3000 }], [])
    expect(d.map((x) => x.tipo === 'siguiente' && x.paso)).toEqual(['nota', 'nota'])
  })
  it('reanudar no repite lo hecho y marca el paso empezado', () => {
    const d = decidir([A], [{ party_id: 'a', cobrar_cent: 6050 }], [{ party_id: 'a', hechos: ['nota', 'aviso'], empezado: 'pausa' }])
    expect(d[0]).toEqual({ party_id: 'a', tipo: 'siguiente', paso: 'pausa', reanuda: true })
  })
  it('un cliente cambiado queda fuera y no frena al otro', () => {
    const d = decidir([A, B], [{ party_id: 'a', cobrar_cent: 6100 }, { party_id: 'b', cobrar_cent: 3000 }], [])
    expect(d[0].tipo).toBe('fuera')
    expect(d[1].tipo).toBe('siguiente')
  })
  it('una duda o una nota parada deja fuera solo a su cliente', () => {
    const d = decidir([A, B], [{ party_id: 'a', cobrar_cent: 6050, duda: true }, { party_id: 'b', cobrar_cent: 3000, parado: 'sin domiciliación' }], [])
    expect(d.map((x) => x.tipo)).toEqual(['fuera', 'fuera'])
  })
  it('con todo hecho, acaba y cuadra: hechos + fuera = confirmados', () => {
    const av = [{ party_id: 'a', hechos: ['nota', 'aviso', 'pausa', 'cargo'] as never[] }, { party_id: 'b', hechos: [], fuera: 'cambió' }]
    const d = decidir([A, B], [], av)
    const r = resumen([A, B], d)
    expect(r.acabado).toBe(true)
    expect(r.hechos_cent).toBe(6050)
    expect(r.hechos + r.fuera.length).toBe(cifraDelSi([A, B]).n)
  })
  it('un cargo ya hecho no se discute aunque lo de ahora cambie', () => {
    const d = decidir([A], [{ party_id: 'a', cobrar_cent: 1 }], [{ party_id: 'a', hechos: ['nota', 'aviso', 'pausa', 'cargo'] }])
    expect(d[0].tipo).toBe('hecho')
  })
})
