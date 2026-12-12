// B·QBO (06/12) · El banco de QBO Integrity entra solo por la misma cuenta de
// open-banking.io que tenía Foodint. Todo inventado (el repositorio es
// público): ni IBAN, ni nombres, ni importes reales. El cliente de
// open-banking.io es simulado.
//
//   (a) cada empresa solo mete las cuentas cuyo IBAN es de uno de SUS bancos:
//       la de la otra empresa (o una que quede en open-banking.io) no entra;
//   (b) nada de noviembre: noviembre está entero por fichero hasta el 30/11 y
//       la primera lectura empieza el 01/12, con la continuidad medida contra
//       ese extracto (su saldo final es el inicial de diciembre);
//   (c) el primer día de la conexión (read_from) es un suelo: ni la primera
//       lectura ni la relectura de los últimos 7 días van antes.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  desdeCuando, proveedorOpenBankingIo, RELEER_DIAS_OBI, sincronizarEmpresa,
  type BaseAgregador, type ClienteOpenBankingIo, type CuentaObi, type MovimientoEnFolvy, type TransaccionObi,
} from '../../../../supabase/functions/_shared/bancoAgregador.ts'

const IBAN_QBO = 'ES9921000000000000000001'
const IBAN_OTRA = 'ES9901820000000000000002'
const OBI = 'agregador:open-banking-io'
const PRIMER_DIA = '2026-12-01'

const tx = (id: string, fecha: string, amount: string, ind: 'DBIT' | 'CRDT'): TransaccionObi => ({
  id, currency: 'EUR', creditDebitIndicator: ind, status: 'BOOK', bookingDate: fecha, valueDate: fecha, transactionDate: null, bankTransactionCode: null,
  amount, creditorName: null, debtorName: null, remittanceInformation: 'CONCEPTO INVENTADO', note: null,
})
const cuenta = (id: string, iban: string, saldo: string, fecha: string): CuentaObi => ({
  id, aspspName: 'CaixaBank', currency: 'EUR', needsReconnect: false, iban, ownerName: 'EMPRESA DE PRUEBA SL', displayName: null,
  balances: [{ type: 'ITBD', amount: saldo, currency: 'EUR', referenceDate: fecha }],
})
function cliente(cuentas: CuentaObi[], movs: Record<string, TransaccionObi[]>): ClienteOpenBankingIo & { pedidos: string[] } {
  const pedidos: string[] = []
  return {
    pedidos,
    getAccounts: async () => cuentas,
    getTransactions: async (id, q = {}) => {
      pedidos.push(`${id} ${q.from}..${q.to}`)
      const t = (movs[id] ?? []).filter((m) => (!q.from || (m.bookingDate ?? '') >= q.from) && (!q.to || (m.bookingDate ?? '') <= q.to))
      return { items: t.slice(q.offset ?? 0, (q.offset ?? 0) + (q.limit ?? 50)), total: t.length }
    },
    getConnections: async () => [{ sessionId: 's1', aspspName: 'CaixaBank', validUntil: '2027-03-01T00:00:00Z', status: 'Active', isLive: true, accountIds: cuentas.map((c) => c.id) }],
    syncAll: async () => ({ accounts: cuentas.length, newTransactions: 0, failures: [] }),
  }
}
function base(extractos: { fuente: string; desde: string; hasta: string }[], enFolvy: MovimientoEnFolvy[] = []) {
  const importados: Record<string, unknown>[] = [], apuntes: Record<string, unknown>[] = []
  const b: BaseAgregador = {
    // Los bancos de QBO en Sumied: solo el CaixaBank.
    bancos: async () => [{ id: 'caixabank-qbo', nombre: 'CaixaBank', iban: 'ES99 2100 0000 0000 0000 0001' }],
    extractos: async () => extractos,
    importar: async (a) => { importados.push(a); return { nuevos: (a.p_movs as unknown[]).length, repetidos: 0, posibles_repetidos: 0, continuidad: 'sigue', hueco: null } },
    apuntar: async (a) => { apuntes.push(a) },
    movimientosEnFolvy: async (_t, desde, hasta) => enFolvy.filter((m) => m.fecha >= desde && m.fecha <= hasta),
    registrar: async () => {},
  }
  return { b, importados, apuntes }
}
const QBO = { accountId: 'cta-qbo', companyId: 'emp-qbo', banco: 'CaixaBank', renovar: 'https://open-banking.io/app' }
// Lo de QBO hoy: noviembre entero por fichero (el CSV de CaixaBank, 01/11–30/11) y, antes, el de Diez.
const ficheros = [
  { fuente: 'fichero', desde: '2026-06-01', hasta: '2026-11-25' },
  { fuente: 'fichero', desde: '2026-11-01', hasta: '2026-11-30' },
]
// Lo que da el banco el 08/12: lo de noviembre (ya en Sumied) y lo de diciembre.
const delBanco = [
  tx('nov1', '2026-11-28', '120.00', 'DBIT'), tx('nov2', '2026-11-30', '50.00', 'CRDT'),
  tx('dic1', '2026-12-01', '30.00', 'DBIT'), tx('dic2', '2026-12-03', '200.00', 'CRDT'), tx('dic3', '2026-12-07', '10.00', 'DBIT'),
]

