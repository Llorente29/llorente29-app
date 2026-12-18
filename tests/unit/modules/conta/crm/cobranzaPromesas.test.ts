// tests/unit/modules/conta/crm/cobranzaPromesas.test.ts
//
// CBV4 · Cobranza viva · Seguimiento de las promesas de pago: pendiente hasta su fecha, cumplida (cobrado lo prometido, o todo,
// hasta fecha + 2 días), cumplida en parte (con lo que falta) o incumplida. Fechas en Europe/Madrid (23:30 UTC ya es otro día).
// Lo cobrado y lo que se debe salen de las cuotas de conta_impagados con la MISMA regla que la base
// (_conta_crm_cobranza_pagos): la prueba SQL 20261218_cbv4_promesa_seguimiento_prueba.sql usa estas mismas cifras. Datos inventados.
import { describe, expect, it } from 'vitest'
import {
  centDeTexto, estadoDePromesa, filasDeLista, pagosDe, resumenDe, sumarDias, textoDeCent, textoDeGestionApuntada,
  type GestionBase, type ListaBase,
} from '@/modules/conta/crm/cobranza/modelo'

const cuota = (o: Record<string, unknown>) => ({
  gc_id: 'pm1', recibo_id: null, party_id: 'p1', cliente: 'Cliente Inventado Uno SL', mes: '2026-12', estado_gc: 'failed',
  fecha: '2026-12-02', devuelto_el: '2026-12-05', cent: 12000, motivo: null, pagado_por: null, pagado_el: null, ...o,
})
const lista = (cuotas: Record<string, unknown>[], hoy: string): ListaBase => ({
  tarea_id: 't1', mes: '2026-12', responsable: 'Responsable Inventada', abierta_el: '2026-12-01', hoy, cartera: 1,
  empresas: [{ company_id: 'e1', empresa: 'Empresa Inventada SL', hoy, cuotas, cobros_sin_cuota: [] }],
  clientes: [{ party_id: 'p1', nombre: 'Cliente Inventado Uno SL', aviso: null, suspendido_desde: null, gestion: null }],
})
const promesa = (o: Partial<GestionBase> = {}): GestionBase => ({
  id: 'g1', party_id: 'p1', tipo: 'promesa', fecha_promesa: '2027-01-15', importe_prometido_cent: 12000, nota: null,
  at: '2027-01-08T10:00:00Z', autor: 'Responsable Inventada', archivo: null, ...o,
})
const sinPagos = { cobradoCent: 0, debeCent: 12000 }

describe('CBV4 · estado de la promesa', () => {
  it('pendiente hasta su fecha (incluida la propia fecha)', () => {
    expect(estadoDePromesa(promesa(), sinPagos, '2027-01-10')?.estado).toBe('pendiente')
    expect(estadoDePromesa(promesa(), sinPagos, '2027-01-15')?.estado).toBe('pendiente')
  })
  it('el día siguiente a su fecha sin cobro: incumplida dd/mm', () => {
    const r = estadoDePromesa(promesa(), sinPagos, '2027-01-16')
    expect(r?.estado).toBe('incumplida')
    expect(r?.texto).toBe('Promesa incumplida 15/01')
  })
  it('cobrado lo prometido: cumplida, antes o después de la fecha', () => {
    expect(estadoDePromesa(promesa(), { cobradoCent: 12000, debeCent: 0 }, '2027-01-12')?.estado).toBe('cumplida')
    expect(estadoDePromesa(promesa(), { cobradoCent: 12000, debeCent: 0 }, '2027-01-20')?.estado).toBe('cumplida')
  })
  it('cobrado menos: cumplida en parte, con lo que falta', () => {
    const r = estadoDePromesa(promesa(), { cobradoCent: 5000, debeCent: 7000 }, '2027-01-16')
    expect(r).toMatchObject({ estado: 'parcial', faltaCent: 7000, texto: 'Promesa cumplida en parte: faltan 70,00 €' })
  })
  it('importe prometido menor que la deuda: cumplida si paga lo prometido, aunque siga debiendo', () => {
    const r = estadoDePromesa(promesa({ importe_prometido_cent: 5000 }), { cobradoCent: 5000, debeCent: 7000 }, '2027-01-20')
    expect(r?.estado).toBe('cumplida')
  })
  it('sin importe: se entiende todo lo que debía (lo cobrado más lo que aún debe)', () => {
    const g = promesa({ importe_prometido_cent: null })
    expect(estadoDePromesa(g, { cobradoCent: 12000, debeCent: 0 }, '2027-01-20')?.estado).toBe('cumplida')
    expect(estadoDePromesa(g, { cobradoCent: 4000, debeCent: 8000 }, '2027-01-20')).toMatchObject({ estado: 'parcial', faltaCent: 8000, importeCent: 12000 })
    expect(estadoDePromesa(g, sinPagos, '2027-01-20')?.estado).toBe('incumplida')
  })
  it('no es promesa: nada', () => {
    expect(estadoDePromesa(promesa({ tipo: 'llamada', fecha_promesa: null }), sinPagos, '2027-01-20')).toBeNull()
  })
})

