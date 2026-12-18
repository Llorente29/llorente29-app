// tests/unit/modules/conta/crm/cobranzaReclamar.test.ts
//
// CBV3 · Cobranza viva · «Reclamar» desde la fila pide a conta-recobro-enviar LO MISMO que «Reclamar ahora» de Recibos y
// cobros: el recibo de la fila (reciboRecobro), el importe de totalAPagar (con el recargo) y la misma referencia. Y no
// elige por nadie cuando hay más de un recibo que reclamar. Datos inventados.
import { describe, expect, it } from 'vitest'
import { avisoQueSale, filaDelCliente, fraseDelReclamo, fraseGenerada, frasePromesa, mesesAMirar, pedidoDe, referenciaDe } from '@/modules/conta/crm/cobranza/reclamar'
import { totalAPagar, vistaDelAviso } from '@/modules/conta/facturacion/recibos/reclamar'
import type { FilaRecibo } from '@/modules/conta/facturacion/recibos/modelo'
import { estadoDe, filasDeLista, type ListaBase } from '@/modules/conta/crm/cobranza/modelo'

const fila = (x: Partial<FilaRecibo> = {}): FilaRecibo => ({
  clave: 'r3', reciboId: 'r3', numero: '2026-12/0003', partyId: 'p3', nombre: 'CAMBIOS DE EJEMPLO SL', sinFicha: false, anulado: false, fase: 'aviso',
  debeCent: 27830, recargoCent: 200, arrastradoCent: 0, mes: '2026-12', devueltoEl: '2026-12-04', correo: 'cliente3@ejemplo.test', movil: null,
  reciboRecobro: 'r1', parada: null,
  ...x,
} as FilaRecibo)

const VIAS = { tarjeta: false, bizum: false, transferencia: true, domiciliacion: false }
const correo = (f: FilaRecibo) => vistaDelAviso(f, {
  empresa: 'Gestoría de Prueba Norte', iban: 'ES0099990000000000007181', textos: null, tipo: 'aviso', n: 1, de: 3, suspensionDia: null, vias: VIAS,
})

describe('CBV3 · el pedido es el de «Reclamar ahora»', () => {
  it('importe = totalAPagar (lo que debe más el recargo), en un caso con recargo', () => {
    const f = fila({ debeCent: 12100, recargoCent: 350 })
    expect(pedidoDe(f).importeCent).toBe(totalAPagar(f))
    expect(pedidoDe(f).importeCent).toBe(12450)
  })

  it('el recibo es el reciboRecobro de la fila (el de su cuota devuelta más antigua), no el del mes', () => {
    expect(pedidoDe(fila({ reciboId: 'r3', reciboRecobro: 'r1' })).recibo).toBe('r1')
  })

  it('la referencia es la del correo que compone Recibos y cobros (vistaDelAviso): «REC AAAA-MM/NNNN» o ninguna', () => {
    const conNumero = fila({ numero: '2026-12/0003' })
    expect(referenciaDe(conNumero)).toBe('REC 2026-12/0003')
    expect(correo(conNumero).texto).toContain(referenciaDe(conNumero)!)
    const sinNumero = fila({ numero: 'Por facturar' })
    expect(referenciaDe(sinNumero)).toBeNull()
    expect(correo(sinNumero).texto).not.toContain('REC ')
  })
})

describe('CBV3 · qué fila se reclama', () => {
  it('la única del cliente que se puede reclamar', () => {
    const e = filaDelCliente([fila({ clave: 'a', partyId: 'otro' }), fila({ clave: 'b' })], 'p3')
    expect(e?.fila?.clave).toBe('b')
  })

  it('con dos que se pueden reclamar, no elige: manda a Recibos y cobros', () => {
    const e = filaDelCliente([fila({ clave: 'a' }), fila({ clave: 'b' })], 'p3')
    expect(e).toEqual({ fila: null, porque: 'Tiene 2 recibos por reclamar: elige cuál en Recibos y cobros.' })
  })

  it('si no se puede, dice por qué (puedeReclamar)', () => {
    expect(filaDelCliente([fila({ parada: 'pausado' })], 'p3')?.porque).toContain('en pausa')
    expect(filaDelCliente([fila({ correo: null })], 'p3')?.porque).toContain('no tiene correo ni móvil')
  })

  it('si el cliente no tiene fila ese mes, null (se mira el anterior)', () => {
    expect(filaDelCliente([fila({ partyId: 'otro' })], 'p3')).toBeNull()
  })
})

