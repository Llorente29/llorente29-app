// tests/unit/modules/conta/crm/cobranzaViva.test.ts
//
// CBV1 · Cobranza viva · El modelo de la lista de una tarea de cobranza. Datos inventados.
import { describe, expect, it } from 'vitest'
import {
  cuentaPorEstado, filasDeLista, ordenar, ORIGEN_DEUDA, resumenDe, type ListaBase,
} from '@/modules/conta/crm/cobranza/modelo'
import { teDebenHoy } from '@/modules/conta/facturacion/recibos/teDeben'
import { cuotasDeLista } from '@/modules/conta/crm/cobranza/modelo'

const cuota = (o: Partial<Record<string, unknown>>) => ({
  gc_id: 'PM1', recibo_id: null, party_id: 'p1', cliente: 'Cliente Inventado Uno SL', codigo: null, mes: '2026-11',
  estado_gc: 'failed', fecha: '2026-11-05', devuelto_el: '2026-11-10', cent: 12100, motivo: 'Fondos insuficientes',
  concepto: null, pagado_por: null, pagado_el: null, correo: null, ...o,
})

function lista(cuotas: Record<string, unknown>[], extra: Partial<ListaBase> = {}, sinCuota: Record<string, unknown>[] = []): ListaBase {
  return {
    tarea_id: 't1', mes: '2026-12', responsable: 'Responsable Inventada', abierta_el: '2026-12-31', hoy: '2027-01-08', cartera: 5,
    empresas: [{ company_id: 'e1', empresa: 'Empresa Inventada', hoy: '2027-01-08', cuotas, cobros_sin_cuota: sinCuota }],
    clientes: [
      { party_id: 'p1', nombre: 'Cliente Inventado Uno SL', aviso: { n: 2, de: 3, at: '2026-12-12T09:00:00Z' }, suspendido_desde: null,
        gestion: { tipo: 'llamada', texto: 'Dice que paga el viernes.', at: '2027-01-05T10:00:00Z' } },
      { party_id: 'p2', nombre: 'Cliente Inventado Dos SL', aviso: null, suspendido_desde: '2026-12-20T10:00:00Z', gestion: null },
      { party_id: 'p3', nombre: 'Cliente Inventado Tres SL', aviso: null, suspendido_desde: null, gestion: null },
    ],
    ...extra,
  }
}

describe('CBV1 · filas de la lista viva', () => {
  it('quien debe sale con su importe, antigüedad, carta y última gestión', () => {
    const [f] = filasDeLista(lista([cuota({})]))
    expect(f).toMatchObject({ partyId: 'p1', debeCent: 12100, cuotas: 1, estado: 'por_reclamar', carta: 'Aviso 2 de 3 · 12/12' })
    expect(f.dias).toBe(59) // del 10/11/2026 al 08/01/2027
    expect(f.gestion).toBe('Llamada del 05/01: Dice que paga el viernes.')
  })

  it('suspendido es baja/moroso', () => {
    const [f] = filasDeLista(lista([cuota({ gc_id: 'PM2', party_id: 'p2', cent: 15900 })]))
    expect(f.estado).toBe('baja_moroso')
    expect(f.carta).toBe('Sin carta')
  })

  it('se tacha solo cuando entra el cobro después de abrir la tarea; lo pagado antes no sale', () => {
    const filas = filasDeLista(lista([
      cuota({ gc_id: 'PM3', party_id: 'p3', pagado_por: 'banco', pagado_el: '2027-01-04' }),
      cuota({ gc_id: 'PM4', party_id: 'p2', pagado_por: 'banco', pagado_el: '2026-12-15' }),
    ]))
    expect(filas).toHaveLength(1)
    expect(filas[0]).toMatchObject({ partyId: 'p3', estado: 'cobrado', debeCent: 0, cobradoCent: 12100, cobradoEl: '2027-01-04' })
  })

  it('la anulada en GoCardless no es deuda', () => {
    expect(filasDeLista(lista([cuota({ estado_gc: 'cancelled' })]))).toHaveLength(0)
  })

  it('la deuda anterior apuntada cuenta, sin recargo', () => {
    const [f] = filasDeLista(lista([cuota({ gc_id: 'deuda:x1', estado_gc: 'deuda_anterior', fecha: '2026-09-30', devuelto_el: null, cent: 30000 })]))
    expect(f.debeCent).toBe(30000)
  })

  it('misma vara que «Te deben» (regla 31): la suma de la lista es la de teDebenHoy con las mismas cuotas', () => {
    const l = lista([
      cuota({}),
      cuota({ gc_id: 'PM2', party_id: 'p2', cent: 15900 }),
      cuota({ gc_id: 'PM5', party_id: 'p1', mes: '2026-12', fecha: '2026-12-05', devuelto_el: '2026-12-09', cent: 4500 }),
      cuota({ gc_id: 'PM6', party_id: 'p3', pagado_por: 'banco', pagado_el: '2027-01-02' }),
    ], {}, [{ party_id: 'p1', via: 'transferencia', fecha: '2026-12-20', cent: 2000 }])
    const r = resumenDe(filasDeLista(l), l.abierta_el)
    expect(r.debeCent).toBe(teDebenHoy(cuotasDeLista(l)).cent)
    expect(r.debeCent).toBe(12100 + 15900 + 4500)
  })
})

describe('CBV1 · orden y resumen', () => {
  const l = lista([
    cuota({ gc_id: 'A', party_id: 'p1', cent: 5000, devuelto_el: '2026-12-20' }),
    cuota({ gc_id: 'B', party_id: 'p2', cent: 2000, devuelto_el: '2026-11-10' }),
    cuota({ gc_id: 'C', party_id: 'p3', pagado_por: 'otra_via', pagado_el: '2027-01-03' }),
  ])
  const filas = filasDeLista(l)

  it('por importe o por antigüedad; lo cobrado siempre al final y nada se esconde (regla 7)', () => {
    expect(ordenar(filas, 'importe').map((f) => f.partyId)).toEqual(['p1', 'p2', 'p3'])
    expect(ordenar(filas, 'antiguedad').map((f) => f.partyId)).toEqual(['p2', 'p1', 'p3'])
    expect(ordenar(filas, 'importe')).toHaveLength(3)
  })

  it('el resumen en una línea, con cifras', () => {
    expect(resumenDe(filas, l.abierta_el).frase).toBe('2 clientes · 70,00 € · 1 cobrado desde el 31/12 · 1 baja/moroso')
    expect(cuentaPorEstado(filas)).toEqual({ cobrado: 1, a_suspension: 0, baja_moroso: 1, justificante: 0, prometido: 0, por_reclamar: 1 })
  })

  it('dice de dónde sale la deuda', () => {
    expect(ORIGEN_DEUDA).toContain('Devoluciones de GoCardless desde 01/11 y deuda anterior apuntada')
  })
})
