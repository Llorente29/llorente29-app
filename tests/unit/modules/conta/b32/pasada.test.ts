// tests/unit/modules/conta/b32/pasada.test.ts
//
// B32 · El aspecto nuevo concilia como el de antes: lo que dicen Tesorería y Conciliar de la pasada del agente (con
// cifras, regla 8), que haya una sola pasada cada vez por empresa (la del día, «Conciliar ahora» y la de un extracto, en
// fila) y que la lectura de un extracto no diga un fallo en la frase verde (va a la franja roja).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ pasar: vi.fn(), importar: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/modules/conta/marco/useCuentasMenu', () => ({ refrescarCuentasMenu: () => undefined }))
vi.mock('@/modules/conta/services/bancosPantallas', () => ({ pasarAgente: h.pasar, agenteTocaHoy: vi.fn(), leerMovimientosEntre: vi.fn() }))
vi.mock('@/modules/conta/services/bancosService', () => ({
  abrirExtracto: async (f: { name: string }) => ({ nombre: f.name }),
  leerYCuadrar: () => ({ extracto: { cuentas: [{}] }, cuadre: { ok: true, motivos: [] } }),
  emparejar: () => [null],
  bancos: { importar: h.importar },
}))

import { cifrasDeLaConciliacion, fraseDeLaPasada, olvidarPasadas, pasarEnFila, pasandoEn } from '@/modules/conta/nucleo/bancos/pasada'
import { leerFicheroDelExtracto } from '@/modules/conta/nucleo/tesoreria/servicio'
import { frasesDeFallo } from '@/modules/conta/lib/pasadaAgente'

const SIN_COBROS = { resumen: null, error: null }
const R = (casadosSolos: number, propuestos: number, porAclarar: number, antesDelCorte = 0) => ({ casadosSolos, propuestos, porAclarar, antesDelCorte, fallos: [], decisiones: [] })
const BIEN = { resultado: R(3, 2, 35), resumen: 'x', cobros: SIN_COBROS, fallos: { conciliar: null, cobros: null } }
const CAIDA = { resultado: null, resumen: '', cobros: SIN_COBROS, fallos: { conciliar: 'la base de datos ha tardado demasiado en responder', cobros: null } }

beforeEach(() => { h.pasar.mockReset(); h.importar.mockReset(); olvidarPasadas() })

describe('B32 · lo que dice la pasada, con cifras', () => {
  it('lo casado, lo propuesto y lo que queda', () => {
    expect(cifrasDeLaConciliacion(R(3, 2, 35))).toBe('Sumied ha casado 3 movimientos, te propone 2 (en ámbar) y quedan 35 por aclarar.')
    expect(cifrasDeLaConciliacion(R(1, 0, 1))).toBe('Sumied ha casado 1 movimiento y queda 1 por aclarar.')
    expect(cifrasDeLaConciliacion(R(0, 4, 0))).toBe('Sumied no ha casado ninguno solo, te propone 4 (en ámbar) y no queda nada por aclarar.')
    expect(cifrasDeLaConciliacion(R(0, 0, 0))).toBe('Sumied no tenía nada pendiente que conciliar.')
    expect(cifrasDeLaConciliacion(R(2, 0, 0, 5))).toBe('Sumied ha casado 2 movimientos y no queda nada por aclarar (y 5 de antes del corte, solo para enlazar).')
  })
  it('con su cabeza: la del día, la de «Conciliar ahora» y la de un extracto (sin cabeza: va detrás de «Leído …»)', () => {
    expect(fraseDeLaPasada(BIEN, 'dia')).toBe('Pasada del día: Sumied ha casado 3 movimientos, te propone 2 (en ámbar) y quedan 35 por aclarar.')
    expect(fraseDeLaPasada(BIEN, 'mano')).toMatch(/^Conciliado lo pendiente: Sumied ha casado 3/)
    expect(fraseDeLaPasada(BIEN, 'extracto')).toMatch(/^Sumied ha casado 3/)
  })
  it('los cobros de clientes, si la empresa los cruza; nada si la conciliación ha caído (eso lo dice el rojo)', () => {
    const cobros = { resumen: { guardadas: 0, casados: 2, casadosCent: 12000, porConfirmar: 1, porConfirmarCent: 5000, tarjetaCent: 0, recibos: 3 }, error: null }
    expect(fraseDeLaPasada({ ...BIEN, cobros }, 'dia')).toContain('Cobros de clientes por el banco: 2 casados solos')
    expect(fraseDeLaPasada(CAIDA, 'dia')).toBe('')
    expect(frasesDeFallo(CAIDA.fallos)[0]).toContain('no ha podido conciliarlos: la base de datos ha tardado demasiado en responder.')
  })
})