describe('CBV4 · fechas en el límite (Europe/Madrid)', () => {
  const hoy = '2027-01-20'
  // La promesa se apunta el 08/01 a las 23:30 UTC = el 09/01 00:30 en Madrid. El día de pago EN su límite: 09/01 vale; 08/01 no.
  const g = promesa({ at: '2027-01-08T23:30:00Z' })
  it('un pago del 08/01 es anterior a la promesa de Madrid (09/01): no cuenta', () => {
    const l = lista([cuota({ pagado_por: 'banco', pagado_el: '2027-01-08' })], hoy)
    expect(filasDeLista(l, [g])[0]?.promesa?.cobradoCent).toBe(0)
  })
  it('un pago del 09/01 sí cuenta', () => {
    const l = lista([cuota({ pagado_por: 'banco', pagado_el: '2027-01-09' })], hoy)
    expect(filasDeLista(l, [g])[0]?.promesa?.estado).toBe('cumplida')
  })
  it('hasta fecha + 2: el 17/01 cuenta y el 18/01 no', () => {
    expect(sumarDias('2027-01-15', 2)).toBe('2027-01-17')
    const dentro = lista([cuota({ gc_id: 'a', pagado_por: 'banco', pagado_el: '2027-01-17' }), cuota({ gc_id: 'b', pagado_por: null, estado_gc: 'failed' })], hoy)
    const fuera = lista([cuota({ gc_id: 'a', pagado_por: 'banco', pagado_el: '2027-01-18' }), cuota({ gc_id: 'b', pagado_por: null })], hoy)
    expect(pagosDe(([] as never[]), 'p1', '2027-01-09', '2027-01-17')).toEqual({ cobradoCent: 0, debeCent: 0 })
    expect(filasDeLista(dentro, [g])[0]?.promesa?.cobradoCent).toBe(12000)
    expect(filasDeLista(fuera, [g])[0]?.promesa?.cobradoCent).toBe(0)
  })
  it('un cambio de año: 31/12 23:30 UTC es 01/01 en Madrid', () => {
    const nye = promesa({ at: '2026-12-31T23:30:00Z', fecha_promesa: '2027-01-05' })
    const l = lista([cuota({ pagado_por: 'banco', pagado_el: '2026-12-31' })], hoy)
    expect(filasDeLista(l, [nye])[0]?.promesa?.cobradoCent).toBe(0)
    const l2 = lista([cuota({ pagado_por: 'banco', pagado_el: '2027-01-01' })], hoy)
    expect(filasDeLista(l2, [nye])[0]?.promesa?.cobradoCent).toBe(12000)
  })
})

describe('CBV4 · pagos de la promesa (la misma regla que la base)', () => {
  const l = lista([
    cuota({ gc_id: 'ok', pagado_por: 'banco', pagado_el: '2027-01-12', cent: 3000 }),
    cuota({ gc_id: 'debe', cent: 9000 }),
    cuota({ gc_id: 'anulada', estado_gc: 'cancelled', cent: 500 }),
    cuota({ gc_id: 'cobrada-gc', estado_gc: 'confirmed', cent: 700 }),
    cuota({ gc_id: 'antigua', mes: '2026-10', cent: 800 }),
    cuota({ gc_id: 'deuda:1', estado_gc: 'deuda_anterior', cent: 2500, mes: '2026-11' }),
    cuota({ gc_id: 'ok', pagado_por: 'banco', pagado_el: '2027-01-12', cent: 3000 }),
  ], '2027-01-20')
  it('cobrado: las pagadas con día en la ventana; debe: las sin pago; anuladas, cobradas en GoCardless y de antes de noviembre, fuera; cada cuota, una vez', () => {
    const cuotas = filasDeLista(l, [promesa()])
    expect(cuotas[0]?.promesa).toMatchObject({ cobradoCent: 3000, importeCent: 12000 })
    expect(cuotas[0]?.debeCent).toBe(9000 + 2500)
  })
})

