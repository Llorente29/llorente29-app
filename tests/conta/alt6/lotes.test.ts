import { describe, it, expect } from 'vitest'
import { traerPorLotes, sumar } from '../../../supabase/functions/_shared/erp10TraerLotes'

const base = (n: number) => ({
  ensayo: false, avisos: [], por_ejercicio: { '2026': { recibidas_nuevas: n } },
  recibidas: { nuevas: n, casadas: 0, ya: 0, no_entran: 0 }, otros: { nuevos: 0, ya: 0, casados: 0, no_entran: 0 },
  actividades: { atadas: 1, numeradas: 0, documentos_sin_atar: 0 },
})

describe('ALT6 · traer por lotes', () => {
  it('parte en lotes, suma y rehace la frase', async () => {
    const llamadas: number[] = []
    const r = await traerPorLotes(async ({ recibidas }) => { llamadas.push(recibidas.length); return { data: base(recibidas.length), error: null } },
      Array.from({ length: 250 }, (_, i) => ({ i })), [], false, 100)
    expect(llamadas).toEqual([100, 100, 50])
    expect(r.lotes).toBe(3)
    expect((r.data.recibidas as { nuevas: number }).nuevas).toBe(250)
    expect(r.data.texto).toBe('Traídas 250 facturas recibidas y 0 otros gastos.')
    expect((r.data.por_ejercicio as Record<string, Record<string, number>>)['2026'].recibidas_nuevas).toBe(250)
  })
  it('un lote solo devuelve lo mismo que la base', async () => {
    const r = await traerPorLotes(async () => ({ data: { ...base(3), texto: 'tal cual' }, error: null }), [{ a: 1 }], [], true)
    expect(r.data.texto).toBe('tal cual')
  })
  it('un error dice en qué lote paró', async () => {
    let n = 0
    await expect(traerPorLotes(async () => (++n === 2 ? { data: null, error: { message: 'canceling statement due to statement timeout' } } : { data: base(1), error: null }),
      Array.from({ length: 5 }, () => ({})), [], false, 2)).rejects.toThrow(/lote 2 de 3/)
  })
  it('sumar anida', () => { expect(sumar({ a: { b: 1 } }, { a: { b: 2, c: 1 } })).toEqual({ a: { b: 3, c: 1 } }) })
})
