// tests/unit/modules/conta/libros/saldosQueVienen.test.ts
//
// SAL3 (2/01/2027) · Con 2026 sin cerrar, el Mayor y Acumulados de 2027 empiezan con sus saldos; con la apertura validada, la
// base no trae nada y manda ella. Las dos maneras tienen que dar las mismas cifras. Datos inventados (T11).

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { extracto } from '@/modules/conta/lib/extractos'

type Fila = Record<string, unknown>
let vienen: Fila[] = []
let libro: Fila[] = []
const pedidos: Fila[] = []
const consulta = (filas: () => Fila[]) => {
  const condiciones: ((f: Fila) => boolean)[] = []
  const q = {
    select: () => q, order: () => q, range: () => q, eq: () => q,
    gte: (k: string, v: string) => { condiciones.push((f) => String(f[k]) >= v); return q },
    lte: (k: string, v: string) => { condiciones.push((f) => String(f[k]) <= v); return q },
    like: (k: string, v: string) => { condiciones.push((f) => String(f[k]).startsWith(v.replace('%', ''))); return q },
    then: (ok: (r: { data: Fila[]; error: null }) => unknown) => Promise.resolve(ok({ data: filas().filter((f) => condiciones.every((c) => c(f))), error: null })),
  }
  return q
}
vi.mock('@/modules/conta/services/bd', () => ({
  tabla: () => consulta(() => libro), rpc: vi.fn(), mensaje: (p: string) => p,
  rpcFilas: (_: string, args: Fila) => { pedidos.push(args); return consulta(() => vienen.filter((f) => !args.p_cuenta || String(f.code).startsWith(String(args.p_cuenta)))) },
}))
const { movimientosConSaldos, movimientosParaAcumular, VIENE_DEL_ANTERIOR } = await import('@/modules/conta/services/librosService')

const viene = (code: string, debe: number, haber: number): Fila => ({ company_account_id: code, code, name: `Cuenta ${code}`, template_code: null, location_id: null, brand_id: null, comun: false, debe, haber, desde: '2026-01-01', hasta: '2026-12-31' })
const apunte = (fecha: string, code: string, debit: number, credit: number, source_type = 'manual'): Fila => ({
  entry_id: `${fecha}-${source_type}`, series: 1, number: 1, entry_date: fecha, concept: 'Prueba', account_code: code, account_name: `Cuenta ${code}`, template_code: null, debit, credit, source_type })
const enero = [apunte('2027-01-10', '57200001', 50, 0), apunte('2027-01-20', '57200001', 0, 20.1)]
const leer = (cuenta?: string) => movimientosConSaldos('cuenta', 'empresa', '2027-01-01', '2027-12-31', cuenta)

beforeEach(() => { vienen = []; libro = []; pedidos.length = 0 })

describe('SAL3 · los saldos que vienen del año anterior', () => {
  it('con 2026 abierto son el saldo inicial, y no una fila con un asiento que no existe', async () => {
    vienen = [viene('57200001', 1200, 0), viene('40000001', 0, 99.95)]; libro = enero
    const ms = await leer('57200001')
    expect(ms[0]).toMatchObject({ entryId: '', fecha: '2026-12-31', concepto: 'Saldo de 2026', origen: VIENE_DEL_ANTERIOR })
    const x = extracto(ms, { desde: '2027-01-01', hasta: '2027-12-31' })
    expect([x.inicial, x.debe, x.haber, x.final]).toEqual([1200, 50, 20.1, 1229.9])
    expect(x.filas).toHaveLength(2)
    expect(pedidos[0]).toMatchObject({ p_fecha: '2027-01-01', p_por_local: true, p_cuenta: '57200001' })
  })

  it('al validar la apertura, el mismo saldo final: no se cuenta dos veces', async () => {
    libro = [apunte('2027-01-01', '57200001', 1200, 0, 'opening'), ...enero]
    const x = extracto(await leer('57200001'), { desde: '2027-01-01', hasta: '2027-12-31' })
    expect(x.final).toBe(1229.9)
    expect(extracto(await leer('57200001'), { desde: '2027-01-15', hasta: '2027-12-31' }).inicial).toBe(1250)
  })

  it('reabierto en marzo, enero no suma la apertura anulada', async () => {
    vienen = [viene('57200001', 1200, 0)]
    const mala = { ...apunte('2027-01-01', '57200001', 1200, 0, 'opening'), status: 'anulado' }
    libro = [mala, ...enero, { ...apunte('2027-03-15', '57200001', 0, 1200, 'reversal'), reverses_entry_id: mala.entry_id }]
    const ms = await leer('57200001')
    expect(extracto(ms, { desde: '2027-01-01', hasta: '2027-01-31' }).final).toBe(1229.9)
    expect(extracto(ms, { desde: '2027-01-01', hasta: '2027-12-31' }).final).toBe(1229.9)
  })

  it('en Acumulados cuentan en enero, donde estaría la apertura', async () => {
    vienen = [viene('57200001', 1200, 0)]; libro = enero
    const ms = await movimientosParaAcumular('cuenta', 'empresa', '2027-01-01', '2027-12-31')
    expect(ms.every((m) => m.fecha >= '2027-01-01')).toBe(true)
    expect(ms.reduce((t, m) => t + Math.round(m.debe * 100) - Math.round(m.haber * 100), 0)).toBe(122990)
  })
})
