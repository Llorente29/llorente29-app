// CRM27 · Ficha de gestoría F1: cifras de dinero (modeloCobros) y registro de secciones. Datos inventados.
import { describe, expect, it } from 'vitest'
import { aEuros, clienteDesdeTexto, cobradoPorMes, diaCorto, enMarcha, resumenCobros, type DatosCobros } from '@/modules/conta/crm/clientes/ficha/modeloCobros'
import { cuotasDe } from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import { registrarCifra, registrarSeccion, seccionesDe, cifrasRegistradas, vaciarRegistro, type ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

const susc = (o: Partial<DatosCobros['suscripciones'][number]>) => ({ gc_id: 'S1', nombre: 'Cuota', estado: 'active', al_mes: 100, inicio: '2022-02-10', proximo_cobro_fecha: '2027-01-04', proximo_cobro_importe: 50, ...o })

describe('resumenCobros', () => {
  it('suma lo activo, saca el próximo día con su suma y el siguiente', () => {
    const r = resumenCobros({
      suscripciones: [susc({ gc_id: 'A', al_mes: '300.20' }), susc({ gc_id: 'B', al_mes: 308.2, proximo_cobro_importe: '325.2', inicio: '2021-05-01' }),
        susc({ gc_id: 'C', proximo_cobro_fecha: '2027-01-08', proximo_cobro_importe: 233.2 }), susc({ gc_id: 'D', estado: 'cancelled', al_mes: 999, proximo_cobro_fecha: null })],
      lineas: [{ servicio_id: 'x', suscripcion_gc_id: 'A', baja_el: null }, { servicio_id: 'y', suscripcion_gc_id: 'B', baja_el: '2026-01-01' }, { servicio_id: 'x', suscripcion_gc_id: 'C', baja_el: null }],
      servicios: new Map([['x', 'Laboral'], ['y', 'Antiguo']]),
    })
    expect(r.pagaAlMes).toBe(708.4)
    expect(r.activas).toBe(3)
    expect(r.proximo).toEqual({ fecha: '2027-01-04', importe: 375.2, cuantos: 2, siguiente: { fecha: '2027-01-08', importe: 233.2 } })
    expect(r.clienteDesde).toBe('2021-05-01')
    expect(r.servicios).toEqual(['Laboral'])
  })
  it('DIR1 · la que está en pausa con su cuota en vigor también se paga (la cobra Sumied); sin cuota, o acabada, no', () => {
    const linea = (gc: string, o: Partial<DatosCobros['lineas'][number]> = {}) => ({ servicio_id: 'x', suscripcion_gc_id: gc, baja_el: null, ...o })
    const d: DatosCobros = {
      suscripciones: [susc({ gc_id: 'A', al_mes: 6.4 }), susc({ gc_id: 'P', estado: 'paused', al_mes: '63.60' }), susc({ gc_id: 'Q', estado: 'paused' }),
        susc({ gc_id: 'R', estado: 'paused' }), susc({ gc_id: 'S', estado: 'paused' }), susc({ gc_id: 'T', estado: 'cancelled' })],
      lineas: [linea('P', { hasta: '2099-01-01' }), linea('R', { hasta: '2026-01-01' }), linea('S', { baja_el: '2026-01-01' }), linea('T')],
      servicios: new Map([['x', 'Autónomos']]),
    }
    expect(enMarcha(d, '2026-12-31').map((s) => s.gc_id)).toEqual(['A', 'P'])
    const r = resumenCobros(d)
    expect([r.pagaAlMes, r.activas]).toEqual([70, 2])
    // En su último mes sigue en marcha hasta el final.
    expect(enMarcha({ ...d, lineas: [linea('Q', { hasta: '2026-12-01' })] }, '2026-12-31').map((s) => s.gc_id)).toEqual(['A', 'Q'])
    expect(enMarcha({ ...d, lineas: [linea('Q', { hasta: '2026-12-01' })] }, '2027-01-01').map((s) => s.gc_id)).toEqual(['A'])
    // Lo que va a cargar GoCardless sigue siendo solo de las suyas.
    expect(r.cargos.map((c) => c.gcId)).toEqual(['A'])
    expect(cuotasDe(d, null, []).totalCent).toBe(7000)
  })
  it('sin suscripciones activas no inventa nada', () => {
    const r = resumenCobros({ suscripciones: [susc({ estado: 'cancelled' })], lineas: [], servicios: new Map() })
    expect(r.pagaAlMes).toBeNull()
    expect(r.proximo).toBeNull()
    expect(r.clienteDesde).toBe('2022-02-10')
  })
})

describe('textos', () => {
  it('día corto y cliente desde', () => {
    expect(diaCorto('2027-01-04')).toBe('4 ene')
    expect(clienteDesdeTexto('2022-02-10', '2026-12-16')).toBe('feb 2022 (4 años)')
    expect(clienteDesdeTexto('2026-06-10', '2026-12-16')).toBe('jun 2026 (6 meses)')
    expect(clienteDesdeTexto(null, '2026-12-16')).toBeNull()
  })
  it('euros en formato español', () => {
    expect(aEuros('1.234,56 €')).toBe(1234.56)
    expect(aEuros('75,20 €')).toBe(75.2)
  })
})

describe('cobradoPorMes', () => {
  it('agrupa por mes, separa devuelto y deja el más antiguo primero', () => {
    const m = cobradoPorMes([
      { fecha: '4 dic 2026', importe: '75,20 €', estado: 'Cobrado', tono: 'bien' }, { fecha: '20 dic 2026', importe: '10 €', estado: 'Cobrado', tono: 'bien' },
      { fecha: '4 nov 2026', importe: '75,20 €', estado: 'Devuelto', tono: 'mal' },
    ] as never, 8)
    expect(m.map((x) => x.clave)).toEqual(['2026-11', '2026-12'])
    expect(m[1].cobrado).toBe(85.2)
    expect(m[0].devuelto).toBe(75.2)
  })
})

describe('registro de la ficha', () => {
  const ctx = {} as ContextoFicha
  it('una sección nueva aparece sola y solo si aplica; las cifras salen por orden', () => {
    vaciarRegistro()
    const Componente = (() => null) as never
    registrarSeccion({ id: 'b', titulo: 'B', modulo: 'x', roles: [], orden: 20, aplica: () => true, Componente })
    registrarSeccion({ id: 'a', titulo: 'A', modulo: 'x', roles: [], orden: 10, aplica: () => true, Componente })
    registrarSeccion({ id: 'c', titulo: 'C', modulo: 'x', roles: [], orden: 5, aplica: () => false, Componente })
    expect(seccionesDe(ctx).map((s) => s.id)).toEqual(['a', 'b'])
    registrarCifra({ id: '2', etiqueta: 'Dos', orden: 2, leer: () => null })
    registrarCifra({ id: '1', etiqueta: 'Uno', orden: 1, leer: () => null })
    expect(cifrasRegistradas().map((c) => c.id)).toEqual(['1', '2'])
    vaciarRegistro()
  })
})
