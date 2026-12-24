// EP1 · El aviso de cargo no sale de una nota cuya cuota ya repite un cargo suelto (supabase/functions/conta-cobro-aviso/repetidos.ts), y decide lo
// mismo que el freno del cargo. La base, simulada con filas inventadas (T11).
import { describe, expect, it } from 'vitest'
import { notasRepetidas } from '../../../../../supabase/functions/conta-cobro-aviso/repetidos'

type Fila = Record<string, unknown>
function base(tablas: Record<string, Fila[]>, falla?: string) {
  return { from: (t: string) => {
    let filas = tablas[t] ?? []
    const q = {
      select: () => q, eq: (c: string, v: unknown) => { filas = filas.filter((f) => f[c] === v); return q },
      is: (c: string, v: unknown) => { filas = filas.filter((f) => (f[c] ?? null) === v); return q },
      in: (c: string, v: unknown[]) => { filas = filas.filter((f) => v.includes(f[c])); return q },
      gte: (c: string, v: string) => { filas = filas.filter((f) => String(f[c]) >= v); return q }, lte: (c: string, v: string) => { filas = filas.filter((f) => String(f[c]) <= v); return q },
      then: (bien: (x: unknown) => unknown) => Promise.resolve(t === falla ? { data: null, error: { message: 'sin conexión' } } : { data: filas, error: null }).then(bien),
    }
    return q
  } }
}
const cobro = (x: Fila = {}): Fila => ({ company_id: 'e', gc_id: 'PM1', mandato_gc_id: 'MD1', suscripcion_gc_id: null, estado: 'pending_submission', fecha: '2027-01-04', importe: 53, descripcion: 'SERVICIOS MENSUALES', ...x })
const tablas = (x: Fila = {}, otras: Record<string, Fila[]> = {}) => ({
  conta_gc_cobro: [cobro(x)], conta_gc_mandato: [{ company_id: 'e', gc_id: 'MD1', gc_cliente_id: 'CU1' }],
  conta_cobro_cliente: [{ company_id: 'e', party_id: 'p1', gc_cliente_id: 'CU1' }, { company_id: 'e', party_id: 'p2', gc_cliente_id: 'CU2' }],
  conta_recibo: [], party: [{ id: 'p1', name: 'Registro Inventado, S.L.' }, { id: 'p2', name: 'Cliente Dos' }], conta_gc_suscripcion: [], ...otras,
})
const nota = (id: string, party: string) => ({ id, party_id: party, total_cent: 5300, cobrar_cent: 5300, lineas: [{ texto: 'Autónomos', importeCent: 5300 }] })
const notas = [nota('r1', 'p1'), nota('r2', 'p2')]
const fuera = async (t: Record<string, Fila[]>) => [...(await notasRepetidas(base(t), 'e', '2027-01', notas)).keys()]

describe('EP1 · notas que no se avisan', () => {
  it('solo la del cliente con el cargo repetido, también si el concepto es su nombre', async () => {
    expect(await fuera(tablas())).toEqual(['r1'])
    expect(await fuera(tablas({ descripcion: 'REGISTRO INVENTADO SL' }))).toEqual(['r1'])
    expect(await fuera(tablas({ descripcion: 'Alta inicial' }, { conta_gc_suscripcion: [{ company_id: 'e', estado: 'paused', gc_cliente_id: 'CU1', mandato_gc_id: 'MD1', nombre: 'Alta inicial' }] }))).toEqual(['r1'])
  })
  it('otra cosa, otro importe, cancelado, de otro mes o de una nota de Sumied: se avisa', async () => {
    for (const x of [{ descripcion: 'RENOVACION CERTIFICADO DIGITAL' }, { importe: 48.4 }, { estado: 'cancelled' }, { fecha: '2027-02-04' }]) expect(await fuera(tablas(x))).toEqual([])
    expect(await fuera(tablas({}, { conta_recibo: [{ company_id: 'e', gc_cobro_id: 'PM1' }] }))).toEqual([])
  })
  it('si no se puede leer, no sale ninguno a ciegas', async () => {
    await expect(notasRepetidas(base(tablas(), 'conta_gc_mandato'), 'e', '2027-01', notas)).rejects.toThrow('No se han podido leer los mandatos')
  })
})
