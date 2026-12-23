// EMC1 · La pasada que lleva las emitidas del despacho a los gastos de cada cliente. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { pasadaEmitidas, type EmitidaPorPasar, type PuertoEmitidas } from '../../../../../supabase/functions/_shared/emitidasAClientes'

const pdf = new TextEncoder().encode('%PDF-1.4 inventado')
const f = (id: string, sha = 'bien'): EmitidaPorPasar => ({ emitida_id: id, account_id: 'a', company_id: 'c', pdf_ruta: `ventas/${id}.pdf`, pdf_sha256: sha, destino: `a/del-despacho/c/${id}.pdf` })
function mundo(lote: EmitidaPorPasar[], o: Partial<PuertoEmitidas> = {}) {
  const copiados: string[] = [], apuntes: [string, unknown][] = []
  const p: PuertoEmitidas = {
    pendientes: async () => lote, leer: async () => pdf, copiar: async (r) => { copiados.push(r) }, sha256: async () => 'bien',
    apuntar: async (x, y) => { apuntes.push([x.emitida_id, y]); return 'fallo' in y ? 'fallo' : 'nueva' }, ahora: () => 0, ...o,
  }
  return { p, copiados, apuntes }
}

describe('las emitidas del despacho, a sus clientes', () => {
  it('copia el PDF de cada una y la apunta', async () => {
    const m = mundo([f('1'), f('2')])
    expect(await pasadaEmitidas(m.p)).toEqual({ pedidas: 2, porEstado: { nueva: 2 }, cortado: false })
    expect(m.copiados).toEqual(['a/del-despacho/c/1.pdf', 'a/del-despacho/c/2.pdf'])
    expect(m.apuntes[0]).toEqual(['1', { bytes: pdf.length }])
  })
  it('un PDF que no es el de la factura no se copia, se apunta el fallo y sigue con las demás', async () => {
    const m = mundo([f('1', 'otra'), f('2')])
    expect((await pasadaEmitidas(m.p)).porEstado).toEqual({ fallo: 1, nueva: 1 })
    expect(m.copiados).toEqual(['a/del-despacho/c/2.pdf'])
    expect(m.apuntes[0][1]).toMatchObject({ fallo: expect.stringContaining('huella') })
  })
  it('lo que no es un PDF tampoco entra', async () => {
    const m = mundo([f('1')], { leer: async () => new TextEncoder().encode('<html>') })
    expect((await pasadaEmitidas(m.p)).porEstado).toEqual({ fallo: 1 })
    expect(m.copiados).toEqual([])
  })
  it('al acercarse el tope, para', async () => {
    let t = 0
    const m = mundo([f('1'), f('2')], { ahora: () => (t += 60) })
    expect(await pasadaEmitidas(m.p, { topeMs: 100 })).toEqual({ pedidas: 2, porEstado: { nueva: 1 }, cortado: true })
  })
})
