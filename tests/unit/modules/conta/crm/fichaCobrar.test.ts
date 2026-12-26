// «Su tarifa» en la pestaña Cobros de la ficha: qué servicio se puede cambiar desde ahí, qué precio sale y por qué no. Datos inventados.
import { describe, expect, it } from 'vitest'
import { cambioDe, conDescuento, mesesDelPrecio, mesesDesdeProximo, type ServicioFicha } from '@/modules/conta/crm/clientes/ficha/cobrar/modeloTarifaFicha'
import type { Forma, Objetivo, Precio } from '../../../../../supabase/functions/_shared/tarifa/precio'

const servicio = (objetivo: Objetivo): ServicioFicha =>
  ({ texto: 'Contabilidad', detalle: '', importe: '', lineaId: 'l1', servicioId: 's1', tieneNiveles: false, especial: false, objetivo })
const precio = (forma: Forma, o: Partial<Precio> = {}): Precio =>
  ({ id: 'p', empresaId: 'e', objetivo: { tipo: 'servicio', servicioId: 's1' }, clienteId: null, forma, desde: '2026-01', hasta: null, ...o })
const con = (precios: Precio[], encendido = true) => ({ precios, empresaId: 'e', clienteId: 'c', mes: '2027-01', encendido })
const S1: Objetivo = { tipo: 'servicio', servicioId: 's1' }

describe('qué se puede cambiar desde la ficha', () => {
  it('un fijo al mes sale con su precio de ese mes', () => {
    expect(cambioDe(servicio(S1), con([precio({ tipo: 'fijo', periodo: 'mes', importeCent: 11000 })])))
      .toEqual({ puede: true, precio: { objeto: { servicio: 's1' }, forma: 'fijo', periodo: 'mes', importeCent: 11000, unidad: 'al mes' }, linea: 'l1', enAdelante: 'tarifa' })
  })
  it('el precio de este cliente manda sobre el de la tarifa', () => {
    const r = cambioDe(servicio(S1), con([precio({ tipo: 'fijo', periodo: 'mes', importeCent: 11000 }), precio({ tipo: 'fijo', periodo: 'mes', importeCent: 9000 }, { id: 'q', clienteId: 'c' })]))
    expect(r.puede && r.precio.importeCent).toBe(9000)
  })
  it('por trabajador y por nivel guardan lo suyo', () => {
    const nivel: Objetivo = { tipo: 'nivel', servicioId: 's1', nivelId: 'n1' }
    expect(cambioDe(servicio(nivel), con([precio({ tipo: 'por_trabajador', importeCent: 2000 }, { objetivo: nivel })])))
      .toEqual({ puede: true, precio: { objeto: { servicio: 's1', nivel: 'n1' }, forma: 'por_trabajador', periodo: null, importeCent: 2000, unidad: 'por trabajador' }, linea: null, enAdelante: 'tarifa' })
  })
  it('sin los cambios de tarifa encendidos, un fijo al mes aún puede cambiar un mes en su cuota', () => {
    expect(cambioDe(servicio(S1), con([precio({ tipo: 'fijo', periodo: 'mes', importeCent: 11000 })], false))).toMatchObject({ puede: true, linea: 'l1', enAdelante: null })
  })
  it('una cuota con su importe puesto (GoCardless) se cambia en la propia cuota', () => {
    const suya: Objetivo = { tipo: 'servicio', servicioId: 's1#linea:l1' }
    expect(cambioDe(servicio(suya), con([precio({ tipo: 'fijo', periodo: 'mes', importeCent: 8000 }, { objetivo: suya, clienteId: 'c' })], false)))
      .toMatchObject({ puede: true, linea: 'l1', enAdelante: 'cuota', precio: { importeCent: 8000 } })
    expect(cambioDe(servicio(suya), con([precio({ tipo: 'fijo', periodo: 'anio', importeCent: 8000 }, { objetivo: suya, clienteId: 'c' })]))).toMatchObject({ puede: false, porque: expect.stringContaining('anual') })
  })
  it('lo que no se puede dice por qué', () => {
    expect(cambioDe(servicio(S1), con([precio({ tipo: 'por_trabajador', importeCent: 2000 })], false))).toMatchObject({ puede: false, porque: expect.stringContaining('encendidos') })
    expect(cambioDe(servicio(S1), con([]))).toMatchObject({ puede: false, porque: expect.stringContaining('precio en la tarifa') })
  })
})

describe('un precio por meses', () => {
  it('se lee en palabras', () => {
    expect(mesesDelPrecio({ desde: '2027-01', hasta: '2027-01' })).toBe('enero de 2027')
    expect(mesesDelPrecio({ desde: '2026-12', hasta: '2027-02' })).toBe('de diciembre de 2026 a febrero de 2027')
    expect(mesesDelPrecio({ desde: '2027-01', hasta: null })).toBe('desde enero de 2027')
  })
  it('el descuento, al céntimo, y nada si no es un porcentaje', () => {
    expect(conDescuento(11000, '10')).toBe(9900)
    expect(conDescuento(3333, '12,5')).toBe(2916)
    expect(conDescuento(11000, '100')).toBe(0)
    for (const x of ['', 'diez', '-5', '101']) expect(conDescuento(11000, x)).toBeNull()
  })
})

describe('desde qué mes', () => {
  it('el del próximo cobro y los cinco siguientes, pasando de año', () => {
    const m = mesesDesdeProximo('2026-11')
    expect(m.map((x) => x.mes)).toEqual(['2026-11', '2026-12', '2027-01', '2027-02', '2027-03', '2027-04'])
    expect(m[2].texto).toBe('enero de 2027')
  })
})