describe('CBV4 · paridad con la base (regla 31)', () => {
  // El MISMO caso que supabase/staging/sql/20261218_cbv4_promesa_seguimiento_prueba.sql (cliente 3): dos cuotas de 60,00 y 61,00 €,
  // una pagada el 13/12 con la promesa apuntada el 10/12 para el 14/12. La prueba SQL espera cobrado 6.000 y debe 6.100.
  it('cobrado 6.000 y debe 6.100: la misma cifra que _conta_crm_cobranza_pagos; cumplida en parte, faltan 61,00 €', () => {
    const l = lista([
      cuota({ gc_id: 'PMCBV4P3A', cent: 6000, pagado_por: 'otra_via', pagado_el: '2026-12-13', mes: '2026-12' }),
      cuota({ gc_id: 'PMCBV4P3B', cent: 6100, mes: '2026-12' }),
    ], '2026-12-15')
    const g = promesa({ fecha_promesa: '2026-12-14', importe_prometido_cent: 12100, at: '2026-12-10T09:00:00Z' })
    const f = filasDeLista(l, [g])[0]!
    expect(f.promesa).toMatchObject({ cobradoCent: 6000, faltaCent: 6100, estado: 'parcial' })
    expect(f.debeCent).toBe(6100)
  })
})

describe('CBV4 · el resumen y la fila', () => {
  it('«2 promesas pendientes · 1 incumplida»', () => {
    const cu = (id: string, p: string) => cuota({ gc_id: id, party_id: p, cliente: p })
    const l: ListaBase = {
      ...lista([cu('1', 'p1'), cu('2', 'p2'), cu('3', 'p3')], '2027-01-12'),
      clientes: ['p1', 'p2', 'p3'].map((p) => ({ party_id: p, nombre: p, aviso: null, suspendido_desde: null, gestion: null })),
    }
    const gs = [
      promesa({ id: 'a', party_id: 'p1', fecha_promesa: '2027-01-15' }),
      promesa({ id: 'b', party_id: 'p2', fecha_promesa: '2027-01-20' }),
      promesa({ id: 'c', party_id: 'p3', fecha_promesa: '2027-01-10' }),
    ]
    const r = resumenDe(filasDeLista(l, gs), l.abierta_el)
    expect(r.frase).toContain('2 promesas pendientes · 1 incumplida')
    expect([r.promesasPendientes, r.promesasIncumplidas, r.promesasEnParte]).toEqual([2, 1, 0])
  })
  it('singular, y sin promesas no dice nada', () => {
    const l = lista([cuota({})], '2027-01-12')
    expect(resumenDe(filasDeLista(l, [promesa()]), l.abierta_el).frase).toContain('1 promesa pendiente')
    expect(resumenDe(filasDeLista(l, []), l.abierta_el).frase).not.toContain('promesa')
  })
  it('la fila y el historial dicen el estado; el historial lleva el importe', () => {
    const l = lista([cuota({})], '2027-01-20')
    const f = filasDeLista(l, [promesa()])[0]!
    expect(f.promesa?.estado).toBe('incumplida')
    expect(f.promesas.g1?.texto).toBe('Promesa incumplida 15/01')
    expect(f.promesaIncumplida).toBe('15/01')
    expect(textoDeGestionApuntada(promesa())).toBe('Promesa de pago del 08/01 · 120,00 € · para el 15/01')
  })
  it('cumplida en parte: la fila no dice «incumplida»', () => {
    const l = lista([cuota({ gc_id: 'a', cent: 5000, pagado_por: 'banco', pagado_el: '2027-01-16' }), cuota({ gc_id: 'b', cent: 7000 })], '2027-01-20')
    const f = filasDeLista(l, [promesa()])[0]!
    expect(f.promesa).toMatchObject({ estado: 'parcial', faltaCent: 7000 })
    expect(f.promesaIncumplida).toBeNull()
  })
})

describe('CBV4 · importe del formulario', () => {
  it('lee importes con coma, con punto y con miles; rechaza vacío, cero y letras', () => {
    expect(centDeTexto('120,50')).toBe(12050)
    expect(centDeTexto('1.234,56 €')).toBe(123456)
    expect(centDeTexto('1234.5')).toBe(123450)
    expect(centDeTexto('1.234')).toBe(123400)
    expect(centDeTexto('')).toBeNull()
    expect(centDeTexto('0')).toBeNull()
    expect(centDeTexto('doce')).toBeNull()
    expect(textoDeCent(12000)).toBe('120,00')
  })
})
