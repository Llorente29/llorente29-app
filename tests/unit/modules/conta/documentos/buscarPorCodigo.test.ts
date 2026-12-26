import { describe, expect, it } from 'vitest'
import { casaBusqueda } from '@/modules/conta/documentos/recibidas'
import type { FilaDocumento } from '@/modules/conta/documentos/documentos'
import type { ExtraFactura } from '@/modules/conta/services/documentosService'

const fila = { id: 'a', proveedor: { id: 's', nombre: 'Proveedor inventado' }, numero: 'AV26-000013416', total: -734.6 } as unknown as FilaDocumento
const extra = { codigo: 'FAC-26270' } as ExtraFactura

describe('buscar una recibida', () => {
  it('por su código FAC, con o sin guion', () => {
    expect(casaBusqueda(fila, 'FAC-26270', extra)).toBe(true)
    expect(casaBusqueda(fila, 'fac26270', extra)).toBe(true)
    expect(casaBusqueda(fila, 'FAC-26271', extra)).toBe(false)
  })
  it('por su número, con o sin guiones, y por proveedor', () => {
    expect(casaBusqueda(fila, 'AV26000013416')).toBe(true)
    expect(casaBusqueda(fila, 'inventado')).toBe(true)
  })
})
