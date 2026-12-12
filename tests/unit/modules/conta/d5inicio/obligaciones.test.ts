// tests/unit/modules/conta/d5inicio/obligaciones.test.ts
//
// D5 · El Inicio de Obligaciones (modulos/obligaciones/vista.ts): las líneas salen del calendario de Impuestos tal cual
// (plazos, lo presentado, lo que no hace falta), y en una asesoría, empresa a empresa, lo que queda del trimestre.

import { describe, expect, it } from 'vitest'
import { paraElContexto } from '@/modules/conta/inicio/marco/configInicio'
import {
  CATALOGO_OBLIGACIONES, faltaPorPresentar, fraseObligaciones, presentadosDelMes, proximosVencimientos, quedanPorPresentar, trimestreQueVence, vencimientosDeClientes,
} from '@/modules/conta/inicio/modulos/obligaciones/vista'
import type { Calendario, FilaCalendario } from '@/modules/conta/impuestos/calendario'
import type { TrimestreDespacho } from '@/modules/conta/impuestos/despacho/despacho'
import type { Contexto } from '@/modules/conta/esqueleto/productos'

const ctx = (x: Partial<Contexto>): Contexto => ({ hosteleria: false, diez: false, interruptores: new Set(), ...x })
const decl = (estado: string, presentada: string | null = null) => ({ id: 'd', estado, estado_texto: estado, resultado: 'to_pay', importe: 100, anterior: null, no_hace_falta: null, presentada, por: 'sumied', errores: 0, avisos: 0, aviso: null, cuadra: true })
const fila = (modelo: string, periodo: string, presentacion: string, extra: Partial<FilaCalendario> = {}): FilaCalendario => ({
  obligacion: modelo, modelo, nombre: modelo, cadencia: 'quarterly', ejercicio: Number(presentacion.slice(0, 4)), periodo, presentacion, domiciliacion: null, provisional: null,
  atrasado: false, domicilia: false, cuenta_final: null, se_calcula: modelo === '303', declaracion: null, ...extra,
} as FilaCalendario)
const CAL = {
  hoy: '2026-12-08', ventana: null, desde: null, puede_gestionar: true, siguiente: [], modelos: [], no_presenta: [], se_pueden_anadir: [],
  presentados: { ano: 2026, desde: '2026-01-01', vencidos: 3, presentados: 2, en_plazo: 2, contabilizados: 2 },
  certificado: { titular: 'X', caduca: '2026-12-10' },
  pagos_sin_llegar: [{ declaracion: 'p1', modelo: '303', ejercicio: 2026, periodo: '3T', importe: 50, plazo: '2026-10-20', domicilia: true }],
  filas: [
    fila('115', '3T', '2026-10-20', { atrasado: true }),
    fila('303', '3T', '2026-10-20', { declaracion: decl('booked', '2026-10-15T10:00:00Z') as never }),
    fila('202', '3P', '2026-12-21', { cadencia: 'instalments_202', declaracion: decl('filed', '2026-12-03T10:00:00Z') as never }),
    fila('349', '4T', '2027-01-20', { declaracion: decl('not_required') as never }),
    fila('303', '4T', '2027-01-30', { domicilia: true, domiciliacion: '2027-01-26' }),
    fila('111', '4T', '2027-01-20'),
  ],
} as unknown as Calendario

describe('D5 · Obligaciones: lo de serie', () => {
  it('a quien no es asesoría no le sale «Vencimientos de tus clientes», y lo presentado ocupa la fila', () => {
    const c = paraElContexto(CATALOGO_OBLIGACIONES, ctx({}))
    expect(c.estandar.tarjetas).toEqual([{ id: 'vencimientos', tamano: 'ancho' }, { id: 'faltan', tamano: 'estrecho' }, { id: 'presentados', tamano: 'entero' }])
  })
  it('a una asesoría, las cuatro', () => expect(paraElContexto(CATALOGO_OBLIGACIONES, ctx({ asesoria: true })).estandar.tarjetas.map((t) => t.id)).toEqual(['vencimientos', 'faltan', 'clientes', 'presentados']))
})

describe('D5 · Obligaciones: del calendario, tal cual', () => {
  it('próximos vencimientos: sin lo presentado ni lo que no hace falta, por el día que manda (domiciliar si se domicilia)', () => {
    const l = proximosVencimientos(CAL, 'medio')
    expect(l.map((x) => x.marca)).toEqual(['111', '303'])
    expect(l[1].apoyo).toMatch(/^Domiciliado: hasta el 26\/01, dentro de 49 días/)
    expect(l[1].boton).toBe('Calcular')
    expect(l[1].a).toBe('/conta/impuestos/iva/2027/4T')
    expect(quedanPorPresentar(CAL)).toBe(2)
  })
  it('falta: lo pasado de plazo, el certificado que caduca y el cargo que no llegó', () => {
    const l = faltaPorPresentar(CAL, 'medio')
    expect(l.map((x) => x.id)).toEqual(['115-2026-3T', 'certificado', 'pago-p1'])
    expect(l[0].apoyo).toBe('Se pasó el plazo: era hasta el 20/10.')
    expect(l[1].tono).toBe('rojo')
  })
  it('presentados del mes: solo los de diciembre', () => {
    const l = presentadosDelMes(CAL, 'medio')
    expect(l.map((x) => x.marca)).toEqual(['202'])
    expect(l[0].apoyo).toMatch(/^Presentado el 03\/12 · a pagar/)
  })
  it('la frase: lo siguiente que vence', () => expect(fraseObligaciones(CAL, 'medio')).toMatch(/^Lo siguiente: .*hasta el 20\/01 \(dentro de 43 días\)$/))
})

describe('D5 · Obligaciones: los clientes de la asesoría', () => {
  it('el trimestre cuyo plazo viene', () => {
    expect(trimestreQueVence('2026-12-08')).toEqual({ ejercicio: 2026, periodo: '4T' })
    expect(trimestreQueVence('2027-01-10')).toEqual({ ejercicio: 2026, periodo: '4T' })
    expect(trimestreQueVence('2026-10-02')).toEqual({ ejercicio: 2026, periodo: '3T' })
    expect(trimestreQueVence('2026-05-15')).toEqual({ ejercicio: 2026, periodo: '2T' })
  })
  it('empresa a empresa, sin lo presentado ni lo que no hace falta, por plazo', () => {
    const m = (modelo: string, estado: string, plazo: string, dias: number) => ({ modelo, nombre: `M${modelo}`, estado, estado_texto: estado, plazo, plazo_suyo: null, dias, atrasado: false, urgente: false, errores: 0, avisos: 0, periodo: '4T' })
    const t = { clientes: [
      { empresa: 'a', nombre: 'Ana', modelos: [m('303', 'revisar', '2027-01-30', 53), m('111', 'presentado', '2027-01-20', 43)] },
      { empresa: 'b', nombre: 'Bea', modelos: [m('115', 'por_calcular', '2027-01-20', 43), m('349', 'no_hace_falta', '2027-01-20', 43)] },
    ] } as unknown as TrimestreDespacho
    const l = vencimientosDeClientes(t)
    expect(l.map((x) => [x.empresa, x.marca])).toEqual([['b', '115'], ['a', '303']])
    expect(l[0].a).toBe('/conta/impuestos/clientes/b')
    expect(l[0].apoyo).toBe('Hasta el 20/01, dentro de 43 días · por_calcular')
  })
})
