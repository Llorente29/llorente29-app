// COM1 (24/12) · Un alta con compras que no entran no sale como buena, dice cuántas y por qué, y un lote que la base corta por tiempo se
// parte en dos en vez de dejar el alta a medias. Datos INVENTADOS (T11).
import { describe, expect, it } from 'vitest'
import { cuantasNoEntran, traerPorLotes } from '../../../supabase/functions/_shared/erp10TraerLotes'
import { causaDe, type SalidaAlta } from '../../../supabase/functions/_shared/erp10AltaCausa'
import { fraseAlta } from '../../../supabase/functions/_shared/erp10AltaLeer'
import { causaEnPalabras, documentosTraidos } from '../../../src/modules/conta/despacho/altaBloque'

const filas = (n: number) => Array.from({ length: n }, (_, i) => ({ numero: i + 1 }))

describe('COM1 · los lotes', () => {
  it('uno cortado por tiempo se manda en mitades, y no se pierde ni se repite ninguna', async () => {
    const vistos: number[] = [], tam: number[] = []
    const r = await traerPorLotes(async ({ recibidas, otros }) => {
      const n = recibidas.length + otros.length
      tam.push(n)
      if (n > 40) return { data: null, error: { message: 'canceling statement due to statement timeout', code: '57014' } as { message: string } }
      vistos.push(...(recibidas as { numero: number }[]).map((x) => x.numero))
      return { data: { recibidas: { nuevas: recibidas.length, no_entran: 0 }, otros: { nuevos: otros.length }, avisos: [] }, error: null }
    }, filas(100), filas(30), false)
    expect(vistos).toEqual(filas(100).map((x) => x.numero))
    expect((r.data.recibidas as { nuevas: number }).nuevas).toBe(100)
    expect((r.data.otros as { nuevos: number }).nuevos).toBe(30)
    // Tras el corte del primero, los demás ya van a la mitad: una sola llamada perdida.
    expect(tam).toEqual([80, 40, 40, 20, 30])
  })
  it('si sigue cortando con el lote más pequeño, para; y otro error para a la primera', async () => {
    let n = 0
    await expect(traerPorLotes(async () => { n++; return { data: null, error: { message: 'statement timeout' } } }, filas(80), [], false)).rejects.toThrow('statement timeout')
    expect(n).toBe(4)   // 80, 40, 20 y 10
    n = 0
    await expect(traerPorLotes(async () => { n++; return { data: null, error: { message: 'otro fallo' } } }, filas(80), [], false)).rejects.toThrow('otro fallo')
    expect(n).toBe(1)
  })
  it('cuenta lo que no entra: recibidas, otros gastos y lo de actividades sin atar', () => {
    expect(cuantasNoEntran({ recibidas: { no_entran: 3 }, otros: { no_entran: 2 }, actividades: { documentos_sin_atar: 1 } })).toBe(6)
    expect(cuantasNoEntran({ recibidas: { nuevas: 4 } })).toBe(0)
    expect(cuantasNoEntran(null)).toBe(0)
  })
})

describe('COM1 · el alta que no está completa', () => {
  const ok = { ok: true, n: 1 }
  const salida = (recibidas: SalidaAlta['resultado']['pasos']['recibidas']) => ({
    status: 200, body: { ok: true, company_id: 'e1' }, resultado: { pasos: { alta: ok, recibidas, ingresos: ok, bienes: ok }, avisos: [] },
  }) as unknown as SalidaAlta
  it('va a fallo, no a otro intento, con su causa admitida por la base', () => {
    const v = causaDe(salida({ ok: false, n: 10, no_entran: 88, avisos: ['Recibida n.º 7 del 2031 (actividad 1): no entra.'] }))
    expect(v).toMatchObject({ tipo: 'fallo', causa: 'traer_recibidas_fuera' })
    expect((v as { causa: string }).causa).toMatch(/^traer_(recibidas|ingresos|bienes)_[0-9a-z]{5}$/)
    expect((v as { texto: string }).texto).toContain('88 compras u otros gastos')
    expect(causaDe(salida({ ok: true, n: 98 }))).toEqual({ tipo: 'ok' })
  })
  it('un corte de otro paso va delante: ese se repite solo', () => {
    const s = salida({ ok: false, n: 10, no_entran: 1 })
    s.resultado.pasos.ingresos = { ok: false, n: 0, sqlstate: '57014' }
    expect(causaDe(s)).toMatchObject({ tipo: 'fallo', causa: 'traer_ingresos_57014', pasajero: true })
  })
  it('la pantalla y el resultado del alta lo dicen', () => {
    expect(documentosTraidos({ recibidas: { ok: false, n: 10, no_entran: 88 } })).toBe('recibidas 10 (88 sin entrar)')
    expect(documentosTraidos({ recibidas: { ok: true, n: 98 } })).toBe('recibidas 98')
    expect(causaEnPalabras('traer_recibidas_fuera', null)).toBe('hay compras de ERP10 que no han entrado')
    const o = { codigo: '1', nombre: 'X', actividades: 1, recibidas: 98, otros: 0, ejercicios: [2031], avisos: 1 }
    expect(fraseAlta({ ...o, noEntran: 88 })).toMatch(/^OJO: 88 compras/)
    expect(fraseAlta(o)).not.toContain('OJO')
  })
})
