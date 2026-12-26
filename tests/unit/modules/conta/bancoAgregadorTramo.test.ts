// Cierre del 4T (25/12) · Traer un tramo pasado por la conexión: entero y enlazado, o solo lo que falta. Todo inventado.
import { describe, expect, it } from 'vitest'
import {
  enlaces, FORMATO_TARDE, FUENTE_OBI, paraImportar, proveedorOpenBankingIo, traerTramo,
  type BaseAgregador, type ClienteOpenBankingIo, type ExtractoConSaldos, type MovimientoEnFolvy, type TransaccionObi,
} from '../../../../supabase/functions/_shared/bancoAgregador.ts'
import { estadoHueco } from '@/modules/conta/lib/huecoBanco'

const HOY = '2026-12-25'
const IBAN = 'ES9101820000000000000001'
const tx = (id: string, fecha: string, amount: string, ind: 'DBIT' | 'CRDT', status = 'BOOK'): TransaccionObi => ({
  id, currency: 'EUR', creditDebitIndicator: ind, status, bookingDate: fecha, valueDate: fecha, transactionDate: null, bankTransactionCode: null,
  amount, creditorName: null, debtorName: null, remittanceInformation: 'CONCEPTO INVENTADO', note: null,
})
// Octubre: 100 → −10 −10 +50 = 130. Después, −30 en noviembre y saldo de hoy 100.
const delBanco = [
  tx('o1', '2026-10-01', '10.00', 'DBIT'), tx('o2', '2026-10-01', '10.00', 'DBIT'), tx('o3', '2026-10-31', '50.00', 'CRDT'),
  tx('p1', '2026-10-31', '7.00', 'DBIT', 'PDNG'), tx('n1', '2026-11-02', '30.00', 'DBIT'),
]
function montar(enSumied: MovimientoEnFolvy[], saldos: ExtractoConSaldos[], movs = delBanco) {
  const importados: Record<string, unknown>[] = []
  let sincronizados = 0
  const c: ClienteOpenBankingIo = {
    getAccounts: async () => [
      { id: 'a', aspspName: 'B', currency: 'EUR', needsReconnect: false, iban: IBAN, ownerName: null, displayName: null, balances: [{ type: 'ITBD', amount: '100.00', currency: 'EUR', referenceDate: HOY }] },
      { id: 'ajena', aspspName: 'B', currency: 'EUR', needsReconnect: false, iban: 'ES9101820000000000000099', ownerName: null, displayName: null, balances: [] },
    ],
    getTransactions: async (id, q = {}) => {
      if (id !== 'a') throw new Error('No se lee una cuenta que no es de la empresa')
      const t = movs.filter((m) => (!q.from || m.bookingDate! >= q.from) && (!q.to || m.bookingDate! <= q.to))
      return { items: t.slice(q.offset ?? 0, (q.offset ?? 0) + (q.limit ?? 50)), total: t.length }
    },
    getConnections: async () => [],
    syncAll: async () => { sincronizados++; return { accounts: 0, newTransactions: 0, failures: [] } },
  }
  const b: BaseAgregador & { saldosDeExtractos(t: string): Promise<ExtractoConSaldos[]> } = {
    bancos: async () => [{ id: 'banco-a', nombre: 'BANCO', iban: IBAN }],
    extractos: async () => [],
    importar: async (a) => { importados.push(a); return { nuevos: (a.p_movs as unknown[]).length, repetidos: 0, posibles_repetidos: 0 } },
    apuntar: async () => { throw new Error('Un tramo no cambia cómo ha ido la noche') },
    movimientosEnFolvy: async (_t, d, h) => enSumied.filter((m) => m.fecha >= d && m.fecha <= h),
    saldosDeExtractos: async () => saldos,
  }
  return { b, p: proveedorOpenBankingIo(c, HOY), importados, sincronizados: () => sincronizados }
}
const emp = { accountId: 'cta', companyId: 'emp' }
const OCT = { desde: '2026-10-01', hasta: '2026-10-31' }
const nov = (inicialCent: number): ExtractoConSaldos => ({ desde: '2026-11-01', hasta: '2026-11-25', inicialCent, finalCent: 0 })

