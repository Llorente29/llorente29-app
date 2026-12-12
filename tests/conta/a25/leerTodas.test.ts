// tests/conta/a25/leerTodas.test.ts
//
// A25 · Leer el plan entero: la base devuelve como mucho 1.000 filas por
// petición; leerTodas pide página tras página hasta que una trae menos.

import { describe, expect, it } from 'vitest'
import { leerTodas, POR_PAGINA } from '@/modules/conta/lib/leerTodas'

type Fila = { id: number }
const FILAS: Fila[] = Array.from({ length: 2500 }, (_, i) => ({ id: i + 1 }))

/** Una base de mentira que corta en 1.000 como PostgREST, y apunta los tramos pedidos. */
function base(filas: Fila[], fallaEn?: number) {
  const tramos: [number, number][] = []
  const pedir = (desde: number, hasta: number) => {
    tramos.push([desde, hasta])
    if (fallaEn !== undefined && tramos.length === fallaEn) return Promise.resolve({ data: null, error: { message: 'connection reset' } })
    const hastaReal = Math.min(hasta, desde + POR_PAGINA - 1)
    return Promise.resolve({ data: filas.slice(desde, hastaReal + 1), error: null })
  }
  return { pedir, tramos }
}

describe('leerTodas', () => {
  it('2.500 filas en 3 páginas: las devuelve todas, en orden', async () => {
    const b = base(FILAS)
    const r = await leerTodas<Fila>(b.pedir, 'las cuentas')
    expect(r).toHaveLength(2500)
    expect(r.map((x) => x.id)).toEqual(FILAS.map((x) => x.id))
    expect(b.tramos).toEqual([[0, 999], [1000, 1999], [2000, 2999]])
  })

  it('exactamente 1.000: pide una página más (vacía) y para', async () => {
    const b = base(FILAS.slice(0, 1000))
    expect(await leerTodas<Fila>(b.pedir, 'las cuentas')).toHaveLength(1000)
    expect(b.tramos).toHaveLength(2)
  })

  it('sin filas: lista vacía', async () => {
    expect(await leerTodas<Fila>(base([]).pedir, 'las cuentas')).toEqual([])
  })

  it('si falla la página 2, lanza con la frase de siempre y no devuelve medio plan', async () => {
    const b = base(FILAS, 2)
    await expect(leerTodas<Fila>(b.pedir, 'los enlaces')).rejects.toThrow('No se ha podido leer los enlaces: connection reset')
    expect(b.tramos).toHaveLength(2)
  })

  it('un fallo técnico (límite de tiempo) llega en palabras normales', async () => {
    const pedir = () => Promise.resolve({ data: null, error: { message: 'canceling statement due to statement timeout', code: '57014' } })
    await expect(leerTodas(pedir, 'el plan')).rejects.toThrow(/^No se ha podido leer el plan: Está tardando más de lo normal/)
  })
})
