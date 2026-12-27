// ABO2 · Los abonos de proveedor traídos de ERP10 (guardados en positivo) restan en las listas. Datos INVENTADOS (T11).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const base = vi.hoisted(() => ({ filas: [] as Record<string, unknown>[], abonos: [] as { id: string }[], rpc: { filas: [] as unknown[] } }))
vi.mock('@/modules/conta/services/bd', () => ({
  hayBase: () => {}, mensaje: (q: string) => q, rpc: async () => base.rpc,
  tabla: () => {
    const q: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'gt', 'order', 'or', 'ilike']) q[m] = () => q
    q.range = async () => ({ data: base.abonos, error: null })
    q.in = async () => ({ data: base.filas, error: null })
    q.limit = async () => ({ data: base.filas, error: null })
    return q
  },
}))

import { signoRecibida } from '@/modules/conta/lib/signoRecibida'
import { leerDocumentos, leerExtrasFacturas } from '@/modules/conta/services/documentosService'
import { buscarFacturas } from '@/modules/conta/services/buscadorService'
import { casaBusqueda, totales } from '@/modules/conta/documentos/recibidas'
import type { FilaDocumento } from '@/modules/conta/documentos/documentos'

const fila = (id: string, total: number | null, tipo = 'factura') => ({ id, tipo, estado: 'para_mirar', proveedor: { id: 'p', nombre: 'Proveedor Inventado' }, numero: id, fecha: '2026-11-03', total }) as unknown as FilaDocumento
const guardada = (id: string, clase: string, b: number, iva: number, total: number, ret: number | null = null) =>
  ({ id, doc_kind: clase, tax_base_total: b, tax_total: iva, grand_total: total, withholding_amount: ret })

describe('ABO2 · el signo de una recibida al enseñarla', () => {
  beforeEach(() => { base.filas = []; base.abonos = []; base.rpc = { filas: [] } })

  it('solo da la vuelta al abono guardado en positivo', () => {
    expect(signoRecibida('credit_note', 121)).toBe(-1)
    expect(signoRecibida('credit_note', -121)).toBe(1)
    expect(signoRecibida('invoice', 121)).toBe(1)
    expect(signoRecibida('invoice', -121)).toBe(1)
    expect(signoRecibida('credit_note', null)).toBe(1)
  })

  it('la lista: el abono resta, y base + IVA = total a la vista', async () => {
    base.rpc = { filas: [fila('f1', 242), fila('a1', 121), fila('a2', -60.5), fila('sin', null)] }
    base.abonos = [{ id: 'a1' }]
    const d = await leerDocumentos('e1', '2026-01-01', '2026-12-31')
    expect(d.filas.map((f) => f.total)).toEqual([242, -121, -60.5, null])
    base.filas = [guardada('f1', 'invoice', 200, 42, 242), guardada('a1', 'credit_note', 100, 21, 121), guardada('a2', 'credit_note', -50, -10.5, -60.5)]
    const extras = await leerExtrasFacturas('c1', ['f1', 'a1', 'a2'])
    const t = totales(d.filas, extras)
    expect(t).toMatchObject({ base: 50, iva: 10.5, total: 60.5, otros: 0, autoliquidado: 0, sinImporte: 1 })
  })

  it('la retención del abono también se da la vuelta, y un 0 sigue siendo 0', async () => {
    base.filas = [guardada('a1', 'credit_note', 100, 0, 85, 15)]
    const e = (await leerExtrasFacturas('c1', ['a1'])).get('a1')!
    expect([e.base, e.iva, e.retencion]).toEqual([-100, 0, -15])
  })

  it('se encuentra por su importe con o sin el signo', () => {
    expect(casaBusqueda(fila('a1', -121), '121,00')).toBe(true)
    expect(casaBusqueda(fila('a1', -121), '-121')).toBe(true)
  })

  it('el buscador general lo enseña en negativo', async () => {
    base.filas = [{ ...guardada('a1', 'credit_note', 100, 21, 121), invoice_number: 'AB-1', invoice_date: '2026-11-03', issuer_name: 'Proveedor Inventado' }]
    const [r] = await buscarFacturas('c1', 'e1', { texto: '121', entero: 121, importe: 121 })
    expect(r.cifra).toMatch(/^[−-]121,00/)
  })
})
