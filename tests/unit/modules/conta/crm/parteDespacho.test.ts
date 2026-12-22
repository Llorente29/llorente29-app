// tests/unit/modules/conta/crm/parteDespacho.test.ts
//
// NOR1 · El parte de Nora cuenta lo que enseñan los demás. Datos inventados.
import { describe, expect, it } from 'vitest'
import { parteClientes } from '../../../../../src/modules/conta/crm/agentes/parteClientes'
import type { Parte } from '../../../../../src/modules/conta/crm/agentes/parteCobros'
import { repartir, resumenClientes, resumenCobros } from '../../../../../src/modules/conta/crm/agentes/parteDespacho'

const persona = (partyId: string | null) => ({ f: { partyId } }) as unknown as Parte['personas'][number]
const parte = (x: Partial<Parte>): Parte => ({ avisos: [], ingresos: [], personas: [], apartados: [], deben: 0, debenCent: 0, ...x })

describe('el parte de Nora (NOR1)', () => {
  it('suma los cobros de todas las empresas, sin lo que ya tiene su tarea, y dice la que no se ha podido leer', () => {
    const r = resumenCobros({ tareas: new Map([['b', 't']]), empresas: [
      { nombre: 'Una', error: null, parte: parte({ deben: 2, debenCent: 10000, personas: [persona('a'), persona('b'), persona(null)] }) },
      { nombre: 'Dos', error: null, parte: parte({ deben: 1, debenCent: 5000, avisos: [{}, {}] as unknown as Parte['avisos'] }) }, { nombre: 'Tres', error: 'x', parte: null }] })
    expect(r.puntos.map((p) => p.texto)).toEqual(['2 avisos de cobro que tocan hoy', '1 deuda que necesita a una persona'])
    expect(r.ojo[0]).toMatch(/^3 clientes deben 150,00/); expect(r.ojo[1]).toBe('No se han podido leer los cobros de Tres')
  })
  it('separa lo que espera, lo que va solo y lo apagado, sin perder nada', () => {
    const q = { party_id: 'a', cliente: 'Inventado', para: null, para_nombre: null }
    const r = resumenClientes(parteClientes({ activos: 1, propuestas: [{ ...q, id: 'p', area: 'general' }], sin_responsable: [], incompletas: [{ ...q, faltan: ['nif'], registro_id: 'r', correo: 'a@ejemplo.test' }], callados: [{ ...q, ultimo: '2026-05-01' }], sin_contactos: 0, duplicados: [], en_marcha: 0, subiendo: [] }))
    const x = repartir(r, { 'clientes.responsables': 'solo', 'clientes.callados': 'no', 'clientes.datos': 'solo' })
    expect([x.esperan, x.solos, x.apagados].map((ps) => ps.map((p) => p.trabajo))).toEqual([['clientes.datos'], ['clientes.responsables'], ['clientes.callados']])
  })
})