describe('CBV3 · lo que dice el diálogo antes de enviar', () => {
  it('el aviso que saldría: el siguiente al último enviado', () => {
    expect(avisoQueSale(null)).toBe('el primer aviso')
    expect(avisoQueSale({ n: 1, de: 3, at: '2026-12-10T09:00:00Z' })).toBe('el aviso 2 de 3')
    expect(avisoQueSale({ n: 3, de: 3, at: '2026-12-10T09:00:00Z' })).toContain('ninguno más')
  })

  it('la frase con cliente, importe y recibo', () => {
    const p = pedidoDe(fila({ debeCent: 12100, recargoCent: 350 }))
    expect(fraseDelReclamo(p, { n: 1, de: 3, at: '2026-12-10T09:00:00Z' }))
      .toBe('Sale el aviso 2 de 3 a CAMBIOS DE EJEMPLO SL por 124,50 € (recibo 2026-12/0003).')
  })

  it('los meses que se miran: del de hoy hacia atrás hasta el de la deuda más antigua', () => {
    expect(mesesAMirar('2027-01-08', 5)).toEqual(['2027-01'])
    expect(mesesAMirar('2027-01-08', 45)).toEqual(['2027-01', '2026-12', '2026-11'])
    expect(mesesAMirar('2027-01-08', 4000)).toHaveLength(6)
  })
})

describe('CBV3 · la propuesta de suspensión', () => {
  it('«a suspensión» lleva el día (Madrid) del último aviso; las demás, ninguno', () => {
    const lista: ListaBase = {
      tarea_id: 't', mes: '2027-01', responsable: 'Responsable Inventada', abierta_el: '2027-01-01', hoy: '2027-01-08', cartera: 1,
      empresas: [{ company_id: 'e1', empresa: 'Empresa Inventada', hoy: '2027-01-08', cobros_sin_cuota: [], cuotas: [
        { gc_id: 'PM1', recibo_id: 'r1', party_id: 'p1', cliente: 'Cliente Inventado Uno SL', mes: '2026-12', cent: 12100, estado_gc: 'failed', fecha: '2026-12-05', devuelto_el: '2026-12-10' },
      ] }],
      // 23:30 UTC del 31/12 es ya el 01/01 en Madrid (regla 4).
      clientes: [{ party_id: 'p1', nombre: 'Cliente Inventado Uno SL', aviso: { n: 3, de: 3, at: '2026-12-31T23:30:00Z' }, suspendido_desde: null, gestion: null }],
    }
    const f = filasDeLista(lista, [])
    expect(f.map((x) => [x.estado, x.propuestaSuspensionDesde])).toEqual([['a_suspension', '01/01']])
    expect(estadoDe(100, lista.clientes[0], [], '2027-01-08').estado).toBe('a_suspension')
  })
})

describe('CBV3 · las frases de la tarjeta y de la promesa', () => {
  it('generar dice qué creó y qué ya estaba', () => {
    expect(fraseGenerada({ mes: '2026-12', creadas: 4, ya_estaban: 0, sin_deuda: 0 }))
      .toBe('Creadas 4 tareas de 12/2026: una por responsable con clientes que deben. Ya existían 0.')
    expect(fraseGenerada({ mes: '2026-12', creadas: 0, ya_estaban: 4, sin_deuda: 1 }))
      .toBe('Creadas 0 tareas de 12/2026: una por responsable con clientes que deben. Ya existían 4. 1 responsable no tiene clientes que deban: sin tarea.')
  })
  it('CRMCSR · generar dice a dónde van los clientes con deuda sin responsable, y avisa si no hay deuda', () => {
    expect(fraseGenerada({ mes: '2026-12', creadas: 2, ya_estaban: 0, sin_deuda: 0, sin_responsable: { clientes: 7 } }))
      .toBe('Creadas 2 tareas de 12/2026 · 7 clientes con deuda sin responsable van a la tarea «Sin responsable»: asígnalos en Reparto y usuarios. Ya existían 0.')
    expect(fraseGenerada({ mes: '2026-12', creadas: 1, ya_estaban: 0, sin_deuda: 0, sin_responsable: { clientes: 1 } }))
      .toContain('· 1 cliente con deuda sin responsable va a la tarea «Sin responsable»')
    expect(fraseGenerada({ mes: '2026-12', creadas: 0, ya_estaban: 0, sin_deuda: 0, sin_responsable: { clientes: 0 } }))
      .toBe('No hay clientes con deuda ahora mismo (Devoluciones de GoCardless desde 01/11 y deuda anterior apuntada)')
  })
  it('la promesa avisa de que los avisos de Recibos y cobros no se enteran', () => {
    expect(frasePromesa('2027-01-15')).toBe('Promesa apuntada para el 15/01. Ojo: los avisos de Recibos y cobros no se enteran. Para que no le salga el siguiente aviso, pausa sus avisos en Recibos y cobros.')
  })
})
