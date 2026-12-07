// B·Tarjetas (06/12) · «En QBO hay cuenta y tarjeta, imagino que igual que en
// Anny». Una tarjeta llega de open-banking.io sin IBAN (tipo CARD, número
// enmascarado): antes salía «sin banco» y no entraba. Ahora se empareja con una
// tarjeta de la MISMA empresa en Sumied por el id ya emparejado o por sus 4
// últimos números; nunca se supone. Todo inventado (el repositorio es público):
// ni IBAN, ni números de tarjeta, ni importes reales.
//
//   (a) reconocer una tarjeta y sus 4 últimos, sin adivinar;
//   (b) emparejar: cuenta con banco por IBAN, tarjeta con tarjeta (id ya
//       emparejado, o la única que acaba igual); nunca cruzado;
//   (c) la noche: la tarjeta de la empresa entra en SU tarjeta; la de la otra
//       empresa (misma cuenta de open-banking.io), y la que no se sabe, no;
//   (d) la tanda: la conexión de Anny desde el 26/11, la tarjeta de QBO con su
//       57200001 y sin 4 últimos inventados; la de Anny, fuera.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  emparejar, esTarjeta, proveedorOpenBankingIo, sincronizarEmpresa, ultimos4DeTarjeta,
  type BancoEnSumied, type BaseAgregador, type ClienteOpenBankingIo, type CuentaObi, type TransaccionObi,
} from '../../../../supabase/functions/_shared/bancoAgregador.ts'

const IBAN_A = 'ES9921000000000000000001'
const tx = (id: string, fecha: string, amount: string, ind: 'DBIT' | 'CRDT'): TransaccionObi => ({
  id, currency: 'EUR', creditDebitIndicator: ind, status: 'BOOK', bookingDate: fecha, valueDate: fecha, transactionDate: null, bankTransactionCode: null,
  amount, creditorName: null, debtorName: null, remittanceInformation: 'COMPRA INVENTADA', note: null,
})
const cuentaObi = (o: Partial<CuentaObi> & { id: string }): CuentaObi => ({
  aspspName: 'CaixaBank', currency: 'EUR', needsReconnect: false, iban: null, ownerName: null, displayName: null, balances: [], ...o,
})

describe('B·Tarjetas · (a) qué es una tarjeta y sus 4 últimos', () => {
  it('CARD es tarjeta; con IBAN y sin CARD, una cuenta', () => {
    expect(esTarjeta(cuentaObi({ id: 't', accountType: 'CARD' }))).toBe(true)
    expect(esTarjeta(cuentaObi({ id: 'c', accountType: 'CACC', iban: IBAN_A }))).toBe(false)
    expect(esTarjeta(cuentaObi({ id: 'c2', iban: IBAN_A, displayName: 'CUENTA **** 0001' }))).toBe(false)
  })
  it('sin IBAN y con un número enmascarado, tarjeta aunque el banco no diga CARD', () => {
    expect(esTarjeta(cuentaObi({ id: 't', accountName: 'VISA NEGOCIOS 4000 **** **** 1234' }))).toBe(true)
    expect(esTarjeta(cuentaObi({ id: 'x', displayName: 'Cuenta sin nada' }))).toBe(false)
  })
  it('los 4 últimos: del enmascarado (el último que aparece), o del número entero; si no, null', () => {
    expect(ultimos4DeTarjeta({ bban: null, accountName: 'VISA 4000 **** **** 1234', displayName: null, product: null })).toBe('1234')
    expect(ultimos4DeTarjeta({ bban: 'XXXXXXXXXXXX9876', accountName: null, displayName: null, product: null })).toBe('9876')
    expect(ultimos4DeTarjeta({ bban: null, accountName: null, displayName: 'Tarjeta ••5555', product: null })).toBe('5555')
    expect(ultimos4DeTarjeta({ bban: '4000 0000 0000 4321', accountName: null, displayName: null, product: null })).toBe('4321')
    // El número del contrato (o cualquier número suelto) no son los 4 últimos de la tarjeta: no se adivina.
    expect(ultimos4DeTarjeta({ bban: null, accountName: 'VISA NEGOCIOS', displayName: 'Contrato 0000000000001', product: null })).toBeNull()
  })
})