describe('traer un tramo pasado', () => {
  it('sin nada de esos días: un extracto entero, con saldos que enlazan; lo pendiente y lo de otra empresa, fuera', async () => {
    const m = montar([], [nov(13000)])
    const [r, ...mas] = await traerTramo(m.b, m.p, emp, OCT, HOY, true)
    expect(mas).toEqual([])
    expect(r).toMatchObject({ iban4: '0001', delBanco: 3, delBancoCent: 3000, faltan: 3, yaEstaban: 0, saldoInicialCent: 10000, saldoFinalCent: 13000,
      enlazaConElAnterior: null, enlazaConElSiguiente: true, guardado: true, nuevos: 3, error: null })
    expect(m.importados).toHaveLength(1)
    expect(m.importados[0]).toMatchObject({ p_fuente: FUENTE_OBI, p_formato: FUENTE_OBI, p_desde: '2026-10-01', p_hasta: '2026-10-31', p_saldo_inicial: 100, p_saldo_final: 130, p_sin_comprobar: null })
    expect(m.sincronizados()).toBe(0)
  })
  it('sin «guardar» no escribe nada; y si el saldo no enlaza, tampoco guardando', async () => {
    const m = montar([], [nov(13000)])
    expect((await traerTramo(m.b, m.p, emp, OCT, HOY, false))[0]).toMatchObject({ faltan: 3, guardado: false, enlazaConElSiguiente: true })
    const mal = montar([], [nov(12900)])
    expect((await traerTramo(mal.b, mal.p, emp, OCT, HOY, true))[0]).toMatchObject({ enlazaConElSiguiente: false, guardado: false })
    expect([...m.importados, ...mal.importados]).toEqual([])
  })
  it('con algo ya dentro: solo lo que falta, sin saldos y con la huella de su orden de verdad en el día', async () => {
    const m = montar([{ fecha: '2026-10-01', importeCent: -1000, ref2: null }, { fecha: '2026-10-31', importeCent: 5000, ref2: 'o3' }], [])
    const [r] = await traerTramo(m.b, m.p, emp, OCT, HOY, true)
    expect(r).toMatchObject({ delBanco: 3, yaEstaban: 2, faltan: 1, faltanCent: -1000, nuevos: 1 })
    expect(m.importados[0]).toMatchObject({ p_formato: FORMATO_TARDE('open-banking-io'), p_saldo_inicial: null, p_saldo_final: null })
    const dos = paraImportar([1, 2].map((i) => ({ id: `o${i}`, fecha: '2026-10-01', fechaValor: '2026-10-01', importeCent: -1000, concepto: 'CONCEPTO INVENTADO', contraparte: null })))
    // El segundo del día, no otra vez el primero: la base lo tomaría por repetido.
    expect((m.importados[0].p_movs as { huella_suave: string }[])[0].huella_suave).toBe(dos[1].huella_suave)
    expect(dos[0].huella_suave).not.toBe(dos[1].huella_suave)
  })
  it('repetirlo no mete nada; y se niega a leer hoy o más atrás de lo que guarda el banco', async () => {
    const m = montar([{ fecha: '2026-10-01', importeCent: -1000, ref2: 'o1' }, { fecha: '2026-10-01', importeCent: -1000, ref2: 'o2' }, { fecha: '2026-10-31', importeCent: 5000, ref2: 'o3' }], [])
    expect((await traerTramo(m.b, m.p, emp, OCT, HOY, true))[0]).toMatchObject({ faltan: 0, guardado: false })
    expect(m.importados).toEqual([])
    await expect(traerTramo(m.b, m.p, emp, { desde: '2026-12-01', hasta: HOY }, HOY, true)).rejects.toThrow('días ya cerrados')
    await expect(traerTramo(m.b, m.p, emp, { desde: '2026-09-01', hasta: '2026-09-30' }, HOY, true)).rejects.toThrow('no se puede leer')
  })
  it('si entran menos de los que faltaban, lo dice', async () => {
    const m = montar([], [])
    m.b.importar = async () => ({ nuevos: 2, repetidos: 1 })
    expect((await traerTramo(m.b, m.p, emp, OCT, HOY, true))[0].error).toContain('Faltaban 3 y han entrado 2')
  })
  it('enlaza solo con lo que toca: con días en medio no dice nada', () => {
    const t = { desde: '2026-10-01', hasta: '2026-10-31', inicialCent: 1, finalCent: 2 }
    expect(enlaces([{ desde: '2026-09-01', hasta: '2026-09-30', inicialCent: 0, finalCent: 1 }, { desde: '2026-11-03', hasta: '2026-11-30', inicialCent: 9, finalCent: 9 }], t)).toEqual({ anterior: true, siguiente: null })
    expect(enlaces([{ desde: '2026-09-01', hasta: '2026-09-30', inicialCent: 0, finalCent: 3 }], t)).toEqual({ anterior: false, siguiente: null })
  })
})

describe('un hueco que era del final del extracto anterior', () => {
  const ext = { desde: '2026-11-26', hasta: '2026-12-09', formato: FUENTE_OBI, huecoCent: -100, subido: '2026-12-10T02:02:00Z' }
  it('se rellena con lo que llega después con fecha de justo antes, y solo si suma el hueco entero', () => {
    expect(estadoHueco(ext, [{ fecha: '2026-11-25', importeCent: -100, subido: '2026-12-25T15:00:00Z' }], HOY)).toEqual({ tipo: 'rellenado', rellenoCent: -100 })
    expect(estadoHueco(ext, [{ fecha: '2026-11-25', importeCent: -90, subido: '2026-12-25T15:00:00Z' }], HOY)).toEqual({ tipo: 'proveedor', rellenoCent: 0 })
    expect(estadoHueco(ext, [{ fecha: '2026-10-25', importeCent: -100, subido: '2026-12-25T15:00:00Z' }], HOY).tipo).toBe('proveedor')
  })
})
