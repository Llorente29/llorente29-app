// tests/unit/modules/conta/crm/leidoModelo.test.ts
//
// CRM P1 · Leído y no leído por persona: cuándo está sin leer, las cifras por vista y cómo queda al marcar.
import { describe, expect, it } from 'vitest'
import { aplicarMarca, avisoMarca, indiceLeido, noLeida, sinLeerPorVista, type Leidos } from '@/modules/conta/crm/leidoModelo'
import type { FilaBandeja } from '@/modules/conta/crm/canal'

const YO = 'u-yo'
function fila(p: Partial<FilaBandeja>): FilaBandeja {
  return {
    id: 'c', canal: 'correo', contacto: 'ana@example.org', nombre: 'Ana Inventada', registro_id: 'r1', responsable: null, estado: 'sin_contestar',
    ultima_entrada_at: '2026-12-17T10:00:00Z', ultima_salida_at: null, avisada_at: null, cliente_nombre: null,
    ultimo_at: '2026-12-17T10:00:00Z', ultimo_direccion: 'entrada', ultimo_asunto: 'Alta', ultimo_texto: 'Hola',
    adjuntos: false, etiquetas: [], mensajes: 1, ficha_titulo: 'Ana Inventada', ficha_correo: null, ficha_telefono: null, ficha_paso: null,
    ficha_responsable: null, ficha_importe: null, ...p,
  }
}
const DESDE = '2026-12-17T09:00:00Z'

describe('sin leer', () => {
  it('sin lo leído cargado, nada en negrita', () => {
    expect(noLeida(fila({}), null)).toBe(false)
    expect(noLeida(fila({}), indiceLeido(null))).toBe(false)
  })

  it('lo que entró antes del «desde» cuenta como leído; lo de después, no', () => {
    const ix = indiceLeido({ desde: DESDE, filas: [] })
    expect(noLeida(fila({ ultima_entrada_at: '2026-12-17T08:59:00Z' }), ix)).toBe(false)
    expect(noLeida(fila({ ultima_entrada_at: '2026-12-17T09:01:00Z' }), ix)).toBe(true)
  })

  it('sin ninguna entrada (solo salidas) no está sin leer', () => {
    expect(noLeida(fila({ ultima_entrada_at: null }), indiceLeido({ desde: DESDE, filas: [] }))).toBe(false)
  })

  it('leída hasta su última entrada; una entrada nueva la vuelve a poner sin leer', () => {
    const ix = indiceLeido({ desde: DESDE, filas: [{ id: 'c', hasta: '2026-12-17T10:00:00Z', sin_leer: false }] })
    expect(noLeida(fila({}), ix)).toBe(false)
    expect(noLeida(fila({ ultima_entrada_at: '2026-12-17T10:05:00Z' }), ix)).toBe(true)
  })

  it('marcada sin leer a mano, aunque la haya leído', () => {
    const ix = indiceLeido({ desde: DESDE, filas: [{ id: 'c', hasta: '2026-12-17T10:00:00Z', sin_leer: true }] })
    expect(noLeida(fila({}), ix)).toBe(true)
    expect(noLeida(fila({ ultima_entrada_at: '2026-12-01T10:00:00Z' }), ix)).toBe(true)
  })

  it('un «hasta» anterior al «desde» no la resucita', () => {
    const ix = indiceLeido({ desde: DESDE, filas: [{ id: 'c', hasta: '2026-12-01T00:00:00Z', sin_leer: false }] })
    expect(noLeida(fila({ ultima_entrada_at: '2026-12-17T08:00:00Z' }), ix)).toBe(false)
  })
})

describe('cifras por vista', () => {
  const lista = [
    fila({ id: '1', responsable: YO }),
    fila({ id: '2', responsable: YO, ultima_entrada_at: '2026-12-17T08:00:00Z' }),
    fila({ id: '3', canal: 'whatsapp' }),
    fila({ id: '4', estado: 'cerrada' }),
    fila({ id: '5', registro_id: null }),
  ]
  const ix = indiceLeido({ desde: DESDE, filas: [{ id: '3', hasta: '2026-12-17T10:00:00Z', sin_leer: false }] })

  it('cuenta solo las sin leer, en cada vista en la que entran', () => {
    const n = sinLeerPorVista(lista, YO, 'todo', ix)
    expect(n).toMatchObject({ mias: 1, abiertas: 2, sin_contestar: 2, cerradas: 1, por_clasificar: 1 })
  })

  it('con el filtro de canal', () => {
    expect(sinLeerPorVista(lista, YO, 'whatsapp', ix).abiertas).toBe(0)
    expect(sinLeerPorVista(lista, YO, 'correo', ix).abiertas).toBe(2)
  })

  it('sin lo leído cargado, todo a cero', () => {
    expect(sinLeerPorVista(lista, YO, 'todo', null).abiertas).toBe(0)
  })
})

describe('marcar', () => {
  const base: Leidos = { desde: DESDE, filas: [{ id: 'a', hasta: '2026-12-17T10:00:00Z', sin_leer: false }] }

  it('no leída: pone la marca sin olvidar hasta dónde leyó', () => {
    const l = aplicarMarca(base, [{ id: 'a', ultima_entrada_at: '2026-12-17T10:00:00Z' }], false)
    expect(l.filas).toEqual([{ id: 'a', hasta: '2026-12-17T10:00:00Z', sin_leer: true }])
    expect(noLeida({ id: 'a', ultima_entrada_at: '2026-12-17T10:00:00Z' }, indiceLeido(l))).toBe(true)
  })

  it('leída: hasta su última entrada y sin la marca; también una que no tenía fila', () => {
    const l = aplicarMarca(aplicarMarca(base, [{ id: 'a', ultima_entrada_at: null }], false),
      [{ id: 'a', ultima_entrada_at: '2026-12-17T11:00:00Z' }, { id: 'b', ultima_entrada_at: '2026-12-17T12:00:00Z' }], true)
    expect(l.filas).toEqual([
      { id: 'a', hasta: '2026-12-17T11:00:00Z', sin_leer: false },
      { id: 'b', hasta: '2026-12-17T12:00:00Z', sin_leer: false },
    ])
    const ix = indiceLeido(l)
    expect(noLeida({ id: 'a', ultima_entrada_at: '2026-12-17T11:00:00Z' }, ix)).toBe(false)
    expect(noLeida({ id: 'b', ultima_entrada_at: '2026-12-17T12:00:00Z' }, ix)).toBe(false)
  })

  it('leída no echa atrás lo leído', () => {
    const l = aplicarMarca(base, [{ id: 'a', ultima_entrada_at: '2026-12-17T09:30:00Z' }], true)
    expect(l.filas[0].hasta).toBe('2026-12-17T10:00:00Z')
  })

  it('el aviso dice qué ha hecho', () => {
    expect(avisoMarca(1, false, 'Ana Inventada')).toBe('Marcada como no leída: Ana Inventada.')
    expect(avisoMarca(1, true)).toBe('Marcada como leída 1 conversación.')
    expect(avisoMarca(12, true)).toBe('Marcadas como leídas 12 conversaciones.')
  })
})
