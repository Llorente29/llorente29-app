// tests/unit/modules/conta/notificaciones/comprobar.test.ts
// CMP1 · Las cuentas de comprobar una carta. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import {
  alasSeis, casillaNormal, claseDe, compararLiquidacion, datosDe, estadoCuota, euros, falta, periodosDe, presentadas, repartirProveedor, resumenLiquidacion, retenerSueldo, urgentes,
  type Comprobacion, type Cuota, type Declaracion, type Factura,
} from '@/modules/conta/notificaciones/comprobar/modelo'

const decl = (x: Partial<Declaracion>): Declaracion => ({ periodo: '2T', secuencia: 1, clase: 'normal', presentada: true, presentada_el: '2026-07-20', resultado: 'to_pay', importe: 900, csv: 'INVENTADO', casillas: { '07': 10000, '28': 5000, '29': 1050 }, ...x })
const factura = (x: Partial<Factura>): Factura => ({ id: 'f', numero: 'F-1', fecha: '2026-11-01', vence: '2026-12-01', total: 100, pendiente: 100, aprobada: true, en_pago: 0, ...x })
const cuota = (x: Partial<Cuota>): Cuota => ({ contrato: 'c', nombre: 'Aplazamiento', empresa: 'e', cliente: 'Inventada SL', nif: null, party_id: null, fecha: '2027-01-05', importe: 100, saldo: 1000, saldo_el: '2026-12-29', antes: 0, cargo: null, mirado: false, ...x })

describe('la liquidación contra lo presentado', () => {
  const uno = (i: object, ds = [decl({})]) => compararLiquidacion({ modelo: '303', ejercicio: 2026, periodos: ['2T'], importes: [i] }, ds)[0]
  it('igual que lo presentado, o cambiado, con su diferencia', () => {
    expect(uno({ casilla: '29', declarado: 1050, comprobado: 1050 })).toMatchObject({ veredicto: 'cuadra', diferencia: 0, presentado: 1050 })
    expect(uno({ casilla: '29', declarado: 1050, comprobado: 840.1 })).toMatchObject({ veredicto: 'cambia', diferencia: -209.9 })
  })
  it('la carta da por declarado algo que no se presentó: se dice, y la diferencia va desde lo presentado', () => {
    expect(uno({ casilla: '29', declarado: 1500, comprobado: 840 })).toMatchObject({ veredicto: 'no_es_lo_presentado', diferencia: -210 })
  })
  it('sin declaración presentada o sin la casilla, no se inventa', () => {
    expect(uno({ casilla: '29', declarado: 1, comprobado: 2 }, [decl({ presentada: false })])).toMatchObject({ veredicto: 'sin_declaracion', presentado: null, diferencia: 1 })
    expect(uno({ casilla: '99', comprobado: 2 })).toMatchObject({ veredicto: 'sin_casilla', diferencia: null })
    expect(uno({ concepto: 'Intereses', importe: 12 })).toMatchObject({ veredicto: 'sin_casilla' })
    expect(uno({ casilla: '29' })).toMatchObject({ veredicto: 'sin_casilla' })
  })
  it('un cero presentado es un cero, no un hueco', () => {
    expect(uno({ casilla: '29', declarado: 0, comprobado: 10 }, [decl({ casillas: { '29': 0 } })])).toMatchObject({ presentado: 0, veredicto: 'cambia', diferencia: 10 })
  })
  it('la última presentada manda, y con dos periodos cada importe dice el suyo', () => {
    expect(presentadas([decl({}), decl({ secuencia: 2, importe: 1 }), decl({ secuencia: 3, presentada: false })]).get('2T')?.importe).toBe(1)
    expect(compararLiquidacion({ periodos: ['1T', '2T'], importes: [{ casilla: '29', comprobado: 5 }] }, [decl({})])[0].veredicto).toBe('sin_declaracion')
  })
  it('la casilla, escrita de varias formas', () => {
    expect(['7', '07', 'casilla 07', '110', '29', '', null].map(casillaNormal)).toEqual(['07', '07', '07', '110', '29', null, null])
  })
  it('el resumen cuenta todas', () => {
    expect(resumenLiquidacion([])).toMatch(/no trae importes/)
    expect(resumenLiquidacion([uno({ casilla: '29', declarado: 1050, comprobado: 1 }), uno({ casilla: '99' })])).toBe('Hacienda cambia 1 importe. 1 importe sin poder comparar.')
  })
})

