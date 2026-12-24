// PAU1 (24/12) · A quién se le explica la pausa (conta-cobro-aviso/pausas.ts) y quién autoriza el envío (autoriza.ts), con una base de
// mentira que filtra de verdad por lo que se le pide. Datos inventados.
import { describe, expect, it } from 'vitest'
import { clientesQueSePausan } from '../../../../../supabase/functions/conta-cobro-aviso/pausas'
import { puedeAutorizar } from '../../../../../supabase/functions/conta-cobro-aviso/autoriza'

type Fila = Record<string, unknown>
function base(tablas: Record<string, Fila[]>, rota?: string) {
  return {
    from(tabla: string) {
      let filas = tablas[tabla] ?? []
      const contesta = () => (tabla === rota ? { data: null, error: { message: 'sin conexión' } } : { data: filas, error: null })
      const q = {
        select: (cols: string) => { const alias = /(\w+):(\w+)/.exec(cols); if (alias) filas = filas.map((f) => ({ ...f, [alias[1]]: f[alias[2]] })); return q },
        eq: (c: string, v: unknown) => { filas = filas.filter((f) => f[c] === v); return q },
        in: (c: string, v: unknown[]) => { filas = filas.filter((f) => v.includes(f[c])); return q },
        lt: (c: string, v: string) => { filas = filas.filter((f) => String(f[c]) < v); return q },
        not: (c: string) => { filas = filas.filter((f) => f[c] != null); return q },
        order: () => q,
        limit: (n: number) => { filas = filas.slice(0, n); return q },
        range: (a: number, b: number) => { filas = filas.slice(a, b + 1); return q },
        maybeSingle: async () => { const r = contesta(); return { data: r.data?.[0] ?? null, error: r.error } },
        then: (ok: (v: unknown) => unknown, mal?: (e: unknown) => unknown) => Promise.resolve(contesta()).then(ok, mal),
      }
      return q
    },
  }
}
const sub = (cliente: string, o: Fila = {}) => ({ company_id: 'E1', gc_cliente_id: cliente, estado: 'active', intervalo: 'monthly', cada: 1, proximo_cobro_fecha: '2027-01-04', ...o })
const tablas = (o: Record<string, Fila[]> = {}) => ({
  conta_recibo: [],
  conta_gc_suscripcion: [sub('CU1'), sub('CU2'), sub('CU2'), sub('CU3', { estado: 'paused' }), sub('CU4', { intervalo: 'yearly', proximo_cobro_fecha: '2027-02-04' }), sub('CU5', { company_id: 'E2' }), sub('CU6')],
  conta_cobro_cliente: ['1', '2', '3', '4', '5'].map((n) => ({ company_id: 'E1', party_id: `P${n}`, gc_cliente_id: `CU${n}` })),
  conta_gc_cliente: [{ company_id: 'E1', party_id: 'P7', gc_id: 'CU6' }],
  ...o,
})
const TODOS = ['P1', 'P2', 'P3', 'P4', 'P5', 'P7', 'P8']

describe('PAU1 · a quién se le explica la pausa', () => {
  it('con una activa, con varias y con la ficha casada; ni pausada, ni anual de otro mes, ni la de otra empresa, ni sin suscripción', async () => {
    expect([...await clientesQueSePausan(base(tablas()), 'E1', '2027-01', TODOS)].sort()).toEqual(['P1', 'P2', 'P7'])
  })
  it('los meses siguientes, a nadie, aunque quede alguna activa', async () => {
    const conEnero = tablas({ conta_recibo: [{ id: 'r1', company_id: 'E1', mes: '2027-01', numero: 'NC-2027-00001', gc_cobro_id: 'PM1' }] })
    expect((await clientesQueSePausan(base(conEnero), 'E1', '2027-02', TODOS)).size).toBe(0)
    // El mismo mes, por partes: el primer cliente ya cargado no quita la explicación a los demás.
    expect((await clientesQueSePausan(base(conEnero), 'E1', '2027-01', TODOS)).size).toBe(3)
  })
  it('un recibo de diciembre sin nota, o el de otra empresa, no cuenta como mes ya cobrado', async () => {
    const t = tablas({ conta_recibo: [{ id: 'r0', company_id: 'E1', mes: '2026-12', numero: null, gc_cobro_id: 'PM0' }, { id: 'r9', company_id: 'E2', mes: '2026-12', numero: 'NC-2026-00001', gc_cobro_id: 'PM9' }] })
    expect((await clientesQueSePausan(base(t), 'E1', '2027-01', TODOS)).size).toBe(3)
  })
  it('más de mil suscripciones: se leen todas', async () => {
    const t = tablas({ conta_gc_suscripcion: [...Array.from({ length: 1000 }, (_, i) => sub(`X${i}`)), sub('CU1')] })
    expect([...await clientesQueSePausan(base(t), 'E1', '2027-01', TODOS)]).toEqual(['P1'])
  })
  it('si no se puede leer, falla: no sale un aviso sin la explicación', async () => {
    for (const t of ['conta_recibo', 'conta_gc_suscripcion', 'conta_cobro_cliente', 'conta_gc_cliente'])
      await expect(clientesQueSePausan(base(tablas(), t), 'E1', '2027-01', TODOS)).rejects.toThrow(/No se han podido leer/)
  })
})

describe('PAU1 · quién autoriza un correo a clientes', () => {
  const t = { platform_admins: [{ user_id: 'julio', active: true }, { user_id: 'antiguo', active: false }] }
  it('solo un administrador de la plataforma en activo; si no se puede comprobar, nadie', async () => {
    expect(await puedeAutorizar(base(t), 'julio')).toBe(true)
    expect(await puedeAutorizar(base(t), 'antiguo')).toBe(false)
    expect(await puedeAutorizar(base(t), 'otra')).toBe(false)
    expect(await puedeAutorizar(base(t, 'platform_admins'), 'julio')).toBe(false)
  })
})
