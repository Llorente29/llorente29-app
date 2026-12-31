import { describe, expect, it } from 'vitest'
import { AVISO_DUDOSO, decidir, pasosDe, seguirOrden, tandaSiguiente, type ClienteDeOrden, type EstadoDeOrden, type Paradero, type Paso, type Piezas } from '../../../../../../supabase/functions/_shared/cobro/ordenUnica.ts'
import { comoQuedaLaPausa, queHacerConElAviso } from '../../../../../../supabase/functions/_shared/cobro/permisoOrden.ts'

const cliente = (id: string, x: Partial<ClienteDeOrden> = {}): ClienteDeOrden => ({ party_id: id, cliente: `Cliente ${id}`, total_cent: 6050, nota_cent: 6050, pausas: [], hechos: [], empezado: null, fuera: null, espera: false, recibo_id: `r-${id}`, ahora_cent: 6050, parado: null, ...x })
const conPausa = { pausas: [{ gc_id: 'SB1', cent: 6050 }] }

describe('UB1 · qué le toca a cada cliente', () => {
  it('nota, aviso, pausa (solo si tiene) y cargo; quien no lleva nota, nada', () => {
    expect(pasosDe(cliente('a', conPausa))).toEqual(['nota', 'aviso', 'pausa', 'cargo'])
    expect(pasosDe(cliente('b'))).toEqual(['nota', 'aviso', 'cargo'])
    expect(decidir(cliente('c', { nota_cent: 0, ahora_cent: null }))).toEqual({ tipo: 'hecho' })
  })
  it('un aviso empezado del que no consta que saliera no se repite: fuera', () => {
    expect(decidir(cliente('a', { hechos: ['nota'], empezado: 'aviso' }))).toEqual({ tipo: 'fuera', motivo: AVISO_DUDOSO, nuevo: true })
  })
  it('una pausa o un cargo empezados sí se repiten: GoCardless no los duplica', () => {
    expect(decidir(cliente('a', { ...conPausa, hechos: ['nota', 'aviso'], empezado: 'pausa' }))).toEqual({ tipo: 'siguiente', paso: 'pausa' })
    expect(decidir(cliente('a', { hechos: ['nota', 'aviso'], empezado: 'cargo' }))).toEqual({ tipo: 'siguiente', paso: 'cargo' })
  })
  it('otro importe o su nota parada: fuera él; ya cargado, no se discute', () => {
    expect(decidir(cliente('a', { ahora_cent: 6051 })).tipo).toBe('fuera')
    expect(decidir(cliente('a', { parado: 'su nota se ha anulado' }))).toMatchObject({ tipo: 'fuera', motivo: 'su nota se ha anulado' })
    expect(decidir(cliente('a', { hechos: ['nota', 'aviso', 'cargo'], ahora_cent: 1, parado: 'x' }))).toEqual({ tipo: 'hecho' })
  })
  it('la tanda es del paso más atrasado, y quien espera no frena a los demás', () => {
    const t = tandaSiguiente([cliente('a', { hechos: ['nota'], espera: true }), cliente('b', { hechos: ['nota', 'aviso'] }), cliente('c', { hechos: ['nota'] })])
    expect(t).toMatchObject({ paso: 'aviso', clientes: [{ party_id: 'c' }] })
    expect(tandaSiguiente(Array.from({ length: 25 }, (_, i) => cliente(`x${i}`, { hechos: ['nota'] })))!.clientes).toHaveLength(10)
  })
})

/** Una base, un Gmail y un GoCardless de mentira. `corte`: en qué envío se cae el servidor, antes o después de que salga. */
function mundo(clientes: ClienteDeOrden[], corte: { en: number; despues: boolean } | null = null) {
  const e: EstadoDeOrden = { id: 'o', company_id: 'e', mes: '2041-01', estado: 'en_marcha', dicho_por: 'j', dicho_por_name: 'Julio', clientes }
  const salidas: string[] = []
  let ocupada = false, envios = 0
  const de = (id: string) => e.clientes.find((c) => c.party_id === id)!
  const sale = (paso: Paso) => async (cs: ClienteDeOrden[]) => {
    for (const c of cs) {
      const suyo = de(c.party_id)
      suyo.empezado = paso
      const yo = ++envios
      if (corte?.en === yo && !corte.despues) throw new Error('corte')
      // Repetir una pausa o un cargo no lo duplica (la clave de repetición); un correo sí se duplicaría.
      const s = `${paso}:${c.party_id}`
      if (paso === 'aviso' || !salidas.includes(s)) salidas.push(s)
      if (corte?.en === yo) throw new Error('corte')
      suyo.hechos = [...suyo.hechos, paso]; suyo.empezado = null
    }
    return null
  }
  const p: Piezas = {
    turno: async () => { if (ocupada) return false; ocupada = true; return true },
    soltar: async () => { ocupada = false },
    estado: async () => structuredClone(e),
    apuntar: async (c, _paso, que, motivo) => { const s = de(c.party_id); if (que === 'fuera') s.fuera = motivo; else { s.espera = true } },
    notas: async (cs) => { for (const c of cs) de(c.party_id).hechos = ['nota']; return null },
    avisar: sale('aviso'), pausar: sale('pausa'), cargar: sale('cargo'),
    acabar: async () => { e.estado = 'acabada'; ocupada = false },
  }
  return { e, p, salidas, caduca: () => { ocupada = false } }
}
async function hastaElFinal(m: ReturnType<typeof mundo>): Promise<number> {
  for (let i = 1; i < 60; i++) {
    let como: Paradero | 'corte'
    try { como = await seguirOrden(m.p) } catch { como = 'corte'; expect(await seguirOrden(m.p)).toBe('ocupada'); m.caduca() }
    if (como === 'acabada') return i
  }
  throw new Error('no acaba')
}