describe('B32 · una pasada cada vez por empresa', () => {
  it('la segunda espera a la primera; otra empresa no espera', async () => {
    const orden: string[] = []
    let soltar: () => void = () => undefined
    h.pasar.mockImplementation(async (_a: string, c: string, _h: string, d: string) => {
      orden.push(`empieza ${c} ${d}`)
      if (orden.length === 1) await new Promise<void>((r) => { soltar = r })
      orden.push(`acaba ${c} ${d}`)
      return BIEN
    })
    const uno = pasarEnFila('cuenta', 'e1', '2026-12-10', 'diario')
    const dos = pasarEnFila('cuenta', 'e1', '2026-12-10', 'extracto')
    const otra = pasarEnFila('cuenta', 'e2', '2026-12-10', 'diario')
    expect(pasandoEn('e1')).toBe(true)
    await otra
    expect(orden).toEqual(['empieza e1 diario', 'empieza e2 diario', 'acaba e2 diario'])
    soltar()
    await Promise.all([uno, dos])
    expect(orden.slice(3)).toEqual(['acaba e1 diario', 'empieza e1 extracto', 'acaba e1 extracto'])
    expect(pasandoEn('e1')).toBe(false)
  })
  it('si una pasada lanzara (no debería: pasarAgente nunca lanza), la siguiente corre igual', async () => {
    h.pasar.mockRejectedValueOnce(new Error('rara')).mockResolvedValueOnce(BIEN)
    const uno = pasarEnFila('cuenta', 'e1', '2026-12-10', 'diario')
    const dos = pasarEnFila('cuenta', 'e1', '2026-12-10', 'diario')
    await expect(uno).rejects.toThrow('rara')
    await expect(dos).resolves.toEqual(BIEN)
    expect(pasandoEn('e1')).toBe(false)
  })
})

describe('B32 · «Leer fichero de extracto» del núcleo', () => {
  const banco = { id: 'b1' } as never
  const todos = [{ id: 'b1', ibanes: [] }] as never
  const ctx = { accountId: 'cuenta', companyId: 'e1', hoy: '2026-12-10' }
  it('con la pasada bien: lo leído y lo conciliado, con cifras', async () => {
    h.importar.mockResolvedValue([{ banco: 'b1', nuevos: 40, repetidos: 0, repetido: false }])
    h.pasar.mockResolvedValue(BIEN)
    const r = await leerFicheroDelExtracto({ name: 'qbo.n43' } as File, banco, todos, ctx)
    expect(r.frase).toBe('Leído «qbo.n43»: 40 movimientos nuevos. Sumied ha casado 3 movimientos, te propone 2 (en ámbar) y quedan 35 por aclarar.')
    expect(h.pasar).toHaveBeenCalledWith('cuenta', 'e1', '2026-12-10', 'extracto')
  })
  it('con la pasada caída: la frase verde solo dice lo leído; el fallo va en la pasada, para la franja roja', async () => {
    h.importar.mockResolvedValue([{ banco: 'b1', nuevos: 40, repetidos: 0, repetido: false }])
    h.pasar.mockResolvedValue(CAIDA)
    const r = await leerFicheroDelExtracto({ name: 'qbo.n43' } as File, banco, todos, ctx)
    expect(r.frase).toBe('Leído «qbo.n43»: 40 movimientos nuevos.')
    expect(r.frase).not.toMatch(/no ha podido|reintentar/)
    expect(frasesDeFallo(r.pasada.fallos)).toHaveLength(1)
  })
})
