// tests/conta/x30-conciliar/diccionarioDespacho.test.ts
//
// C5 (Julio, 21/12) · El diccionario de comercios del despacho: lo que una regla guardada decide en otra empresa de la
// cuenta se propone (★) en ésta, sin casar nunca solo, y solo si su cuenta está en este plan. En Revisar el banco, lo
// mismo con las reglas de los otros autónomos. Solo reglas guardadas (no lo casado a mano). Datos inventados.
import { describe, expect, it } from 'vitest'
import { decidir, seCasaSolo, type Contexto, type Movimiento, type ReglaDespacho } from '../../../supabase/functions/_shared/bancos/conciliacion'
import { diccionarioDelDespacho } from '../../../supabase/functions/_shared/bancos/nucleo'
import { proponer, type Movimiento as MovEst, type ReglaDespacho as ReglaEst } from '@/modules/conta/estimacion/banco'

const mov = (x: Partial<Movimiento> = {}): Movimiento => ({ id: 'm', cuentaId: 'b1', fecha: '2026-11-20', importeCent: -1_890, concepto: 'COMPRA TARJ. UBER *TRIP HELP.UBER.COM',
  conceptoComun: null, referencias: [], antesDelCorte: false, creado: '2026-11-20T08:00:00Z', ...x })
const ctx = (x: Partial<Contexto> = {}): Contexto => ({
  cuentas: [{ id: 'b1', nombre: 'Banco', cuenta: '57200001' }], sinCasar: [], facturas: [], saldosTraidos: [], proveedores: [], clientes: [], liquidaciones: [],
  plataformas: [], nominas: [], impuestos: [], contratos: [], reglas: [], aprendido: [], asientos: [], nombres: { '62900000': 'Otros servicios' },
  cuentas626: '62600000', cuentas476: '47600000', ...x,
})
const uber: ReglaDespacho = { palabras: 'UBER', contiene: 'UBER', signo: -1, cuenta: '62900000', empresa: 'Empresa Inventada Uno' }

describe('C5 · Conciliar: el diccionario del despacho', () => {
  it('propone la cuenta de la regla de otra empresa, con ★ y de dónde sale; nunca casa solo', () => {
    const d = decidir(mov(), ctx({ despacho: [uber], umbral: 0 }))
    expect(d.origen).toBe('despacho')
    expect(d.confianza).toBe('probable')
    expect(d.que).toBe('★ Otros servicios · 62900000')
    expect(d.porque).toMatch(/en Empresa Inventada Uno hay una regla «UBER»/)
    expect(d.destino).toEqual({ tipo: 'cuenta', concepto: expect.any(String), lineas: [{ cuenta: '62900000', importe: 18.9 }] })
    expect(seCasaSolo({ ...d, seguridad: 100 }, { reglas: [], umbral: 0 })).toBe(false)
  })
  it('si dos empresas dicen cuentas distintas, no propone nada del despacho', () => {
    const d = decidir(mov(), ctx({ despacho: [uber, { ...uber, cuenta: '62400000', empresa: 'Empresa Inventada Dos' }] }))
    expect(d.origen).not.toBe('despacho')
  })
  it('lo de esta empresa manda: su regla va antes que la del despacho', () => {
    const d = decidir(mov(), ctx({ despacho: [uber], reglas: [{ id: 'r', palabras: 'UBER', contiene: 'UBER', signo: -1, cuenta: '62400000', terceroId: null }], nombres: { '62400000': 'Transportes' } }))
    expect(d.origen).toBe('regla')
  })
  it('de las reglas de la cuenta, solo las de otras empresas, de gasto o ingreso, en este plan y sin importe exacto ni banco', () => {
    const fila = (x: Record<string, unknown>) => ({ company_id: 'e2', words: 'UBER', condition: { contiene: 'UBER', signo: -1 }, target: { cuenta: '62900000' }, ...x })
    const filas = [
      fila({}),
      fila({ company_id: 'e1' }),                                                          // ésta
      fila({ company_id: '00000000-0000-0000-0000-000000000001' }),                        // la plantilla
      fila({ target: { cuenta: '40000012' } }),                                            // un proveedor de otra empresa
      fila({ target: { cuenta: '62300000' } }),                                            // no está en este plan
      fila({ condition: { contiene: 'UBER', signo: -1, importe: { exacto: 18.9 } } }),     // importe exacto
      fila({ condition: { contiene: 'UBER', signo: -1, banco: 'b9' } }),                   // un banco de otra empresa
      fila({ target: { cuenta: '62900000', lineas: [{ cuenta: '62900000' }] } }),          // reparto
    ]
    expect(diccionarioDelDespacho(filas, new Map([['e2', 'Empresa Inventada Dos']]), 'e1', new Set(['62900000', '40000012'])))
      .toEqual([{ palabras: 'UBER', contiene: 'UBER', signo: -1, cuenta: '62900000', empresa: 'Empresa Inventada Dos' }])
  })
})

describe('C5 · Revisar el banco: el diccionario del despacho', () => {
  const m = { id: 'm', cuentaId: 'c', fecha: '2026-11-20', importe: -18.9, concepto: 'COMPRA TARJ. UBER *TRIP' } as unknown as MovEst
  const r: ReglaEst = { contiene: 'uber', signo: 'cargo', salida: 'gasto', grupo: '14', empresa: 'Autónomo Inventado' }
  it('propone lo de la regla de otro autónomo, con su grupo y de dónde sale', () => {
    const s = proponer(m, { facturas: [], hechas: [], despacho: [r] })
    expect(s).toMatchObject({ accion: 'gasto', grupo: '14' })
    expect(s?.porque).toMatch(/Diccionario del despacho: en Autónomo Inventado hay una regla «uber»/)
  })
  it('ni con otro signo, ni si dos dicen cosas distintas', () => {
    expect(proponer(m, { facturas: [], hechas: [], despacho: [{ ...r, signo: 'abono' }] })?.porque ?? '').not.toMatch(/Diccionario/)
    expect(proponer(m, { facturas: [], hechas: [], despacho: [r, { ...r, salida: 'personal', grupo: null }] })?.porque ?? '').not.toMatch(/Diccionario/)
  })
})
