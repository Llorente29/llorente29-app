// REN15 · Las tarifas de Renta: cómo se escriben y se leen, y cómo se explica el precio de una renta.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { aBorrador, aTexto, CLASES, cuantasDe, desglose, leerBorrador, leerPrecio, sonIguales, type PrecioRenta, type Tarifa } from '@/modules/conta/renta/tarifas/modelo'

const T: Tarifa = {
  reserva_hasta: '2027-03-19', conjunta_cents: 3500, familia_pct: 20,
  precios: { sencilla: { reserva: 5500, despues: 6500 }, inversiones: { reserva: 10500, despues: 12000 }, autonomo_cuota: { reserva: 9500, despues: 11000 }, autonomo: { reserva: 16500, despues: 19050 }, trabajador: { reserva: 5000, despues: 5000 } },
}
const P: PrecioRenta = { declaracion_id: 'd', clase: 'sencilla', propuesta: 'sencilla', reservada: true, dia: '2027-01-20', base_cents: 5500, conjunta_cents: 0, familia: false, familia_cents: 0, fijo_cents: null, total_cents: 5500, a_mano: false, motivo: null, cambiado_at: null, cambiado_por: null }
const sql = readFileSync('supabase/migrations/20261225T1700_c47bxi_ren15_tarifas.sql', 'utf8')

describe('REN15 · las tarifas', () => {
  it('lo escrito vuelve a ser la misma tarifa', () => {
    const b = aBorrador(T), r = leerBorrador(b, 2026)
    expect(b.precios.autonomo).toEqual({ reserva: '165', despues: '190,50' })
    expect('tarifa' in r && sonIguales(r.tarifa, T)).toBe(true)
  })
  it('los importes, como se escriben aquí', () => {
    expect([aTexto(0), aTexto(5505), aTexto(123400)]).toEqual(['0', '55,05', '1.234'])
    expect(['55', '55,5', '0', '10.000', '10.001', '', '-5', '55.5'].map(leerPrecio)).toEqual([5500, 5550, 0, 1_000_000, null, null, null, null])
  })
  it('dice lo primero que está mal', () => {
    const b = aBorrador(T), mal = (x: Partial<typeof b>) => { const r = leerBorrador({ ...b, ...x }, 2026); return 'error' in r ? r.error : null }
    expect(mal({ precios: { ...b.precios, trabajador: { reserva: '', despues: '50' } } })).toContain('Trabajador de una empresa cliente')
    expect(mal({ conjunta: 'x' })).toContain('conjunta')
    expect(mal({ familia: '101' })).toContain('familia')
    expect(mal({ reservaHasta: '' })).toContain('último día')
    expect(mal({ reservaHasta: '2030-01-01' })).toContain('último día')
  })
  it('el precio se explica por partes; el puesto a mano, no', () => {
    expect(desglose({ ...P, conjunta_cents: 3500, familia: true, familia_cents: 1800, total_cents: 7200 })).toEqual([{ que: 'Particular, renta sencilla', cents: 5500 }, { que: 'Conjunta', cents: 3500 }, { que: 'Descuento de familia', cents: -1800 }])
    expect(desglose({ ...P, fijo_cents: 100, total_cents: 100 })).toEqual([])
  })
  it('cuenta las de cada precio, las puestas a mano y las que esperan precio', () => {
    expect(cuantasDe([P, P, { ...P, fijo_cents: 1 }, { ...P, a_mano: true, total_cents: null }, { ...P, clase: 'autonomo' }])).toEqual({ por: { sencilla: 2, autonomo: 1 }, fijas: 1, sinPrecio: 1 })
  })
  it('las clases son las de la base, y cada función está creada con esos argumentos (regla 40)', () => {
    for (const c of CLASES) expect(sql.split(`'${c.clave}'`).length, c.clave).toBeGreaterThan(4)
    const api = readFileSync('src/modules/conta/renta/tarifas/api.ts', 'utf8'), llamadas = [...api.matchAll(/'(conta_renta_\w+)', \{([^}]*)\}/g)]
    expect(llamadas).toHaveLength(5)
    for (const [, f, args] of llamadas) {
      const firma = sql.match(new RegExp(`function public\\.${f}\\(([^)]*)\\)`))?.[1]
      for (const [, a] of args.matchAll(/(p_\w+):/g)) expect(firma, `${f}.${a}`).toContain(a)
    }
  })
})