describe('B·QBO · (c) el primer día de la conexión es un suelo', () => {
  it('la primera vez, aunque el último extracto subido empiece el 01/11, se lee desde el 01/12', () => {
    expect(desdeCuando(ficheros, '2026-12-08')).toBe('2026-11-01') // sin suelo: como antes
    expect(desdeCuando(ficheros, '2026-12-08', { noAntesDe: PRIMER_DIA })).toBe(PRIMER_DIA)
  })
  it('con lecturas suyas, desde el día siguiente a la última, como siempre (el suelo no estorba)', () => {
    expect(desdeCuando([...ficheros, { fuente: OBI, desde: PRIMER_DIA, hasta: '2026-12-07' }], '2026-12-09', { noAntesDe: PRIMER_DIA })).toBe('2026-12-08')
  })
  it('sin suelo (Foodint, Revolut), nada cambia', () => {
    expect(desdeCuando(ficheros, '2026-12-08', { noAntesDe: null })).toBe('2026-11-01')
  })
})

describe('B·QBO · la primera noche de QBO', () => {
  it('(a) solo entra la cuenta con el IBAN del CaixaBank de QBO; (b) nada de noviembre, desde el 01/12, con el saldo que sigue al 30/11', async () => {
    const { b, importados, apuntes } = base(ficheros)
    // Saldo del banco el 08/12: 1.000,00. Diciembre hasta el 07/12: −30 +200 −10 = +160. Al 30/11 (fin del CSV): 840,00.
    const c = cliente([cuenta('qbo', IBAN_QBO, '1000.00', '2026-12-08'), cuenta('otra', IBAN_OTRA, '5.00', '2026-12-08')], { qbo: delBanco, otra: [tx('x', '2026-12-02', '1.00', 'DBIT')] })
    const partes = await sincronizarEmpresa(b, proveedorOpenBankingIo(c, '2026-12-08'), QBO, '2026-12-08', '2026-12-07',
      { releerDias: RELEER_DIAS_OBI, noAntesDe: PRIMER_DIA })
    // (a) La otra cuenta de la misma cuenta de open-banking.io no es de QBO: no se lee ni se apunta.
    expect(partes.find((p) => p.cuentaProveedor === 'otra')).toMatchObject({ estado: 'sin_banco_en_folvy', nuevos: 0 })
    expect(c.pedidos.some((p) => p.startsWith('otra '))).toBe(false)
    expect(apuntes.map((a) => a.p_treasury)).toEqual(['caixabank-qbo'])
    // (b)+(c) Un solo extracto, del 01/12 al 07/12, sin nada de noviembre, que empieza donde acabó el CSV.
    expect(c.pedidos).toEqual(['qbo 2026-12-01..2026-12-08'])
    expect(importados).toHaveLength(1)
    expect(importados[0]).toMatchObject({ p_treasury: 'caixabank-qbo', p_fuente: OBI, p_desde: PRIMER_DIA, p_hasta: '2026-12-07', p_saldo_inicial: 840, p_saldo_final: 1000 })
    expect((importados[0].p_movs as { ref2: string; fecha: string }[]).map((m) => m.ref2)).toEqual(['dic1', 'dic2', 'dic3'])
    expect(partes.find((p) => p.cuentaProveedor === 'qbo')).toMatchObject({ estado: 'al_dia', desde: PRIMER_DIA, hasta: '2026-12-07', desdeReleido: null })
  })

  it('(c) la relectura de los 7 días tampoco va antes del 01/12', async () => {
    // La segunda noche, el 03/12: releer 7 días sería desde el 26/11; con el suelo, desde el 01/12.
    const leido = [...ficheros, { fuente: OBI, desde: PRIMER_DIA, hasta: '2026-12-01' }]
    const enSumied: MovimientoEnFolvy[] = [{ fecha: '2026-11-28', importeCent: -12000, ref2: null }, { fecha: '2026-11-30', importeCent: 5000, ref2: null },
      { fecha: '2026-12-01', importeCent: -3000, ref2: 'dic1' }]
    const { b, importados } = base(leido, enSumied)
    const c = cliente([cuenta('qbo', IBAN_QBO, '1000.00', '2026-12-03')], { qbo: delBanco.filter((t) => (t.bookingDate ?? '') <= '2026-12-03') })
    const [parte] = await sincronizarEmpresa(b, proveedorOpenBankingIo(c, '2026-12-03'), QBO, '2026-12-03', '2026-12-02',
      { releerDias: RELEER_DIAS_OBI, noAntesDe: PRIMER_DIA })
    expect(c.pedidos[0]).toBe('qbo 2026-12-01..2026-12-03')
    expect(parte.desdeReleido).toBe(PRIMER_DIA)
    // Nada de noviembre, ni como «llegó tarde»: el 01/12 ya estaba, y lo nuevo es del 02/12 (nada) → sin movimientos.
    expect(importados.flatMap((i) => (i.p_movs as { fecha: string }[]).map((m) => m.fecha)).filter((f) => f < PRIMER_DIA)).toEqual([])
    expect(parte.tarde).toBe(0)
  })
})

describe('B·QBO · la función de la noche', () => {
  const fuente = readFileSync('supabase/functions/conta-banco-agregador/index.ts', 'utf8')
  it('pasa el primer día de cada conexión (read_from) a la lectura', () => {
    expect(fuente).toContain('noAntesDe: c.read_from ?? null')
  })
  it('lee las conexiones encendidas con «*»: vale antes y después de la columna nueva (se despliega antes que la tanda)', () => {
    expect(fuente).toMatch(/from\("bank_aggregator_connection"\)\.select\("\*"\)\.eq\("enabled", true\)/)
    expect(fuente).not.toContain('select("id, account_id, company_id, provider, bank_name, secret_name, renew_url")')
  })
})
