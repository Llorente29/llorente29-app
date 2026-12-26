import { describe, it, expect } from 'vitest'
import { leerTodas, paginas } from '@/modules/conta/lib/leerTodas'

const corte = { message: 'canceling statement due to statement timeout', code: '57014' }

describe('leerTodas · una página cortada por tiempo se vuelve a pedir', () => {
  it('reintenta y sigue', async () => {
    let llamadas = 0
    const r = await leerTodas<{ id: number }>(async () => {
      llamadas++
      return llamadas === 1 ? { data: null, error: corte } : { data: [{ id: 1 }], error: null }
    }, 'el libro')
    expect(r).toEqual([{ id: 1 }]); expect(llamadas).toBe(2)
  })
  it('no reintenta otros errores', async () => {
    let llamadas = 0
    await expect(leerTodas(async () => { llamadas++; return { data: null, error: { message: 'permission denied', code: '42501' } } }, 'el libro')).rejects.toThrow()
    expect(llamadas).toBe(1)
  })
  it('paginas también reintenta, y se rinde tras 3 intentos', async () => {
    let llamadas = 0
    const r = await paginas(async () => { llamadas++; return { data: null, error: corte } })
    expect(r.error?.code).toBe('57014'); expect(llamadas).toBe(3)
  })
})
