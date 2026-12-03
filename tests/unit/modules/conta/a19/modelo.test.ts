// A19 · «El mes» (src/modules/conta/gestoria/a19/modelo.ts): las cinco cifras, una fila por cliente con su estado en
// palabras y su frase, los filtros y el buscador. Los casos son los de la prueba de staging de la 20261203T0500
// (supabase/staging/sql/20261203_a19_lista_del_mes_prueba.sql), como los devuelve conta_lista_del_mes. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { cifrasDelMes, cifrasEnPalabras, cuentaDeFiltro, estadoYFrase, filasDelMes, filtrar, leerLista, lineaVista, mesesDeLaLista,
  type LineaLeida, type ListaLeida, type ReciboLeido } from '../../../../../src/modules/conta/gestoria/a19/modelo'
import { AYUDA_CIFRA, AYUDA_ESTADO, COMO_FUNCIONA } from '../../../../../src/modules/conta/gestoria/a19/textos'

const EMP = '00000000-0000-4000-8000-0000000000e3'
const linea = (id: string, clase: string, cent: number, fecha: string, extra: Partial<LineaLeida> = {}): LineaLeida =>
  ({ via: 'gocardless', id, clase, cent, fecha, motivo: null, concepto: 'GESTORIA MENSUAL', ...extra })
const recibo = (n: number, estado: ReciboLeido['estado'], lineas: LineaLeida[], extra: Partial<ReciboLeido> = {}): ReciboLeido => ({
  id: `r${n}`, party_id: `p${n}`, nombre: `Cliente ${n} de Prueba, S.L.`, codigo: 90000 + n, estado, forma_pago: 'gocardless',
  previsto_cent: 0, mandado_cent: 0, cobrado_cent: 0, devuelto_cent: 0, arrastrado_cent: 0, recargo_cent: 0, sin_cargo: false,
  devuelto_el: null, cobrado_el: null, motivo: null, anulado_motivo: null, lineas, ...extra,
})
const ARR = (id: string, cent: number, extra: Partial<LineaLeida> = {}) =>
  linea(id, 'devuelto', cent, '2026-11-04', { arrastrado: true, origen: '2026-11', recargo: 200, causa: 'insufficient_funds', motivo: 'Sin saldo en la cuenta', ...extra })

const LISTA: ListaLeida = {
  mes: '2026-12', igualado_at: '2026-12-03T02:19:00Z',
  recibos: [
    recibo(1, 'previsto', [linea('PM11', 'previsto', 12100, '2026-12-04'),
      linea('PM12', 'previsto', 2420, '2026-12-04', { concepto: 'GESTION LABORAL ANA PRUEBA EJEMPLO' })], { previsto_cent: 14520 }),
    recibo(2, 'devuelto', [ARR('PM21', 3630), linea('PM22', 'previsto', 6050, '2026-12-04')], { previsto_cent: 6050, arrastrado_cent: 3630, recargo_cent: 200 }),
    recibo(3, 'mandado', [linea('PM32', 'mandado', 4840, '2026-12-03')], { mandado_cent: 4840 }),
    recibo(4, 'devuelto', [ARR('PM41', 3025, { causa: 'account_blocked_for_any_financial_transaction', motivo: 'La cuenta está bloqueada' })],
      { arrastrado_cent: 3025, recargo_cent: 200, motivo: 'La cuenta está bloqueada' }),
    recibo(5, 'cobrado', [linea('PM51', 'cobrado', 5000, '2026-12-04')], { cobrado_cent: 5000, cobrado_el: '2026-12-04' }),
    recibo(6, 'devuelto', [linea('PM61', 'devuelto', 4840, '2026-12-04', { causa: 'insufficient_funds', motivo: 'Sin saldo en la cuenta' })],
      { devuelto_cent: 4840, devuelto_el: '2026-12-04', motivo: 'Sin saldo en la cuenta' }),
    recibo(9, 'anulado', [linea('PM0VIEJO', 'previsto', 7777, '2026-12-04')], { previsto_cent: 7777, anulado_motivo: 'Ya no tiene ninguna cuota este mes.' }),
  ],
  sin_cargo: [{ party_id: 'p7', nombre: 'Cliente 7 de Prueba, S.L.', codigo: 90007, situacion: 'activo', en_gocardless: false }],
  sin_ficha: { cuotas: 1, cent: 9900 },
}

describe('A19 · las cinco cifras', () => {
  const c = cifrasDelMes(LISTA)
  it('se tenía que cobrar = cobrado + devuelto del mes + en curso; sin lo arrastrado ni lo anulado', () => {
    expect(c.teniaCent).toBe(14520 + 6050 + 4840 + 5000 + 4840)
    expect(c.teniaCent).toBe(c.cobradoCent + c.devueltoCent + c.enCursoCent)
    expect([c.clientes, c.cuotas]).toEqual([5, 6])
  })
  it('lo arrastrado va aparte, con su recargo y sus meses', () => {
    expect([c.arrastradoCent, c.arrastradoRecargoCent, c.arrastradoCuotas, c.arrastradoClientes, c.arrastradoMeses]).toEqual([6655, 400, 2, 2, ['2026-11']])
  })
  it('sin cargo: el activo de Bitrix24 sin cuota y el que solo debe lo de antes; las sin cliente, aparte', () => {
    expect([c.sinCargo, c.sinFicha, c.anulados]).toEqual([2, { cuotas: 1, cent: 9900 }, 1])
  })
  it('en palabras, en euros con formato español y sin jerga', () => {
    const p = cifrasEnPalabras(c)
    expect(p.tenia).toEqual({ cifra: '352,50 €', debajo: '5 clientes · 6 cuotas' })
    expect(p.devuelto.debajo).toBe('1 cuota este mes · y 70,55 € de noviembre (2 clientes)')
    expect(p.sinCargo.cifra).toBe('2 clientes')
    // «Sin cargo (este mes)» es el nombre del filtro y de la cifra en el encargo y la maqueta; «cargo» suelto, no.
    const todo = JSON.stringify([p, COMO_FUNCIONA, AYUDA_CIFRA, AYUDA_ESTADO]).replace(/sin cargo/gi, '')
    expect(todo).not.toMatch(/\b(cargos?|mandatos?|payouts?)\b/i)
  })
})

