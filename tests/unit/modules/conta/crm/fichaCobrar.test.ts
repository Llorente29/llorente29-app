// «Su tarifa» en la pestaña Cobros de la ficha: qué servicio se puede cambiar desde ahí, qué precio sale y por qué no. Datos inventados.
import { describe, expect, it } from 'vitest'
import { cambioDe, mesesDesdeProximo, type ServicioFicha } from '@/modules/conta/crm/clientes/ficha/cobrar/modeloTarifaFicha'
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
      .toEqual({ puede: true, precio: { objeto: { servicio: 's1' }, forma: 'fijo', periodo: 'mes', importeCent: 11000, unidad: 'al mes' } })
  })
  it('el precio de este cliente manda sobre el de la tarifa', () => {
    const r = cambioDe(servicio(S1), con([precio({ tipo: 'fijo', periodo: 'mes', importeCent: 11000 }), precio({ tipo: 'fijo', periodo: 'mes', importeCent: 9000 }, { id: 'q', clienteId: 'c' })]))
    expect(r.puede && r.precio.importeCent).toBe(9000)
  })
  it('por trabajador y por nivel guardan lo suyo', () => {
    const nivel: Objetivo = { tipo: 'nivel', servicioId: 's1', nivelId: 'n1' }
    expect(cambioDe(servicio(nivel), con([precio({ tipo: 'por_trabajador', importeCent: 2000 }, { objetivo: nivel })])))
      .toEqual({ puede: true, precio: { objeto: { servicio: 's1', nivel: 'n1' }, forma: 'por_trabajador', periodo: null, importeCent: 2000, unidad: 'por trabajador' } })
  })
  it('lo que no se puede dice por qué', () => {
    expect(cambioDe(servicio(S1), con([], false))).toMatchObject({ puede: false, porque: expect.stringContaining('encendidos') })
    expect(cambioDe(servicio(S1), con([]))).toMatchObject({ puede: false, porque: expect.stringContaining('precio en la tarifa') })
    expect(cambioDe(servicio({ tipo: 'servicio', servicioId: 's1#l1' }), con([]))).toMatchObject({ puede: false, porque: expect.stringContaining('en su cuota') })
  })
})

describe('desde qué mes', () => {
  it('el del próximo cobro y los cinco siguientes, pasando de año', () => {
    const m = mesesDesdeProximo('2026-11')
    expect(m.map((x) => x.mes)).toEqual(['2026-11', '2026-12', '2027-01', '2027-02', '2027-03', '2027-04'])
    expect(m[2].texto).toBe('enero de 2027')
  })
})
