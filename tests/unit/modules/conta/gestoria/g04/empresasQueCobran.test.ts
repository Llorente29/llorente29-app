// Clientes y cuotas · Las pestañas de empresa: solo las que cobran cuotas, no las de los clientes del despacho. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { empresasQueCobran } from '@/modules/conta/gestoria/g04/modelo'

const empresas = ['despacho', 'bar', 'segunda', 'taller'].map((id) => ({ id, nombre: `Inventada ${id}` }))
const datos = { servicios: [{ company_id: 'despacho' }], cuotasGc: [{ empresa_id: 'segunda' }] }

describe('empresasQueCobran', () => {
  it('deja las que tienen tarifa o GoCardless, en su orden', () => expect(empresasQueCobran(empresas, datos, 'despacho').map((e) => e.id)).toEqual(['despacho', 'segunda']))
  it('no esconde la que está abierta', () => expect(empresasQueCobran(empresas, datos, 'taller').map((e) => e.id)).toEqual(['despacho', 'segunda', 'taller']))
  it('sin nada que cobrar, solo la abierta', () => expect(empresasQueCobran(empresas, { servicios: [], cuotasGc: [] }, 'bar').map((e) => e.id)).toEqual(['bar']))
})
