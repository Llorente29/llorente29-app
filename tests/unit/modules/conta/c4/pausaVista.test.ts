// C4 · El estado de cada suscripción en pantalla (src/modules/conta/gestoria/g05/pausaVista.ts). Datos inventados.
import { describe, expect, it } from 'vitest'
import { estadoDeSuscripcion, lasQueSePausan, pausadaPorSumied, sinExplicar } from '@/modules/conta/gestoria/g05/pausaVista'
import type { SuscripcionPausable } from '@/modules/conta/services/gestoriaService'

const s = (o: Partial<SuscripcionPausable> = {}): SuscripcionPausable => ({
  gcId: 'SB000INVENTADA', cliente: 'Cliente Inventado', nombre: 'Cuota', importeCent: 5300, estado: 'active', proximo: '2027-01-04', ultimo: null, ...o,
})

describe('C4 · estado de la suscripción en pantalla', () => {
  it('activa, con su próximo cargo', () => expect(estadoDeSuscripcion(s())).toEqual({ texto: 'Activa · cobra el 04/01', tono: 'verde' }))
  it('pausada por Sumied, con quién', () => {
    const x = s({ estado: 'paused', proximo: null, ultimo: { accion: 'pausar', estado: 'hecha', cuando: null, quien: 'Julio' } })
    expect(estadoDeSuscripcion(x)).toEqual({ texto: 'Pausada por Sumied (Julio)', tono: 'ambar' })
    expect(estadoDeSuscripcion({ ...x, ultimo: { ...x.ultimo!, cuando: '2026-12-22T09:05:00Z' } }).texto).toBe('Pausada por Sumied el 22/12 10:05 (Julio)')
    expect(pausadaPorSumied(x)).toBe(true)
  })
  it('pausada por otro, o cuya pausa de Sumied falló: no es de Sumied', () => {
    expect(estadoDeSuscripcion(s({ estado: 'paused' })).texto).toBe('Pausada en GoCardless (no por Sumied)')
    expect(pausadaPorSumied(s({ estado: 'paused', ultimo: { accion: 'pausar', estado: 'fallo', cuando: null, quien: null } }))).toBe(false)
    expect(pausadaPorSumied(s({ estado: 'active', ultimo: { accion: 'pausar', estado: 'hecha', cuando: null, quien: null } }))).toBe(false)
  })
})

describe('PAU1 · la tanda que se pausa', () => {
  it('solo las que cobran en el mes que toca: la anual de más adelante no se marca', () => {
    const r = lasQueSePausan([s({ gcId: 'A', proximo: '2027-01-11' }), s({ gcId: 'B' }), s({ gcId: 'C', proximo: '2027-02-04' }), s({ gcId: 'D', proximo: null })])
    expect(r.mes).toBe('2027-01')
    expect(r.subs.map((x) => x.gcId)).toEqual(['A', 'B'])
    expect(lasQueSePausan([])).toEqual({ mes: null, subs: [] })
  })
  it('dice a quién no se le ha explicado, una vez por cliente y sin contar lo que se salta', () => {
    const f = (id: string, cliente: string, hacer = true) => ({ id, cliente, hacer })
    expect(sinExplicar([f('A', 'Uno'), f('B', 'Dos'), f('C', 'Dos'), f('D', 'Tres', false)], new Set(['A']))).toEqual(['Dos'])
  })
})
