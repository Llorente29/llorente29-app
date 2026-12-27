// tests/unit/modules/conta/laboral/despachoPersonas.test.ts
//
// LAB3a · La cifra de «Todas las empresas», su desglose y las tres situaciones. Todo inventado (T11).

import { describe, expect, it } from 'vitest'
import { buscar, mesSiguiente, resumir, situacion, type FilaPersona } from '@/modules/conta/laboral/despachoPersonas'

const fila = (party: string, persona: string, mas: Partial<FilaPersona> = {}): FilaPersona => ({
  party_id: party, codigo: party, cliente: `Cliente ${party}`, company_id: null, responsable: null, persona,
  desde: '2026-01-01', hasta: null, futura: false, ...mas,
})

describe('LAB3a · los trabajadores del despacho', () => {
  const HOY = '2026-12-27'
  const filas = [
    fila('A', 'Ana Inventada', { company_id: 'c1' }),
    fila('A', 'Berta Inventada', { company_id: 'c1', hasta: '2026-12-01' }),
    fila('A', 'Dora Inventada', { company_id: 'c1', desde: '2027-01-01', futura: true }),
    fila('B', 'Elena Inventada'), fila('B', 'Fína Inventada', { hasta: '2027-03-01' }),
    fila('C', 'Gala Inventada', { hasta: '2026-12-01' }),
  ]

  it('sigue, acaba este mes o empieza más adelante', () => {
    expect(mesSiguiente(HOY)).toBe('2027-01-01')
    expect(situacion({ futura: false, hasta: null }, HOY)).toBe('sigue')
    expect(situacion({ futura: false, hasta: '2026-12-01' }, HOY)).toBe('acaba')
    expect(situacion({ futura: false, hasta: '2027-01-01' }, HOY)).toBe('sigue')
    expect(situacion({ futura: true, hasta: null }, HOY)).toBe('empieza')
  })

  it('el desglose suma la cifra; lo que acaba o empieza va aparte', () => {
    const r = resumir(filas, HOY)
    expect([r.siguen, r.enSumied, r.fuera, r.acaban, r.empiezan, r.conGente]).toEqual([3, 1, 2, 2, 1, 2])
    expect(r.enSumied + r.fuera).toBe(r.siguen)
    expect(r.clientes.reduce((n, c) => n + c.siguen, 0)).toBe(r.siguen)
    // Ordenado por gente que sigue; el de solo bajas, al final, sin esconderlo.
    expect(r.clientes.map((c) => c.partyId)).toEqual(['B', 'A', 'C'])
  })

  it('buscar por cliente, código o trabajador, sin tildes', () => {
    const r = resumir(filas, HOY)
    expect(buscar(r.clientes, 'fina').map((c) => c.partyId)).toEqual(['B'])
    expect(buscar(r.clientes, 'cliente c').map((c) => c.partyId)).toEqual(['C'])
    expect(buscar(r.clientes, '  ')).toHaveLength(3)
  })
})
