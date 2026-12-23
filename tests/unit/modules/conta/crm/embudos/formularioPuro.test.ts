import { describe, expect, it } from 'vitest'
import { leerRespuesta, numeroDe, type Pregunta } from '@/publicas/formularioPuro'

const p = (x: Partial<Pregunta>): Pregunta => ({ campo: 'mensaje', etiqueta: 'Algo', obligatorio: false, tipo: 'texto', ...x })

describe('EMB8 · lo que contesta el cliente en un formulario', () => {
  it('lee los números como se escriben aquí', () => {
    expect(['1.200,50', '1200.5', '1.200', '12', '48,40 €', '-3'].map(numeroDe)).toEqual(['1200.50', '1200.5', '1200', '12', '48.40', '-3'])
    expect(['doce', '1,2,3', '', '12.34.5'].map(numeroDe)).toEqual([null, null, null, null])
  })
  it('lo vacío se puede dejar, salvo que haga falta', () => {
    expect(leerRespuesta(p({}), '  ')).toEqual({ valor: null })
    expect(leerRespuesta(p({ obligatorio: true }), ' ')).toEqual({ falta: 'Falta contestar: Algo.' })
    expect(leerRespuesta(p({ obligatorio: true, tipo: 'lista_multiple' }), [])).toEqual({ falta: 'Falta contestar: Algo.' })
    expect(leerRespuesta(p({ tipo: 'lista_multiple' }), ['a', 'b'])).toEqual({ valor: ['a', 'b'] })
  })
  it('avisa de un correo, un teléfono o un número mal puestos', () => {
    expect(leerRespuesta(p({ tipo: 'correo' }), 'nada')).toHaveProperty('falta')
    expect(leerRespuesta(p({ tipo: 'telefono' }), '600 00')).toHaveProperty('falta')
    expect(leerRespuesta(p({ tipo: 'importe' }), 'mucho')).toHaveProperty('falta')
    expect(leerRespuesta(p({ tipo: 'telefono' }), '600 000 001')).toEqual({ valor: '600 000 001' })
  })
})
