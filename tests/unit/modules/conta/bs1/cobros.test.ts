// BS1 · Los cobros en la pestaña de Bitrix: la misma lectura y el mismo montaje que la ficha de Sumied, la cuota en los
// tres programas y los cambios. Clientes, importes y nombres inventados (T11).
import { describe, expect, it } from 'vitest'
import { leerFilasNota } from '../../../../../supabase/functions/_shared/cobro/filasNota'
import { cambiosDelCliente } from '../../../../../supabase/functions/conta-bitrix-pestana/cambios'
import { conCobrosNuevos, leerBs1 } from '../../../../../supabase/functions/conta-bitrix-pestana/bs1'
import { modeloCobros } from '../../../../../src/publicas/bitrixCobros'
import { clientes, Q, respuesta } from '../../../../e2e/conta/gb/respuesta'
import { base } from './base'

const HOY = '2026-11-20'
const PANTALLA = clientes.clientes as unknown as Record<string, unknown>[]

describe('BS1 · lectura', () => {
  it('todo lo que lee va filtrado por la cuenta (regla 9)', async () => {
    const b = base()
    await leerBs1({ db: b.db, cuenta: 'cuenta', cliente: '1', hoy: HOY, pantalla: clientes, leerFicha: async () => null })
    expect(b.consultas.length).toBeGreaterThan(10)
    for (const c of b.consultas) expect(c.filtros, c.tabla).toContain('account_id=cuenta')
  })

  it('un fallo de lectura se dice, no se enseña una cifra a medias', async () => {
    const b = base({}, 'conta_gc_cobro_no')
    await expect(leerFilasNota(b.db.from, (que) => new Error(que), { cuenta: 'cuenta', partyId: '1', hoy: HOY, deLaPantalla: PANTALLA.slice(0, 1) })).resolves.toBeTruthy()
    const mal = base({}, 'conta_recibo')
    await expect(leerFilasNota(mal.db.from, (que) => new Error(que), { cuenta: 'cuenta', partyId: '1', hoy: HOY, deLaPantalla: [] }))
      .rejects.toThrow('No se ha podido leer sus notas de cargo')
  })

  it('lo nuevo, solo en la ficha de prueba', () => {
    expect(conCobrosNuevos('crm.asesoriaqbo.es', 'empresa', '1495')).toBe(true)
    expect(conCobrosNuevos('crm.asesoriaqbo.es', 'contacto', '1495')).toBe(false)
    expect(conCobrosNuevos('crm.asesoriaqbo.es', 'empresa', '1496')).toBe(false)
  })
})

describe('BS1 · lo que enseña la pestaña', () => {
  const conGc = async () => {
    const b = base({
      conta_cobro_cliente: [{ company_id: Q, gc_cliente_id: 'CU-1' }],
      conta_cobro_gocardless: [{ company_id: Q, cobro_real: false }],
      conta_gc_mandato: [{ company_id: Q, gc_id: 'MD1' }],
      conta_gc_suscripcion: [{ company_id: Q, gc_id: 'S1', gc_cliente_id: 'CU-1', nombre: 'GESTORIA', importe: 496.10, intervalo: 'monthly', cada: 1, estado: 'active', proximo_cobro_fecha: '2026-12-04' }],
    })
    return leerBs1({ db: b.db, cuenta: 'cuenta', cliente: '1', hoy: HOY, pantalla: clientes, leerFicha: async () => null })
  }

  it('donde cobra GoCardless, el próximo cobro es el de GoCardless y manda él', async () => {
    const m = modeloCobros(respuesta({ bs1: await conGc() }), HOY)
    if (!m || 'fallo' in m) throw new Error('sin cobros')
    expect(m.proximos).toHaveLength(1)
    expect(m.proximos[0]).toMatchObject({ titulo: 'Próximo cobro: 4 de diciembre', total: '496,10 €', marca: 'Lo cobra GoCardless' })
    expect(m.cuota).toBe('496,10 €')
    expect(m.manda).toBe('GoCardless')
    expect(m.programas.map((p) => p.nombre)).toEqual(['Sumied', 'Bitrix', 'GoCardless'])
    expect(m.programas[2]).toMatchObject({ importe: '496,10 €', estado: 'Coincide', bien: true })
    expect(m.programas[1]).toMatchObject({ importe: '—', bien: false })
  })

  it('la casilla de Bitrix con otro importe dice cuánto se separa', async () => {
    const bs1 = { ...(await conGc()), casilla: { texto: '506,10|EUR' } }
    const m = modeloCobros(respuesta({ bs1 }), HOY)
    if (!m || 'fallo' in m) throw new Error('sin cobros')
    expect(m.programas[1]).toMatchObject({ importe: '506,10 €', estado: '10,00 € más que lo que se cobra', bien: false })
  })

  it('sin la parte nueva, la pestaña queda como estaba; si falló, lo dice', () => {
    expect(modeloCobros(respuesta(), HOY)).toBeNull()
    expect(modeloCobros(respuesta({ bs1: { fallo: 'No se ha podido.' } }), HOY)).toEqual({ fallo: 'No se ha podido.' })
  })
})

describe('BS1 · cambios del cliente', () => {
  const linea = (x: Record<string, unknown>) => ({ tabla: 'conta_linea', accion: 'alta', quien: 'u1', quien_name: 'Persona Prueba', antes: null, despues: { company_id: Q }, cuando: '2026-11-10T10:00:00Z', ...x })
  const sin = { preciosPorMes: [], extras: [], desdeBitrix: [], aprobaciones: [] }

  it('dice dónde se hizo y si ya está aprobado', () => {
    const r = cambiosDelCliente({ ...sin,
      gestoria: [linea({}), linea({ cuando: '2026-11-18T10:00:00Z', accion: 'borrado', despues: null, antes: { company_id: Q } })],
      desdeBitrix: [{ hecho_por: 'u1', hecho_at: '2026-11-18T10:00:00Z' }], aprobaciones: [{ company_id: Q, mes: '2026-12', aprobada_at: '2026-11-15T09:00:00Z' }] })
    expect(r.map((c) => [c.que, c.donde, c.aprobado])).toEqual([['Servicio quitado', 'Bitrix', false], ['Servicio nuevo', 'Sumied', true]])
  })

  it('aprobar enero no aprueba un precio que empieza en febrero', () => {
    const r = cambiosDelCliente({ ...sin, gestoria: [linea({ desde_mes: '2027-02-01' })], aprobaciones: [{ company_id: Q, mes: '2027-01', aprobada_at: '2026-11-15T09:00:00Z' }] })
    expect(r[0]!.aprobado).toBe(false)
  })

  it('no cuenta lo que no lleva persona ni lo que solo toca la marca de GoCardless', () => {
    expect(cambiosDelCliente({ ...sin, gestoria: [linea({ quien: null }),
      linea({ accion: 'cambio', antes: { company_id: Q, suscripcion_gc_id: null }, despues: { company_id: Q, suscripcion_gc_id: 'S1' } })] })).toEqual([])
  })
})
