// 30/12 · La última lectura de «Hoy» guardada en el navegador: no se mezcla entre personas, cuentas, días ni empresas, caduca y no rompe sin almacén.

import { describe, expect, it, vi } from 'vitest'
vi.mock('@/lib/supabase', () => ({ supabase: null, isSupabaseEnabled: false }))
import { FRESCA_MS, VALE_MS, guardar, horaDe, leerGuardada } from '@/modules/conta/hoy/lecturaGuardada'

const almacen = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } } }
const T0 = Date.UTC(2026, 11, 30, 10, 0, 0)

describe('lecturaGuardada', () => {
  it('devuelve lo guardado de la misma persona, cuenta, día y empresas', () => {
    const a = almacen()
    guardar('p1', 'c1', '2026-12-30', 'e1,e2', [{ id: 'e1' }], T0, a)
    expect(leerGuardada('p1', 'c1', '2026-12-30', 'e1,e2', T0 + 60_000, a)).toEqual({ at: T0, datos: [{ id: 'e1' }] })
  })
  it('no se mezcla entre personas, cuentas, días ni empresas', () => {
    const a = almacen()
    guardar('p1', 'c1', '2026-12-30', 'e1,e2', [1], T0, a)
    expect(leerGuardada('p2', 'c1', '2026-12-30', 'e1,e2', T0, a)).toBeNull()
    expect(leerGuardada('p1', 'c2', '2026-12-30', 'e1,e2', T0, a)).toBeNull()
    expect(leerGuardada('p1', 'c1', '2026-12-31', 'e1,e2', T0, a)).toBeNull()
    expect(leerGuardada('p1', 'c1', '2026-12-30', 'e1,e3', T0, a)).toBeNull()
  })
  it('caduca y no vale una hora del futuro', () => {
    const a = almacen()
    guardar('p1', 'c1', '2026-12-30', 'e1', [1], T0, a)
    expect(leerGuardada('p1', 'c1', '2026-12-30', 'e1', T0 + VALE_MS + 1, a)).toBeNull()
    expect(leerGuardada('p1', 'c1', '2026-12-30', 'e1', T0 - 1, a)).toBeNull()
    expect(FRESCA_MS).toBeLessThan(VALE_MS)
  })
  it('sin persona, sin cuenta, sin almacén o con basura, no enseña nada y no falla', () => {
    const a = almacen()
    guardar(null, 'c1', '2026-12-30', 'e1', [1], T0, a)
    guardar('p1', null, '2026-12-30', 'e1', [1], T0, a)
    expect(leerGuardada('p1', 'c1', '2026-12-30', 'e1', T0, a)).toBeNull()
    expect(leerGuardada('p1', 'c1', '2026-12-30', 'e1', T0, null)).toBeNull()
    a.setItem('sumied:hoy-despacho:v1:p1:c1', '{no es json')
    expect(leerGuardada('p1', 'c1', '2026-12-30', 'e1', T0, a)).toBeNull()
  })
  it('la hora sale en hora de Madrid', () => {
    expect(horaDe(Date.UTC(2026, 11, 30, 10, 42, 0))).toBe('11:42')
  })
})