describe('UB1 · un mes entero, cortado en cada punto y reanudado', () => {
  const tres = () => [cliente('a', conPausa), cliente('b'), cliente('c', { ...conPausa, hechos: [] }), cliente('d', { nota_cent: 0, ahora_cent: null })]
  it('sin cortes: un aviso, sus pausas y un cargo por cliente, en ese orden', async () => {
    const m = mundo(tres())
    await hastaElFinal(m)
    expect(m.salidas).toEqual(['aviso:a', 'aviso:b', 'aviso:c', 'pausa:a', 'pausa:c', 'cargo:a', 'cargo:b', 'cargo:c'])
  })
  for (const despues of [false, true]) for (let en = 1; en <= 8; en++) {
    it(`cortado en el envío ${en}, ${despues ? 'después' : 'antes'} de salir: nada sale dos veces y nadie se carga sin su aviso`, async () => {
      const m = mundo(tres(), { en, despues })
      await hastaElFinal(m)
      expect(new Set(m.salidas).size).toBe(m.salidas.length)
      for (const c of m.e.clientes) {
        if (m.salidas.includes(`cargo:${c.party_id}`)) expect(m.salidas).toContain(`aviso:${c.party_id}`)
        expect(decidir(c).tipo === 'hecho' || !!c.fuera).toBe(true)
      }
      // Solo un aviso cortado deja a alguien fuera, y solo a él.
      expect(m.e.clientes.filter((c) => c.fuera).length).toBe(en <= 3 ? 1 : 0)
    })
  }
  it('un cerrojo cerrado no deja fuera a nadie: se dice y se espera', async () => {
    const m = mundo(tres())
    m.p.avisar = async () => 'los avisos están cerrados'
    expect(await seguirOrden(m.p)).toBe('sigue')
    expect(await seguirOrden(m.p)).toBe('espera')
    expect(m.e.clientes.every((c) => !c.fuera && !c.espera)).toBe(true)
  })
  it('si la función contesta y no ha pasado nada con ninguno, cuenta como intento', async () => {
    const m = mundo([cliente('a', { hechos: ['nota', 'aviso'] })])
    m.p.cargar = async () => null
    expect(await seguirOrden(m.p)).toBe('espera')
    expect(m.e.clientes[0].espera).toBe(true)
  })
})

describe('UB1 · lo que no salió', () => {
  it('un aviso solo se repite si es seguro que no salió', () => {
    expect(queHacerConElAviso({ tipo: 'otro', pasajero: true })).toBe('reintentar')
    expect(queHacerConElAviso({ tipo: 'otro', dudoso: true })).toBe('fuera')
    expect(queHacerConElAviso({ tipo: 'limite' })).toBe('esperar')
    expect(queHacerConElAviso({ tipo: 'otro' })).toBe('fuera')
  })
  it('pausado cuando lo están todas las suyas; otro importe, fuera; una sin respuesta, se reintenta', () => {
    const dos = [{ gc_id: 'SB1', cent: 100 }, { gc_id: 'SB2', cent: 200 }]
    expect(comoQuedaLaPausa(dos, [{ id: 'SB1', estado: 'hecha' }, { id: 'SB2', estado: 'saltada', estado_gc: 'paused' }])).toEqual({ que: 'hecho', porque: null })
    expect(comoQuedaLaPausa(dos, [{ id: 'SB1', estado: 'hecha' }, { id: 'SB2', estado: 'saltada', estado_gc: 'active', importe_cent: 201 }])?.que).toBe('fuera')
    expect(comoQuedaLaPausa(dos, [{ id: 'SB1', estado: 'hecha' }])?.que).toBe('reintentar')
    expect(comoQuedaLaPausa(dos, [{ id: 'SB1', estado: 'hecha' }, { id: 'SB2', estado: 'fallo', porque: 'x' }])?.que).toBe('reintentar')
    expect(comoQuedaLaPausa(dos, [{ id: 'SB1', estado: 'saltada', estado_gc: 'active', todo: true }])).toBeNull()
  })
})
