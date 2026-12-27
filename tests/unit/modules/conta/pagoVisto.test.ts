// El 202 pagado y sin justificante: ni atrasado ni presentado, igual en el despacho y en el calendario.
import { describe, expect, it } from 'vitest'
import { calendarioConPagosVistos, conPagosVistos, finDeMes, pagosPorMirar, soloPagosACuenta } from '@/modules/conta/impuestos/pagoVisto'
import { chipDeModelo, type TrimestreDespacho } from '@/modules/conta/impuestos/despacho/despacho'
import { cifraPlazo, vistaDeFila, type Calendario, type FilaCalendario } from '@/modules/conta/impuestos/calendario'

const modelo = { modelo: '202', periodo: '3P', cadencia: 'instalments_202', estado: 'por_calcular', atrasado: true, urgente: true, plazo_suyo: '2026-12-21', plazo: '2026-12-21', importe: null, estado_texto: 'Pendiente', domicilia: false, dias: -6 }
const t = {
  clientes: [{ empresa: 'e1', modelos: [modelo], urgentes: 1, siguiente_paso: 'Revisar el 202: venció el 21/12' }],
  resumen: { atrasados: 3, vencen: 0 },
} as unknown as TrimestreDespacho
const pago = { empresa: 'e1', mes: '2026-12', fecha: '2026-12-21', importe: 100.5 }

describe('202 pagado sin justificante', () => {
  it('mira el mes del plazo', () => {
    expect([...pagosPorMirar(t)]).toEqual([['2026-12', ['e1']]])
    expect(finDeMes('2026-12')).toBe('2026-12-31')
  })
  it('deja de contar como atrasado, no cuenta como presentado y lo dice', () => {
    const r = conPagosVistos(t, [pago])
    expect(r.resumen.atrasados).toBe(2)
    expect(r.resumen.pagados_sin_justificante).toBe(1)
    const m = r.clientes[0].modelos[0]
    expect(m.estado).toBe('por_calcular')
    expect(chipDeModelo(m).texto).toContain('pagado 21/12, falta el justificante')
    expect(r.clientes[0].siguiente_paso).toContain('falta el justificante')
  })
  it('sin pago, o pago de otra empresa o de otro mes, sigue atrasado', () => {
    expect(conPagosVistos(t, [])).toBe(t)
    expect(conPagosVistos(t, [{ ...pago, empresa: 'e2' }])).toBe(t)
    expect(conPagosVistos(t, [{ ...pago, mes: '2026-10' }])).toBe(t)
  })
  it('solo vale el asiento que es el pago: una liquidación con comisión, no', () => {
    const l = (entry_id: string, code: string, debit: number, credit: number) => ({ entry_id, debit, credit, company_account: { code } })
    const r = soloPagosACuenta([l('a', '47300000', 100, 0), l('a', '57200000', 0, 100), l('b', '47300000', 1, 0), l('b', '62600000', 9, 0), l('b', '76900000', 0, 5), l('b', '57200000', 0, 5)])
    expect([...r]).toEqual([['a', 100]])
  })
  it('con la declaración calculada, el importe tiene que coincidir', () => {
    const otro = { ...t, clientes: [{ ...t.clientes[0], modelos: [{ ...t.clientes[0].modelos[0], importe: 999 }] }] }
    expect(conPagosVistos(otro, [pago])).toBe(otro)
  })
  it('en el calendario, lo mismo', () => {
    const f = { modelo: '202', periodo: '3P', presentacion: '2026-12-21', atrasado: true, se_calcula: false, declaracion: null } as unknown as FilaCalendario
    const c = calendarioConPagosVistos({ hoy: '2026-12-27', filas: [f], ventana: null, desde: null } as unknown as Calendario, 'e1', [pago])
    expect(vistaDeFila(c.filas[0]).chip?.texto).toContain('falta el justificante')
    expect(cifraPlazo(c).valor).toBe('Falta el justificante')
  })
})
