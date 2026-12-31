// TER2 · «Proveedor nuevo» con el NIF de uno que ya está en otra empresa del despacho: se usa su ficha, sin tocarle los datos. Todo inventado.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ suyas: [] as string[] | null, archivado: false, puesto: vi.fn(), guardarFicha: vi.fn(), rpc: vi.fn() }))
vi.mock('@/modules/conta/services/bd', () => ({
  mensaje: (p: string) => p, rpc: m.rpc,
  tabla: () => { const q: Record<string, unknown> = { then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: [{ party_id: 'f2' }], error: null }).then(ok) }; for (const k of ['select', 'eq', 'update']) q[k] = () => q; return q },
}))
vi.mock('@/modules/conta/services/proveedorService', () => {
  class NifRepetidoError extends Error { repetido = { id: 's2', name: 'Pescados Inventados', taxId: 'B00000000', archivado: m.archivado } }
  return { NifRepetidoError, crearProveedor: () => Promise.reject(new NifRepetidoError('Ya tienes a Pescados Inventados con este NIF.')), guardarFicha: m.guardarFicha,
    actualizarContacto: vi.fn(), crearContacto: vi.fn(), listarContactos: vi.fn(), obtenerFicha: vi.fn() }
})
vi.mock('@/modules/conta/services/clientesDeEmpresaService', () => ({
  fichasDeEmpresa: () => Promise.resolve(m.suyas && new Set(m.suyas)), ponerProveedorEnEmpresa: m.puesto, ponerEnEmpresa: vi.fn(), fichaArchivada: vi.fn(),
}))
import { guardarProveedor } from '@/modules/conta/nucleo/terceros/servicio'
import { borradorVacio } from '@/modules/conta/nucleo/terceros/fichaTercero'

const b = { ...borradorVacio(), nombre: 'Pescados', nif: 'B00000000' }
const alta = () => guardarProveedor({ accountId: 'c', companyId: 'e', id: null, antes: borradorVacio(), ahora: b, retenciones: [], quien: null, userId: null, subcuentas: [] })
beforeEach(() => { vi.clearAllMocks(); m.suyas = []; m.archivado = false; m.rpc.mockResolvedValue({ id: 'x', code: '40000009' }) })

describe('TER2 · alta de un proveedor que ya está en otra empresa', () => {
  it('usa su ficha, le hace su subcuenta aquí y no le cambia los datos', async () => {
    const r = await alta()
    expect(r).toMatchObject({ id: 's2', tono: 'ambar' })
    expect(r.texto).toContain('40000009')
    expect(m.puesto).toHaveBeenCalledWith('e', 's2')
    expect(m.guardarFicha).not.toHaveBeenCalled()
  })
  it('si ya es de esta empresa, o la cuenta no es de un despacho, lo para como siempre', async () => {
    m.suyas = ['f2']; await expect(alta()).rejects.toThrow('Ya tienes a')
    m.suyas = null; await expect(alta()).rejects.toThrow('Ya tienes a')
    expect(m.puesto).not.toHaveBeenCalled()
  })
  it('archivado: hay que recuperarlo antes', async () => {
    m.archivado = true
    await expect(alta()).rejects.toThrow('archivado')
  })
})