describe('B·Tarjetas · (b) emparejar', () => {
  const bancos: BancoEnSumied[] = [
    { id: 'banco', nombre: 'CaixaBank', iban: 'ES99 2100 0000 0000 0000 0001', tipo: 'bank' },
    { id: 'tarjeta', nombre: 'Tarjeta CaixaBank', iban: null, tipo: 'card', ultimos4: '1234' },
    { id: 'tarjeta-sin', nombre: 'Otra tarjeta', iban: null, tipo: 'card', ultimos4: null },
  ]
  it('una cuenta, por IBAN, solo con un banco (como hasta hoy)', () => {
    expect(emparejar({ id: 'c', iban: IBAN_A, titular: null, divisa: 'EUR' }, bancos).banco?.id).toBe('banco')
    // Una tarjeta en Sumied con el IBAN escrito no se queda con la cuenta.
    const conIban: BancoEnSumied[] = [{ id: 'tarjeta-con-iban', nombre: 'T', iban: IBAN_A, tipo: 'card', ultimos4: '1234' }]
    expect(emparejar({ id: 'c', iban: IBAN_A, titular: null, divisa: 'EUR' }, conIban).banco).toBeNull()
  })
  it('una tarjeta, por sus 4 últimos, solo con una tarjeta', () => {
    expect(emparejar({ id: 't', iban: '', titular: null, divisa: 'EUR', tipo: 'tarjeta', ultimos4: '1234' }, bancos).banco?.id).toBe('tarjeta')
  })
  it('primero lo ya emparejado por el id del proveedor (y solo si es una tarjeta de la empresa)', () => {
    const t = { id: 'obi-t', iban: '', titular: null, divisa: 'EUR', tipo: 'tarjeta' as const, ultimos4: null }
    expect(emparejar(t, bancos, { 'obi-t': 'tarjeta-sin' }).banco?.id).toBe('tarjeta-sin')
    expect(emparejar(t, bancos, { 'obi-t': 'banco' }).banco).toBeNull()
    expect(emparejar(t, bancos, { 'obi-t': 'de-otra-empresa' }).banco).toBeNull()
  })
  it('sin 4 últimos, o con dos tarjetas que acaban igual, no se supone: el porqué', () => {
    const sin = emparejar({ id: 't', iban: '', titular: null, divisa: 'EUR', tipo: 'tarjeta', ultimos4: null }, bancos)
    expect(sin.banco).toBeNull(); expect(sin.motivo).toMatch(/no deja ver sus 4 últimos/)
    const dos = emparejar({ id: 't', iban: '', titular: null, divisa: 'EUR', tipo: 'tarjeta', ultimos4: '1234' },
      [...bancos, { id: 'tarjeta-2', nombre: 'T2', iban: null, tipo: 'card', ultimos4: '1234' }])
    expect(dos.banco).toBeNull(); expect(dos.motivo).toMatch(/2 tarjetas que acaban en 1234/)
    const otra = emparejar({ id: 't', iban: '', titular: null, divisa: 'EUR', tipo: 'tarjeta', ultimos4: '7777' }, bancos)
    expect(otra.banco).toBeNull(); expect(otra.motivo).toMatch(/···7777 está conectada pero no es ninguna tarjeta de la empresa/)
  })
})

