// tests/unit/modules/conta/crm/embudos/lineas.test.ts · EMB9 · Las líneas de un presupuesto. Datos inventados. La base hace la misma cuenta
// (20261224_emb9_presupuesto_por_servicios_y_plantillas_prueba.sql): el caso de 148,90 € es el mismo.
import { describe, expect, it } from 'vitest'
import { centDeLinea, conceptoDe, cuantas, filaDeTarifa, filaNueva, fraseDespues, leerFilas, totalDe, type LineaPresupuesto } from '@/modules/conta/crm/embudos/clientes/lineas'
import { eur, leerImporte } from '@/modules/conta/crm/embudos/clientes/modelo'

const l = (x: Partial<LineaPresupuesto> = {}): LineaPresupuesto => ({ nombre: 'Asesoría', detalle: null, cantidad: 1, precio_cent: 5000, con_iva: false, iva: 21, descuento: 0, periodo: 'mes', ...x })
const DOS = [l({ cantidad: 2, descuento: 10 }), l({ nombre: 'Alta', precio_cent: 4000, con_iva: true, periodo: 'vez' })]

describe('la cuenta', () => {
  it('cantidad, descuento e IVA, y suma como la base', () => {
    expect(DOS.map(centDeLinea)).toEqual([10890, 4000]); expect(totalDe(DOS)).toBe(14890)
    expect(centDeLinea(l({ precio_cent: 50, iva: 21, cantidad: 1 }))).toBe(61) // 60,5: hacia arriba, como round() de Postgres
    expect(centDeLinea(l({ precio_cent: 333, iva: 0, cantidad: 1.5 }))).toBe(500)
    expect(centDeLinea(l({ descuento: 100 }))).toBe(0)
  })
  it('lo que se repite después', () => {
    expect(fraseDespues(DOS, eur)).toBe('Incluye el primer mes. Después, 108,90 € al mes.')
    expect(fraseDespues([...DOS, l({ precio_cent: 10000, periodo: 'anio' })], eur)).toBe('Incluye el primer mes y el primer año. Después, 108,90 € al mes y 121 € al año.')
    expect(fraseDespues([DOS[1]], eur)).toBeNull()
  })
  it('cuántas y con qué descuento', () => { expect(cuantas(DOS[0], eur)).toBe('2 × 50 € + IVA, 10 % de descuento'); expect(cuantas(DOS[1], eur)).toBe('') })
})
describe('lo escrito', () => {
  it('dice lo primero que falta', () => {
    const mal = (x: object) => { const r = leerFilas([filaNueva(1, { nombre: 'Renta', precio: '60', ...x })], leerImporte); return 'mal' in r ? r.mal : null }
    expect(mal({})).toBeNull(); expect(mal({ nombre: ' ' })).toBe('Escribe qué se presupuesta.'); expect(mal({ precio: 'mil' })).toContain('Escribe el precio de «Renta»')
    expect(mal({ cantidad: '0' })).toBe('Revisa la cantidad de «Renta».'); expect(mal({ descuento: '101' })).toContain('de 0 a 100'); expect(mal({ precio: '0,10' })).toContain('0,50 €'); expect(mal({ cantidad: '2', precio: '60.000' })).toContain('100.000 €')
  })
  it('de la tarifa: su precio, su IVA y su periodo; por tramos, sin precio', () => {
    const s = { clave: 'a', tipo: 'servicio' as const, nombre: 'Nóminas', detalle: null, forma: 'fijo', precio_cent: 120050, periodo: 'mes' as const }
    expect(filaDeTarifa(2, s, { con_iva: false, iva: 21 })).toMatchObject({ id: 2, nombre: 'Nóminas', precio: '1.200,50', con_iva: false, iva: 21, periodo: 'mes' })
    expect(filaDeTarifa(2, { ...s, precio_cent: null }, { con_iva: true, iva: 21 }).precio).toBe('')
  })
  it('cómo se llama', () => { expect(conceptoDe(['A'])).toBe('A'); expect(conceptoDe(['A', 'B', 'C'])).toBe('A, B y C'); expect(conceptoDe(['A', 'B', 'C', 'D'])).toBe('A, B y 2 servicios más'); expect(conceptoDe(['x'.repeat(150), 'y'.repeat(150)])).toHaveLength(200) })
})
