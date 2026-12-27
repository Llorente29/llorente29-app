import { describe, expect, it } from 'vitest'
import { hastaLoComputable } from '@/modules/conta/estimacion/hastaLoComputable'
import type { Libro } from '@/modules/conta/estimacion/libro'

const g = (casilla130: string | null, base: number, computa: number, suplido = 0) =>
  ({ casilla130, base, computa, suplido }) as Libro['porGrupo'][number]

describe('del total del libro a lo computable', () => {
  it('bases + lo que computa sin ser base + suplidos − lo que no va al 130 = computable', () => {
    const porGrupo = [g('01', 6_344_506, 6_344_506, 53_704), g('02', 100_000, 121_000), g(null, 50_000, 50_000)]
    const c = hastaLoComputable({ porGrupo })
    expect(c).toEqual({ suplidos: 53_704, fuera: 50_000 })
    const bases = porGrupo.reduce((s, x) => s + x.base, 0)
    const aparte = porGrupo.reduce((s, x) => s + x.computa - x.base, 0)
    const computable = porGrupo.filter((x) => x.casilla130).reduce((s, x) => s + x.computa + x.suplido, 0)
    expect(bases + aparte + c.suplidos - c.fuera).toBe(computable)
  })
})