describe('B·Tarjetas · (c) la noche, con una cuenta y dos tarjetas en la misma cuenta de open-banking.io', () => {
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
  const saldo = (amount: string) => [{ type: 'ITBD', amount, currency: 'EUR', referenceDate: '2026-12-08' }]
  const cuentas = [
    cuentaObi({ id: 'cta', iban: IBAN_A, accountType: 'CACC', balances: saldo('1000.00') }),
    cuentaObi({ id: 'tj-mia', accountType: 'CARD', accountName: 'VISA NEGOCIOS 4000 **** **** 1234', balances: saldo('-50.00') }),
    cuentaObi({ id: 'tj-otra', accountType: 'CARD', accountName: 'VISA NEGOCIOS 4000 **** **** 9999', balances: saldo('-7.00') }),
  ]
  const movs = { cta: [tx('c1', '2026-12-02', '10.00', 'DBIT')], 'tj-mia': [tx('t1', '2026-12-03', '50.00', 'DBIT')], 'tj-otra': [tx('o1', '2026-12-03', '7.00', 'DBIT')] }

  it('la tarjeta de la empresa entra en su tarjeta de Sumied; la de la otra empresa no se lee', async () => {
    const importados: Record<string, unknown>[] = [], apuntes: Record<string, unknown>[] = []
    const b: BaseAgregador = {
      bancos: async () => [
        { id: 'banco', nombre: 'CaixaBank', iban: IBAN_A, tipo: 'bank' },
        { id: 'tarjeta', nombre: 'Tarjeta CaixaBank', iban: null, tipo: 'card', ultimos4: '1234' },
      ],
      enlazadas: async () => ({}),
      extractos: async () => [],
      importar: async (a) => { importados.push(a); return { nuevos: (a.p_movs as unknown[]).length, repetidos: 0, posibles_repetidos: 0, continuidad: 'primero', hueco: null } },
      apuntar: async (a) => { apuntes.push(a) },
    }
    const c = cliente(cuentas, movs)
    const partes = await sincronizarEmpresa(b, proveedorOpenBankingIo(c, '2026-12-08'),
      { accountId: 'cta-x', companyId: 'emp-x', banco: 'CaixaBank', renovar: null }, '2026-12-08', '2026-12-07', { noAntesDe: '2026-12-01' })
    expect(partes.find((p) => p.cuentaProveedor === 'tj-mia')).toMatchObject({ estado: 'al_dia', tipo: 'tarjeta', iban4: '1234', banco: 'Tarjeta CaixaBank', nuevos: 1 })
    expect(partes.find((p) => p.cuentaProveedor === 'tj-otra')).toMatchObject({ estado: 'sin_banco_en_folvy', tipo: 'tarjeta', iban4: '9999' })
    expect(c.pedidos.some((p) => p.startsWith('tj-otra '))).toBe(false)
    expect(importados.map((i) => i.p_treasury).sort()).toEqual(['banco', 'tarjeta'])
    const deLaTarjeta = importados.find((i) => i.p_treasury === 'tarjeta')!
    expect((deLaTarjeta.p_movs as { ref2: string; importe: number }[]).map((m) => [m.ref2, m.importe])).toEqual([['t1', -50]])
    // La conexión de la tarjeta queda apuntada con el id del proveedor: la próxima noche se empareja por él.
    expect(apuntes.find((a) => a.p_treasury === 'tarjeta')).toMatchObject({ p_cuenta_proveedor: 'tj-mia' })
  })

  it('sin los 4 últimos de su tarjeta en Sumied, no entra nada de tarjetas (y la cuenta, igual que siempre)', async () => {
    const importados: Record<string, unknown>[] = []
    const b: BaseAgregador = {
      bancos: async () => [
        { id: 'banco', nombre: 'CaixaBank', iban: IBAN_A, tipo: 'bank' },
        { id: 'tarjeta', nombre: 'Tarjeta CaixaBank', iban: null, tipo: 'card', ultimos4: null },
      ],
      extractos: async () => [],
      importar: async (a) => { importados.push(a); return { nuevos: (a.p_movs as unknown[]).length, repetidos: 0, posibles_repetidos: 0, continuidad: 'primero', hueco: null } },
      apuntar: async () => {},
    }
    const partes = await sincronizarEmpresa(b, proveedorOpenBankingIo(cliente(cuentas, movs), '2026-12-08'),
      { accountId: 'cta-x', companyId: 'emp-x', banco: 'CaixaBank', renovar: null }, '2026-12-08', '2026-12-07', { noAntesDe: '2026-12-01' })
    expect(importados.map((i) => i.p_treasury)).toEqual(['banco'])
    expect(partes.filter((p) => p.tipo === 'tarjeta').map((p) => p.estado)).toEqual(['sin_banco_en_folvy', 'sin_banco_en_folvy'])
  })
})

describe('B·Tarjetas · (d) la función de la noche y la tanda', () => {
  const fuente = readFileSync('supabase/functions/conta-banco-agregador/index.ts', 'utf8')
  const tanda = readFileSync('supabase/migrations/20261211T1110_b_tarjetas_y_anny_agregador.sql', 'utf8')
  it('la noche lee bancos y tarjetas con «*» (card_last4 llega con la tanda) y lo ya emparejado', () => {
    expect(fuente).toMatch(/from\("treasury_account"\)\.select\("\*"\)/)
    expect(fuente).toContain('.in("kind", ["bank", "card"])')
    expect(fuente).toContain('async enlazadas(companyId, proveedor)')
  })
  it('Anny: CaixaBank, el mismo secreto, encendida, desde el 26/11 (su último movimiento cargado es del 25/11)', () => {
    expect(tanda).toMatch(/'dc43e21d-2992-4eb3-a378-c867f86d6644'/)
    expect(tanda).toMatch(/'open-banking-io', 'CaixaBank', 'OPEN_BANKING_IO_CREDENTIALS', 'https:\/\/open-banking\.io\/app', true, date '2026-11-26'/)
  })
  it('QBO: su tarjeta, con la 57200001 (TARJETA DE CREDITO CAIXABANK) y sin 4 últimos inventados; Anny, sin tarjeta', () => {
    expect(tanda).toMatch(/code = '57200001'/)
    expect(tanda).not.toMatch(/card_last4\)?\s*values|card_last4 = '\d{4}'/)
    expect(tanda).not.toMatch(/insert into public\.treasury_account[\s\S]*dc43e21d/)
  })
  it('la tanda no cambia ni borra filas que existen (sin AUTORIZO)', () => {
    // Fuera los comentarios y el cuerpo de la función (su «on conflict do update» es de cada noche, no de la tanda).
    const sinComentarios = tanda.replace(/--.*$/gm, '').replace(/\$\$[\s\S]*?\$\$/g, '')
    expect(sinComentarios).not.toMatch(/^\s*(update|delete)\b/im)
    expect(sinComentarios).not.toMatch(/do update/i)
  })
})
