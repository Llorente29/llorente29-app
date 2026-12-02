// tests/unit/modules/conta/a09/repartirCobro.test.tsx
//
// A09 · «Repartir» en la pantalla (r21/RepartirCobro.tsx), con datos inventados (T11): la propuesta como su factura de octubre
// con un solo botón principal, y «Repartir a mano» con el botón apagado y su porqué hasta que cuadra.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { RepartirCobro } from '@/modules/conta/gestoria/r21/RepartirCobro'
import { numeroEscrito } from '../../../../../supabase/functions/_shared/factura/partirCobro'

const conceptos = [{ codigo: '00026', nombre: 'Asesoría' }, { codigo: '0023', nombre: 'Vigilancia de notificaciones' }, { codigo: '0013', nombre: 'Recargo por cobro devuelto' }]
const nada = () => undefined

describe('A09 · Repartir el cobro', () => {
  it('con la propuesta: sus líneas, que cuadra, y un solo botón principal «Sí, como su factura de octubre»', () => {
    const h = renderToStaticMarkup(<RepartirCobro cobroCent={6910} retiene conceptos={conceptos} ocupado={false} alGuardar={nada}
      propuesta={{ factura: '1/9008', mes: 'octubre', lineas: [{ concepto: '00026', texto: 'Asesoria Emprendimiento', cantidad: 1, precio: 50, retencion: true },
        { concepto: '0023', texto: 'Vigilancia de notificaciones', cantidad: 1, precio: 10, retencion: false }, { concepto: '0013', texto: 'Recargo', cantidad: 2, precio: 1.6529, retencion: false }] }} />)
    expect(h).toContain('Su factura de octubre (1/9008) fue de 69,10 €')
    expect(h).toContain('2 × 1,6529 €')
    expect(h).toContain('50,00 € · con retención')
    expect(h).toContain('Base 63,31 € + IVA 13,29 € − retención 7,50 € = 69,10 €: lo cobrado.')
    expect((h.match(/data-principal="si"/g) ?? []).length).toBe(1)
    expect(h).toMatch(/data-principal="si"[^>]*>Sí, como su factura de octubre</)
    expect(h).toContain('Repartir a mano')
  })
  it('sin propuesta: a mano, con el botón apagado y su porqué', () => {
    const h = renderToStaticMarkup(<RepartirCobro cobroCent={6910} retiene conceptos={conceptos} propuesta={null} ocupado={false} alGuardar={nada} />)
    expect(h).toContain('Reparte los 69,10 € en los servicios que paga')
    expect(h).toContain('La línea 1: elige su concepto.')
    expect(h).toMatch(/data-prueba="repartir-guardar" disabled=""/)
    expect(h).toContain('+ Añadir otra línea')
    expect(h).toContain('Con retención')
    for (const jerga of ['incidencia', 'decisión', 'conta_']) expect(h).not.toContain(jerga)
  })
  it('números a la española', () => {
    expect([numeroEscrito('1,6529'), numeroEscrito('1.234,50'), numeroEscrito('50'), numeroEscrito('50 €'), numeroEscrito('')]).toEqual([1.6529, 1234.5, 50, 50, NaN])
  })
})
