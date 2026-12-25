// tests/conta/e05c-bancos/variosAsientos.test.ts
//
// Un cobro que paga varias cuotas está en el libro en varios asientos del mismo día:
// Bancos propone enlazarlo con todos (nunca solo, y nunca una combinación rebuscada),
// y «Falta el documento» lo da por bueno solo si lo tienen todos. Datos inventados.
import { describe, expect, it } from 'vitest'
import { conciliar, decidir, type AsientosJuntos, type Contexto, type Movimiento } from '@/modules/conta/lib/conciliacion'
import { asientoQueSeCrea } from '@/modules/conta/lib/conciliarVista'
import type { MovimientoBanco } from '@/modules/conta/lib/bancosVista'
import { clasificar, unoPorMovimiento, type Casado, type LineaLibro } from '../../../supabase/functions/_shared/justificantes/clasificar'

const juntos = (o: Partial<AsientosJuntos> = {}): AsientosJuntos => ({ ids: ['a1', 'a2', 'a3'], cuentaId: 'b', fecha: '2026-11-11', importeCent: 24200, concepto: 'Cobro de prueba', ...o })
const ctx = (o: Partial<Contexto> = {}) => ({ cuentas: [{ id: 'b', nombre: 'Banco', cuenta: '57200050' }], sinCasar: [], facturas: [], saldosTraidos: [], proveedores: [], clientes: [],
  liquidaciones: [], plataformas: [], nominas: [], impuestos: [], contratos: [], reglas: [], aprendido: [], asientos: [], asientosJuntos: [juntos()], nombres: {}, ...o }) as unknown as Contexto
const mov = (o: Partial<Movimiento> = {}): Movimiento => ({ id: 'm1', cuentaId: 'b', fecha: '2026-11-11', importeCent: 24200, concepto: 'TRANSFERENCIA RECIBIDA', conceptoComun: null, referencias: [], antesDelCorte: false, ...o })

describe('el motor propone los asientos que juntos suman el cobro', () => {
  it('los tres, para que lo confirme una persona, y dice que no crea ninguno', () => {
    const d = decidir(mov(), ctx())
    expect(d).toMatchObject({ confianza: 'probable', origen: 'libro', destino: { tipo: 'asientos', entry_ids: ['a1', 'a2', 'a3'] } })
    expect(d.porque).toContain('no se crea otro')
    const m = { id: 'm1', importeCent: 24200, estado: 'propuesto' } as MovimientoBanco
    expect(asientoQueSeCrea(m, d.destino!, '57200050')).toBeNull()
  })
  it('solo con el mismo importe, día y banco', () => {
    for (const o of [{ importeCent: 24199 }, { fecha: '2026-11-12' }, { cuentaId: 'otro' }, { importeCent: -24200 }]) expect(decidir(mov(o), ctx()).destino?.tipo, JSON.stringify(o)).not.toBe('asientos')
  })
  it('un solo asiento de ese importe manda; y con dos grupos iguales no elige', () => {
    const uno = { id: 'z', cuentaId: 'b', fecha: '2026-11-11', importeCent: 24200, concepto: 'Cobro entero', origen: 'otro' as const }
    expect(decidir(mov(), ctx({ asientos: [uno] })).destino).toMatchObject({ tipo: 'asiento', entry_id: 'z' })
    expect(decidir(mov(), ctx({ asientosJuntos: [juntos(), juntos({ ids: ['c1', 'c2'] })] })).destino?.tipo).not.toBe('asientos')
  })
  it('un grupo se gasta una sola vez, y no usa un asiento ya gastado', () => {
    const dos = conciliar([mov(), mov({ id: 'm2' })], ctx())
    expect(dos.map((d) => d.destino?.tipo === 'asientos')).toEqual([true, false])
    const suelto = { id: 'a1', cuentaId: 'b', fecha: '2026-11-11', importeCent: 12100, concepto: 'Cobro', origen: 'otro' as const }
    const r = conciliar([mov({ id: 'm0', importeCent: 12100 }), mov()], ctx({ asientos: [suelto] }))
    expect(r.map((d) => d.destino?.tipo)).toEqual(['asiento', undefined])
  })
  it('sin la lectura (una base sin ella), el motor sigue como antes', () => {
    expect(() => decidir(mov(), ctx({ asientosJuntos: undefined }))).not.toThrow()
  })
})

describe('«Falta el documento» con varios asientos', () => {
  const casado = (asiento: string, x: Partial<Casado> = {}): Casado => ({ mov: 'm', tipo: 'asiento', asiento, recibida: false, emitida: false, liquidacion: false, otro_mov: false, impuesto: false, cuentas: ['43000001'], ...x })
  const estado = (casados: Casado[], libro: LineaLibro[] = []) =>
    clasificar({ movimientos: [{ id: 'm', banco: 'b', fecha: '2026-11-11', importe: 242, concepto: 'TRANSFERENCIA' }], casados, libro }, '2026-12-30').map((f) => f.estado)
  const enl = { enlazada: true }

  it('una fila por movimiento, y con el documento de todos', () => {
    expect(estado([casado('a1', enl), casado('a2', enl), casado('a3', enl)])).toEqual(['justificado'])
  })
  it('si le falta a uno, le falta al cobro, llegue en el orden que llegue', () => {
    expect(estado([casado('a1', enl), casado('a2')])).toEqual(['sin_factura'])
    expect(estado([casado('a2'), casado('a1', enl)])).toEqual(['sin_factura'])
    expect(estado([casado('a1', enl), casado('a2', { ...enl, sin_papel: true })])).toEqual(['sin_papel'])
  })
  it('el que no está enlazado puede tenerlo en el libro del cliente', () => {
    const libro: LineaLibro[] = [{ c: '43000001', f: '2026-11-01', i: 121, q: 'papel', n: 'F-0001' }, { a: 'a2', c: '43000001', f: '2026-11-11', i: -121, q: 'banco', t: 'Cobro' }]
    expect(estado([casado('a1', enl), casado('a2')], libro)).toEqual(['justificado'])
    expect(estado([casado('a1'), casado('a2')], libro)).toEqual(['sin_factura'])
  })
  it('lo revisado a mano («falta la factura») no se da por resuelto porque llegue la de uno solo', () => {
    const LUEGO = '2026-12-28T09:00:00+00:00'
    const con = (casados: Casado[]) => clasificar({ movimientos: [{ id: 'm', banco: 'b', fecha: '2026-11-11', importe: 242, concepto: 'TRANSFERENCIA' }], casados,
      revisiones: [{ mov: 'm', estado: 'falta', documento: 'Falta la factura', asiento: 'a1', el: '2026-12-24T00:20:00+00:00' }] }, '2026-12-30')[0].estado
    expect(con([casado('a1'), casado('a2', { ...enl, enlazada_el: LUEGO })])).toBe('sin_factura')
    expect(con([casado('a1', { ...enl, enlazada_el: LUEGO }), casado('a2', { ...enl, enlazada_el: LUEGO })])).toBe('justificado')
  })
  it('lo de un solo asiento no cambia', () => {
    const x = casado('a1', enl)
    expect(unoPorMovimiento([x]).get('m')).toBe(x)
  })
})