describe('A19 · cada fila, con su estado en palabras y su frase', () => {
  const filas = filasDelMes(LISTA, EMP)
  const de = (n: string) => filas.find((f) => f.partyId === n)!
  it('los estados como en la maqueta', () => {
    expect(de('p5').estado).toBe('Cobrado 04/12')
    expect(de('p6').estado).toBe('Devuelto 04/12 · sin saldo')
    expect(de('p3').estado).toBe('En curso · 03/12')
    expect(de('p1').estado).toBe('Previsto · 04/12')
    expect(de('p4').estado).toBe('Devuelto · de noviembre')
    expect(de('p7').estado).toBe('Sin cargo este mes')
    expect(de('p9').estado).toBe('Anulado')
  })
  it('una frase que dice qué ha pasado', () => {
    expect(de('p5').frase).toBe('Pagó 50,00 € por GoCardless el 04/12. Se puede facturar.')
    expect(de('p6').frase).toBe('48,40 € del 04/12 sin cobrar: el banco lo devolvió (sin saldo). Hay que reclamárselo.')
    expect(de('p2').frase).toBe('Debe 1 cuota devuelta de noviembre: 36,30 € más 2,00 € de recargo. Este mes GoCardless le cobrará 60,50 € el 04/12.')
    expect(de('p4').frase).toBe('Debe 1 cuota devuelta de noviembre: 30,25 € más 2,00 € de recargo. Este mes no tiene cuotas.')
    expect(de('p7').frase).toMatch(/falta saber cuánto paga/)
  })
  it('las cifras de la fila: lo de antes no es «tenía que»', () => {
    expect([de('p2').teniaCent, de('p2').devueltoCent]).toEqual([6050, null])
    expect([de('p7').teniaCent, de('p7').cobradoCent]).toEqual([null, null])
  })
  it('primero los devueltos, los anulados al final', () => {
    expect(filas.slice(0, 3).map((f) => f.partyId).sort()).toEqual(['p2', 'p4', 'p6'])
    expect(filas[filas.length - 1].partyId).toBe('p9')
  })
  it('filtros y buscador (nombre sin tildes, o código)', () => {
    expect(['todos', 'cobrados', 'devueltos', 'sinCargo'].map((f) => cuentaDeFiltro(filas, f as 'todos'))).toEqual([8, 1, 3, 2])
    expect(filtrar(filas, 'todos', '90005').map((f) => f.partyId)).toEqual(['p5'])
    expect(filtrar(filas, 'devueltos', 'cliente 4').map((f) => f.partyId)).toEqual(['p4'])
  })
})

describe('A19 · las líneas: concepto de Cegid y trabajador', () => {
  it('gestoría mensual y laboral con su trabajador', () => {
    expect(lineaVista(LISTA.recibos[0].lineas[0], EMP).texto).toBe('Gestoría mensual (00001)')
    expect(lineaVista(LISTA.recibos[0].lineas[1], EMP).texto).toBe('Gestión laboral (0008) · Ana Prueba Ejemplo')
  })
  it('lo arrastrado dice su mes, su motivo y su recargo; lo pagado, el día y la vía', () => {
    expect(lineaVista(ARR('X', 3630), EMP).detalle).toBe('Cuota de noviembre devuelta (sin saldo), sin pagar · recargo 2,00 €')
    expect(lineaVista(ARR('Y', 2000, { clase: 'pagado', pagado_el: '2026-12-10', pagado_via: 'transferencia' }), EMP).detalle)
      .toBe('Cuota de noviembre devuelta, pagada el 10/12 por transferencia')
  })
  it('pagado: solo lo de antes, ya pagado', () => {
    const r = recibo(8, 'pagado', [ARR('Z', 2000, { clase: 'pagado', pagado_el: '2026-12-10', pagado_via: 'transferencia' })])
    expect(estadoYFrase(r)).toEqual({ estado: 'Pagado', frase: 'Pagó lo que se había devuelto el 10/12. No tiene cuotas este mes.' })
  })
})

describe('A19 · los meses y lo leído', () => {
  it('la lista empieza en diciembre de 2026, hasta el mes que viene', () => {
    expect(mesesDeLaLista('2026-12-03')).toEqual(['2027-01', '2026-12'])
    expect(mesesDeLaLista('2027-02-10')).toEqual(['2027-03', '2027-02', '2027-01', '2026-12'])
  })
  it('lo que no es una lista no se pinta', () => {
    expect(() => leerLista(null)).toThrow('no ha llegado entera')
    expect(leerLista(LISTA).recibos).toHaveLength(7)
  })
})