describe('qué se comprueba', () => {
  it('lo dice la persona, el embargo o el tipo', () => {
    expect(claseDe('otra', { clase: 'sueldo' })).toBe('sueldo')
    expect(claseDe('embargo', { embargo: { que: 'creditos' } })).toBe('creditos')
    expect(claseDe('embargo', { embargo: { que: 'cuentas' } })).toBeNull()
    expect(claseDe('propuesta_liquidacion', {})).toBe('liquidacion')
    expect(claseDe('requerimiento', {})).toBeNull()
  })
  it('lo corregido manda sobre lo leído', () => {
    const c = { corregido: null, lectura: { estado: 'lista', datos: { modelo: '303' } } } as unknown as Comprobacion
    expect(datosDe(c).modelo).toBe('303')
    expect(datosDe({ ...c, corregido: { modelo: '111' } }).modelo).toBe('111')
  })
  it('los periodos escritos a mano', () => {
    expect(periodosDe('1t, 2T')).toEqual(['1T', '2T'])
    expect(periodosDe('5T')).toBeNull()
    expect(periodosDe('')).toEqual([])
  })
})

describe('el embargo a un proveedor', () => {
  const fs = [factura({ id: 'b', vence: '2027-01-15', pendiente: 300 }), factura({ id: 'a', pendiente: 200, en_pago: 200 }), factura({ id: 'c', vence: null, pendiente: 50, aprobada: false })]
  it('primero lo que vence antes; lo vencido se ingresa ya', () => {
    const r = repartirProveedor(fs, 400, '2026-12-30')
    expect(r).toMatchObject({ debe: 550, retener: 400, ya: 200, despues: 200, enPago: 200, sinAprobar: 1 })
    expect(r.filas.map((f) => [f.id, f.retener])).toEqual([['a', 200], ['b', 200], ['c', 0]])
  })
  it('nunca más de lo que se debe; sin importe, todo; los abonos se descuentan', () => {
    expect(repartirProveedor(fs, 9999, '2026-12-30').retener).toBe(550)
    expect(repartirProveedor(fs, null, '2026-12-30').retener).toBe(550)
    expect(repartirProveedor([...fs, factura({ id: 'd', pendiente: -100 })], null, '2026-12-30')).toMatchObject({ debe: 450, retener: 450, abonos: 100 })
    expect(repartirProveedor([], 100, '2026-12-30')).toMatchObject({ debe: 0, retener: 0, filas: [] })
  })
})

describe('el embargo de un sueldo (art. 607 LEC)', () => {
  it('hasta un salario mínimo no se toca', () => expect(retenerSueldo(1221, 1221, 'aparte')).toMatchObject({ total: 0, tramos: [] }))
  it('la escala entera', () => {
    // 1.221 × (30 + 50 + 60 + 75) % + 90 % de 895 = 2.625,15 + 805,50
    const r = retenerSueldo(7000, 1221, 'aparte')
    expect(r.tramos.map((t) => [t.pct, t.base])).toEqual([[30, 1221], [50, 1221], [60, 1221], [75, 1221], [90, 895]])
    expect(r.total).toBe(3430.65)
  })
  it('con paga extra, el doble; prorrateadas, el año entre doce', () => {
    expect(retenerSueldo(3600, 1221, 'con_extra')).toMatchObject({ protegido: 2442, total: 347.4 })
    expect(retenerSueldo(1600, 1221, 'prorrateadas')).toMatchObject({ protegido: 1424.5, total: 52.65 })
  })
  it('nunca más que la deuda', () => expect(retenerSueldo(3600, 1221, 'con_extra', 100)).toMatchObject({ total: 100, tope: true }))
})

describe('los aplazamientos', () => {
  const hoy = '2026-12-30', e = (x: Partial<Cuota>) => estadoCuota(cuota(x), hoy)
  it('cada estado', () => {
    expect(e({})).toBe('llega')
    expect(e({ saldo: 150 })).toBe('justo')
    expect(e({ saldo: 150, antes: 60 })).toBe('sin_saldo')
    expect(e({ saldo_el: '2026-12-10' })).toBe('antiguo')
    expect(e({ saldo: 10, saldo_el: '2026-12-10' })).toBe('sin_saldo')
    expect(e({ saldo: null, saldo_el: null })).toBe('sin_banco')
    expect(e({ fecha: '2026-12-20', mirado: true })).toBe('sin_cargo')
    expect(e({ fecha: '2026-12-29' })).toBe('sin_mirar')
    expect(e({ fecha: '2026-12-20', cargo: '2026-12-21' })).toBe('pagada')
  })
  it('lo que falta y cuántas piden algo', () => {
    expect(falta(cuota({ saldo: 150, antes: 60 }))).toBe(10)
    expect(falta(cuota({}))).toBe(0)
    expect(urgentes({ hoy, empresas: 1, sin_cuadro: [], cuotas: [cuota({}), cuota({ saldo: 1 }), cuota({ fecha: '2026-12-20', mirado: true })] })).toBe(2)
  })
})

it('la hora de la tarea es la de Madrid, en invierno y en verano', () => {
  expect(alasSeis('2026-12-30')).toBe('2026-12-30T17:00:00.000Z')
  expect(alasSeis('2026-07-01')).toBe('2026-07-01T16:00:00.000Z')
})
it('los euros, con sus dos decimales', () => expect([euros(1234.5), euros(null)]).toEqual(['1.234,50 €', '—']))
