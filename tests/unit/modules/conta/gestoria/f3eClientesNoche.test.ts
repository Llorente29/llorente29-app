// F3e · Lo que guarda la lectura de clientes de ERP10 de cada noche (plan.ts), y que con ella un cliente que ya está en ERP10
// queda atado por su NIF (codigosCegid, el mismo que usa «Facturar el mes»). NIF y nombres inventados (T11).
import { describe, expect, it } from 'vitest'
import { fraseClientes, planClientes } from '../../../../../supabase/functions/conta-cegid-clientes-noche/plan'
import { codigosCegid } from '@/modules/conta/gestoria/q10/equivalencias'

const base = { company_id: '00000000-0000-0000-0000-0000000000c1', account_id: '00000000-0000-0000-0000-0000000000a1', leido_at: '2026-12-13T03:40:00Z' }

describe('F3e · planClientes', () => {
  it('guarda cada cliente del listado sin la columna de conceptos, sin borrar nada, y cuenta los nuevos', () => {
    const p = planClientes([[{ codigo: 1273, nombreFisCal: 'CLIENTE INVENTADO UNO SL', nif: 'B00000001' }, { codigo: 1274, nombreFisCal: 'CLIENTE INVENTADO DOS SL', nif: 'B00000002' }],
      [{ codigo: 1275, nombreFisCal: 'CLIENTE INVENTADO NUEVO SL', nif: 'B00000003' }, { sin: 'codigo' }]], new Set([1273, 1274]), base)
    expect(p.leidos).toBe(3)
    expect(p.nuevos).toEqual([1275])
    for (const f of p.filas) { expect('conceptos' in f).toBe(false); expect(f.company_id).toBe(base.company_id); expect(f.account_id).toBe(base.account_id) }
    expect(fraseClientes(p)).toBe('ERP10: leídos 3 clientes, 1 nuevo. No se ha escrito nada en ERP10.')
  })
  it('un código repetido entre páginas cuenta una vez', () => {
    const p = planClientes([[{ codigo: 5, nif: 'B00000005' }], [{ codigo: 5, nif: 'B00000005' }]], new Set(), base)
    expect(p.leidos).toBe(1)
    expect(fraseClientes(p)).toBe('ERP10: leído 1 cliente, 1 nuevo. No se ha escrito nada en ERP10.')
  })
  it('con la lista nueva, la ficha sin código (sin 430) queda atada por su NIF; sin estar en ERP10, sigue sin código', () => {
    const ficha = { partyId: 'p1', nif: 'B-00000003', cuenta430: null }
    const antes = codigosCegid([ficha], [{ codigo: 1274, nombre: 'OTRO', nif: 'B00000002', conceptos: null }])
    expect(antes.get('p1')?.codigo).toBeNull()
    const p = planClientes([[{ codigo: 1274, nombreFisCal: 'OTRO', nif: 'B00000002' }, { codigo: 1275, nombreFisCal: 'CLIENTE INVENTADO NUEVO SL', nif: 'B00000003' }]], new Set([1274]), base)
    const despues = codigosCegid([ficha], p.filas.map((f) => ({ codigo: Number(f.codigo), nombre: (f.nombre_fiscal as string | null) ?? null, nif: (f.nif as string | null) ?? null, conceptos: null })))
    expect(despues.get('p1')).toMatchObject({ codigo: 1275, como: 'nif' })
  })
})
