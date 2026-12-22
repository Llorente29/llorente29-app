// tests/unit/modules/conta/crm/parteCobros.test.ts
//
// CLA1 · El parte de cobros de Clara: qué va a cada lote y qué necesita a una persona. Datos inventados.
import { describe, expect, it } from 'vitest'
import { parteDe, siguienteLaborable, tareaDeExcepcion } from '../../../../../src/modules/conta/crm/agentes/parteCobros'
import type { FilaRecibo, PropuestaBd } from '../../../../../src/modules/conta/facturacion/recibos/modelo'

const fila = (id: string, x: Partial<FilaRecibo> = {}): FilaRecibo => ({
  clave: id, partyId: `p-${id}`, reciboRecobro: `r-${id}`, numero: '2026-12/0001', nombre: `Cliente ${id}`, correo: 'c@ejemplo.test', movil: null, sinFicha: false, anulado: false, fase: 'aviso',
  debeCent: 5000, recargoCent: 200, arrastradoCent: 0, mesesAnteriores: [], parada: null, tocaHoy: { tipo: 'aviso', n: 1 }, propuestas: [], sinDineroA5Dias: false, diceDesde: null,
  cuotasDebe: [{ gcId: `g-${id}`, fecha: '2026-12-01', cent: 5000, devuelta: true }], ...x,
} as FilaRecibo)
const ingreso = (id: string, x: Partial<PropuestaBd> = {}): PropuestaBd => ({ movement_id: id, fecha: '2026-12-10', cent: 5200, ordenante: 'X', via: 'transferencia', estado: 'por_confirmar', por: 'cliente', porque: '', ...x })
const parte = (filas: FilaRecibo[], x: Partial<Parameters<typeof parteDe>[0]> = {}) => parteDe({ filas, suspendidos: new Set(), caminoEncendido: true, subiendo: new Set(), ...x })
const de = (fs: { f: FilaRecibo }[]) => fs.map((x) => x.f.clave)

describe('el parte de cobros de Clara (CLA1)', () => {
  it('los avisos que tocan hoy van a su lote; los que no deben o no tocan, no', () => {
    const p = parte([fila('a'), fila('b', { tocaHoy: null }), fila('c', { debeCent: 0 }), fila('d', { fase: 'incobrable' })])
    expect(de(p.avisos)).toEqual(['a']); expect(p.personas).toEqual([]); expect([p.deben, p.debenCent]).toEqual([2, 10000])
  })
  it('un ingreso claro va a su lote y a ese cliente ya no se le reclama', () => {
    const p = parte([fila('a', { propuestas: [ingreso('m1')] }), fila('b')])
    expect(de(p.ingresos)).toEqual(['a']); expect(de(p.avisos)).toEqual(['b']); expect(p.personas).toEqual([])
  })
  it('un ingreso con dudas lo mira una persona, y mientras tampoco se le reclama', () => {
    const dudas: [string, Partial<FilaRecibo>][] = [['importe', { propuestas: [ingreso('m1', { por: 'importe' })] }], ['dos', { propuestas: [ingreso('m2'), ingreso('m3')] }], ['no llega', { propuestas: [ingreso('m4', { cent: 1000 })] }]]
    for (const [que, x] of dudas) { const p = parte([fila('a', x)]); expect([que, p.ingresos.length, p.avisos.length, p.personas[0]?.motivo]).toEqual([que, 0, 0, 'ingreso']) }
    const mismo = parte([fila('a', { propuestas: [ingreso('m')] }), fila('b', { propuestas: [ingreso('m')] })])
    expect(mismo.ingresos).toEqual([]); expect(mismo.personas.map((x) => x.motivo)).toEqual(['ingreso', 'ingreso'])
  })
  it('cada excepción dice su motivo, y va primero quien más debe', () => {
    const p = parte([
      fila('rec', { camino: 'reclamado' }), fila('correo', { correo: null }), fila('dice', { sinDineroA5Dias: true, tocaHoy: null, parada: 'dice_que_ha_pagado' }),
      fila('promesa', { tocaHoy: null, promesaCrm: null, gestionCrm: { tipo: 'promesa', el: '2026-12-01', texto: 'Promesa de pago para el 15/12', nota: null } }),
      fila('decide', { fase: 'decide', tocaHoy: null }), fila('crece', { mesesAnteriores: ['octubre', 'noviembre'], tocaHoy: null, debeCent: 90000 }), fila('sinficha', { partyId: null, sinFicha: true, tocaHoy: null }),
    ])
    expect(Object.fromEntries(p.personas.map((x) => [x.f.clave, x.motivo]))).toEqual({ rec: 'reclamado', correo: 'sin_correo', dice: 'dice', promesa: 'promesa', decide: 'decide', crece: 'crece', sinficha: 'sin_ficha' })
    expect(p.personas[0].f.clave).toBe('crece'); expect(p.avisos).toEqual([])
  })
  it('con una promesa en plazo no se le molesta', () => {
    expect(parte([fila('a', { tocaHoy: null, promesaCrm: '2026-12-30', mesesAnteriores: ['octubre', 'noviembre'], gestionCrm: { tipo: 'promesa', el: '2026-12-20', texto: '', nota: null } })]).personas).toEqual([])
  })
  it('quien aún se está subiendo de ERP10 queda apartado de todo, pero se cuenta', () => {
    const p = parte([fila('a'), fila('b', { propuestas: [ingreso('m')] })], { subiendo: new Set(['p-a', 'p-b']) })
    expect([p.avisos, p.ingresos, p.personas]).toEqual([[], [], []]); expect(p.apartados.map((f) => f.clave)).toEqual(['a', 'b']); expect(p.deben).toBe(2)
  })
  it('la tarea lleva lo que hay que saber, y vence en día laborable', () => {
    const [e] = parte([fila('a', { correo: null })]).personas
    expect(tareaDeExcepcion(e, 'Empresa Inventada')).toEqual({ titulo: 'Cobros · Conseguir su correo o llamarle', detalle: expect.stringContaining('con el recargo a Empresa Inventada') })
    expect(siguienteLaborable('2026-12-25')).toBe('2026-12-28'); expect(siguienteLaborable('2026-12-22')).toBe('2026-12-23')
  })
})
