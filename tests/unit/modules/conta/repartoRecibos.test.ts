// Regla 9 · El reparto de «Se tenía que cobrar» suma la cifra, y las cuotas en dos recibos se dicen.
import { describe, expect, it } from 'vitest'
import { cuotasDobles, frasesReparto, reparto, type FilaRecibo } from '@/modules/conta/facturacion/recibos/modelo'

const fila = (nombre: string, lineas: [string, number, string, string | null][], debe = 0, arr = 0) => ({
  nombre, anulado: false, delMes: true, debeCent: debe, arrastradoCent: arr,
  importeCent: lineas.filter((l) => !l[3]).reduce((t, l) => t + l[1], 0),
  lineas: lineas.map(([id, cent, estado, deMes]) => ({ id, cent, estado, deMes })),
}) as unknown as FilaRecibo

describe('reparto de Recibos y cobros', () => {
  const filas = [fila('A', [['1', 1000, 'Cobrado', null], ['2', 500, 'Devuelto', null], ['0', 300, 'Devuelto', 'noviembre']], 800, 300), fila('B', [['3', 200, 'En curso', null], ['4', 100, 'Pagado', null]])]
  it('suma exacto', () => {
    const r = reparto(filas)
    expect(r.total).toBe(r.cobrado + r.pagado + r.enCurso + r.sinPagar + r.previsto + r.otros)
    expect(r.total).toBe(1800)
    expect(r.otros).toBe(0)
    expect([r.debeDelMes, r.debeDeAntes]).toEqual([500, 300])
    expect(frasesReparto(r, '2026-12').teDeben).toContain('de diciembre')
  })
  it('dice la cuota que sale en dos recibos', () => {
    expect(cuotasDobles(filas).cuotas).toBe(0)
    const d = cuotasDobles([...filas, fila('C', [['1', 1000, 'Cobrado', null]])])
    expect([d.cuotas, d.sobraCent]).toEqual([1, 1000])
  })
})
